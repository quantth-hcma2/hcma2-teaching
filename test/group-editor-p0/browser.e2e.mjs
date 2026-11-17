// GROUP P0 — synthetic browser flow on the REAL index.html against LOCAL emulators on ISOLATED ports (never 8080 / 9099 / 9199,
// which another local QA environment may hold). The page is served by this script; only the served copy of app-environment.mjs
// has its three emulator ports substituted (the repository file is never changed). Synthetic teacher created in the local
// Auth emulator only. Covers: Nhiệm vụ chung and Nhiệm vụ nhóm, create and edit forms, 160/161 blocks, 80,000/80,001
// characters, 20,000/20,001 per paragraph, refused paste, the web-new / Rules-old window, image integrity after a failed save
// and after the retry, and the unsaved-image cleanup on cancel.
// Needs: firebase CLI, Java 21 on PATH, Playwright (node_modules) and Microsoft Edge (channel msedge).
// Run: node test/group-editor-p0/browser.e2e.mjs
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import net from "node:net";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { reverseP0RulesEdits } from "./p0-edits.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PROJECT = "demo-hcma2-production-prep";
const PORTS = { firestore: 8398, auth: 9198, storage: 9298, hub: 4418, logging: 4518, ws: 9398 };
for (const p of Object.values(PORTS)) assert.ok(![8080, 9099, 9199, 8212, 4400, 4500].includes(p), "isolated ports only");
const FS = `http://127.0.0.1:${PORTS.firestore}/v1/projects/${PROJECT}/databases/(default)/documents`;
const AUTH = `http://127.0.0.1:${PORTS.auth}/identitytoolkit.googleapis.com/v1`;
const ST = `http://127.0.0.1:${PORTS.storage}/v0/b/${PROJECT}/o/`;
const P0_RULES = readFileSync(path.join(REPO, "firestore.rules.production-candidate"), "utf8");
const PREVIOUS_RULES = reverseP0RulesEdits(P0_RULES);
const STORAGE_RULES = process.env.P0_STORAGE_RULES || "C:/Users/Admin/hcma2-p0-evidence/emu/storage.rules";   // copy of the live Storage ruleset af1b9c8c
assert.ok(existsSync(STORAGE_RULES), "storage rules copy: " + STORAGE_RULES);

const portFree = (port) => new Promise((resolve) => { const s = net.createServer(); s.once("error", () => resolve(false)); s.once("listening", () => s.close(() => resolve(true))); s.listen(port, "127.0.0.1"); });
for (const p of Object.values(PORTS)) assert.ok(await portFree(p), "port " + p + " must be free");

// ---- emulators (own config under the ignored .local-tools/)
const dir = path.join(REPO, ".local-tools", "p0-e2e"); mkdirSync(dir, { recursive: true });
writeFileSync(path.join(dir, "firestore.rules"), P0_RULES);
writeFileSync(path.join(dir, "storage.rules"), readFileSync(STORAGE_RULES, "utf8"));
writeFileSync(path.join(dir, "firebase.json"), JSON.stringify({ firestore: { rules: "firestore.rules" }, storage: { rules: "storage.rules" }, emulators: {
  firestore: { host: "127.0.0.1", port: PORTS.firestore, websocketPort: PORTS.ws }, auth: { host: "127.0.0.1", port: PORTS.auth }, storage: { host: "127.0.0.1", port: PORTS.storage },
  hub: { host: "127.0.0.1", port: PORTS.hub }, logging: { host: "127.0.0.1", port: PORTS.logging }, ui: { enabled: false }, singleProjectMode: true } }));
const emu = spawn("firebase", ["emulators:start", "--only", "auth,firestore,storage", "--config", path.join(dir, "firebase.json"), "--project", PROJECT], { cwd: dir, shell: true, stdio: ["ignore", "pipe", "pipe"] });
let emuLog = ""; emu.stdout.on("data", (d) => { emuLog += d; }); emu.stderr.on("data", (d) => { emuLog += d; });
const waitFor = async (url, label, ms = 120000) => { const t0 = Date.now(); for (;;) { try { await fetch(url); return; } catch { if (Date.now() - t0 > ms) throw new Error(label + " did not start: " + emuLog.slice(-2000)); await new Promise((r) => setTimeout(r, 500)); } } };
await waitFor(`http://127.0.0.1:${PORTS.firestore}/`, "firestore"); await waitFor(`http://127.0.0.1:${PORTS.auth}/`, "auth"); await waitFor(`http://127.0.0.1:${PORTS.storage}/`, "storage");

const OWNER = { Authorization: "Bearer owner", "Content-Type": "application/json" };
async function setRules(text) { const r = await fetch(`http://127.0.0.1:${PORTS.firestore}/emulator/v1/projects/${PROJECT}:securityRules`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rules: { files: [{ name: "firestore.rules", content: text }] } }) }); assert.ok(r.ok, "rules swap " + r.status + " " + (await r.text())); }
function enc(v) { if (v === null) return { nullValue: null }; if (v instanceof Date) return { timestampValue: v.toISOString() }; if (typeof v === "string") return { stringValue: v }; if (typeof v === "boolean") return { booleanValue: v }; if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }; if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } }; return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } }; }
function dec(f) { if ("stringValue" in f) return f.stringValue; if ("integerValue" in f) return Number(f.integerValue); if ("doubleValue" in f) return f.doubleValue; if ("booleanValue" in f) return f.booleanValue; if ("nullValue" in f) return null; if ("timestampValue" in f) return f.timestampValue; if ("arrayValue" in f) return (f.arrayValue.values || []).map(dec); if ("mapValue" in f) return Object.fromEntries(Object.entries(f.mapValue.fields || {}).map(([k, v]) => [k, dec(v)])); }
const put = async (p, data) => { const r = await fetch(`${FS}/${p}`, { method: "PATCH", headers: OWNER, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, enc(v)])) }) }); assert.ok(r.ok, "seed " + p); };
const get = async (p) => { const r = await fetch(`${FS}/${p}`, { headers: OWNER }); if (r.status === 404) return null; const j = await r.json(); return Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, dec(v)])); };
const listIds = async (col) => { const r = await fetch(`${FS}/${col}?pageSize=300`, { headers: OWNER }); const j = await r.json(); return (j.documents || []).map((d) => d.name.split("/").pop()); };
const storageExists = async (p) => (await fetch(ST + encodeURIComponent(p), { headers: { Authorization: "Bearer owner" } })).status === 200;
async function signUp(email, password) { const r = await fetch(`${AUTH}/accounts:signUp?key=demo-key`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password, returnSecureToken: true }) }); const j = await r.json(); assert.ok(j.localId, "signUp"); return j.localId; }

const PASS = "Pw-" + Math.random().toString(36).slice(2) + "-A1", TEACHER = "gv.p0@example.test";
const uid = await signUp(TEACHER, PASS);
await put(`users/${uid}`, { uid, role: "teacher", status: "active", displayName: "GV P0 (thử nghiệm)", email: TEACHER, createdAt: new Date() });

// ---- static server: the worktree as-is, except the served app-environment.mjs points at the isolated emulator ports.
const TYPES = { ".html": "text/html; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".json": "application/json", ".ttf": "font/ttf", ".png": "image/png", ".mp3": "audio/mpeg", ".svg": "image/svg+xml" };
function servedAppEnvironment() {
  let s = readFileSync(path.join(REPO, "app-environment.mjs"), "utf8");
  for (const [a, b] of [['authUrl: "http://127.0.0.1:9099"', `authUrl: "http://127.0.0.1:${PORTS.auth}"`], ["firestorePort: 8080", `firestorePort: ${PORTS.firestore}`], ["storagePort: 9199", `storagePort: ${PORTS.storage}`]]) {
    assert.equal(s.split(a).length - 1, 1, "substitution anchor " + a); s = s.replace(a, b);
  }
  assert.ok(!s.includes("8080") && !s.includes("9099") && !s.includes("9199"), "the served environment can never reach the shared default ports");
  return s;
}
const server = createServer((req, res) => { try { const u = req.url.split("?")[0]; const p = path.resolve(REPO, "." + decodeURIComponent(u === "/" ? "/index.html" : u)); if (!p.startsWith(REPO) || !existsSync(p)) { res.writeHead(404); return res.end(); } res.writeHead(200, { "Content-Type": TYPES[path.extname(p)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(path.basename(p) === "app-environment.mjs" ? servedAppEnvironment() : readFileSync(p)); } catch { res.writeHead(500); res.end(); } });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

const { chromium } = await import(process.env.PLAYWRIGHT_PACKAGE || "playwright");
const browser = await chromium.launch({ channel: process.env.P0_BROWSER_CHANNEL || "msedge", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage(); const pageErrors = [];
const pageErrorStacks = []; page.on("pageerror", (e) => { pageErrors.push(e.message); pageErrorStacks.push(String(e.stack || "").split(String.fromCharCode(10)).slice(0, 4).join(" | ")); }); page.on("dialog", (d) => d.accept());
const results = [];
async function step(name, fn) { await fn(); results.push(name); console.log("PASS " + name); }

// ---- page helpers
const LINE = (i, len = 500) => { const head = "Dòng " + String(i).padStart(3, "0") + ": "; return (head + "Thảo luận về giải pháp nâng cao chất lượng học tập. ".repeat(20)).slice(0, len); };
const lines = (n, len = 500, from = 1) => Array.from({ length: n }, (_, k) => LINE(from + k, len)).join(String.fromCharCode(10));
async function caretAtEnd(host) {
  await page.evaluate((sel) => { const ed = document.querySelector(sel + " [data-rt-editable]"); const region = ed.querySelector("[data-rt-text-region]") || ed; region.focus(); const paras = ed.querySelectorAll('[data-rt-block="paragraph"]'); const last = paras[paras.length - 1]; const r = document.createRange(); r.selectNodeContents(last); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, host);
}
async function paste(host, text) {
  await caretAtEnd(host);
  await page.evaluate(([sel, t]) => { const ed = document.querySelector(sel + " [data-rt-editable]"); const dt = new DataTransfer(); dt.setData("text/plain", t); ed.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }, [host, text]);
}
async function typeAtEnd(host, keys) { await caretAtEnd(host); for (const k of keys) { if (k === "Enter" || k === "Backspace") await page.keyboard.press(k); else await page.keyboard.type(k); } }
const editorText = (host) => page.evaluate((sel) => document.querySelector(sel + " [data-rt-editable]").innerText, host);
const editorBlocks = (host) => page.evaluate((sel) => document.querySelectorAll(sel + ' [data-rt-editable] [data-rt-block="paragraph"]').length, host);
const textOf = (sel) => page.evaluate((s) => (document.querySelector(s)?.textContent || "").replace(/\s+/g, " ").trim(), sel);
const COMMON = "#gInstructionsEditor", GROUP = (i) => `#gTopicEditors .field:nth-child(${i}) .rt-editor-host`;
async function login() { await page.goto(`${base}/index.html?emulator=1`); await page.waitForSelector("#loginEmail", { timeout: 60000 }); await page.fill("#loginEmail", TEACHER); await page.fill("#loginPass", PASS); await page.click("#loginBtn"); await page.waitForSelector(".navlink", { timeout: 60000 }); }
async function openGroups() { await page.click('[data-nav="groups"]'); await page.waitForSelector("#groupNewBtn", { timeout: 30000 }); }
async function newForm(title, groups = 2) {
  await openGroups(); await page.click("#groupNewBtn"); await page.waitForSelector("#gCreate", { timeout: 30000 });
  await page.fill("#gTitle", title); await page.fill("#gCount", String(groups)); await page.dispatchEvent("#gCount", "change");
  await page.waitForFunction((n) => document.querySelectorAll("#gTopicEditors .rt-editor-host").length === n, groups);
}
async function closeForm() { await page.click("#gCancel"); await page.waitForFunction(() => !document.querySelector("#gCreate")); }
const createErr = () => textOf("#gCreateErr");
async function saveCreateExpectError(contains) {
  const before = await listIds("groupActivities");
  await page.click("#gCreate");
  await page.waitForFunction(() => { const e = document.querySelector("#gCreateErr"); return e && !e.classList.contains("hidden") && e.textContent.trim().length > 0 && !document.querySelector("#gCreate").disabled; }, null, { timeout: 60000 });
  const msg = await createErr(); assert.ok(msg.includes(contains), "message: " + msg);
  assert.ok(!msg.includes("không có quyền") || contains.includes("không có quyền"), "never a false 'no permission': " + msg);
  assert.deepEqual((await listIds("groupActivities")).sort(), before.sort(), "nothing was written");
  assert.ok(await page.$("#gCreate"), "the form stays open");
  return msg;
}
async function saveCreateOk() { await page.click("#gCreate"); await page.waitForFunction(() => location.hash.startsWith("#/group/"), null, { timeout: 120000 }); return decodeURIComponent(page.url().split("#/group/")[1]); }
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
async function uploadImage(host) {
  await page.setInputFiles(host + ' input[type="file"]', { name: "anh-thu.png", mimeType: "image/png", buffer: PNG });
  await page.waitForFunction((sel) => !!document.querySelector(sel + ' [data-rt-block="image"]'), host, { timeout: 30000 });
  return page.evaluate((sel) => document.querySelector(sel + ' [data-rt-block="image"]').getAttribute("data-rt-image-path"), host);
}

try {
  await login();

  await step("P0-1 create: Nhiệm vụ chung 160 paragraphs / 80,000 characters + Nhiệm vụ nhóm 1 160 paragraphs save under the P0 Rules and read back", async () => {
    await newForm("P0 nội dung dài");
    await paste(COMMON, lines(160)); await paste(GROUP(1), lines(160, 40));
    assert.equal(await editorBlocks(COMMON), 160);
    const id = await saveCreateOk();
    const a = await get(`groupActivities/${id}`); assert.equal(a.instructionsRich.blocks.length, 160); assert.equal(a.instructions.split(String.fromCharCode(10)).join("").length, 80000);
    const t = await get(`groupActivities/${id}/topics/1`); assert.equal(t.topicRich.blocks.length, 160);
    await page.waitForFunction(() => (document.querySelector("#gLiveInstructions")?.textContent || "").includes("Dòng 160:"), null, { timeout: 60000 });
    globalThis.P0_LONG_ID = id;
  });

  await step("P0-2 create: pasting 161 paragraphs into an empty Nhiệm vụ chung is refused with a Vietnamese message; the editor keeps its content", async () => {
    await newForm("P0 dán vượt");
    const before = await editorText(COMMON);
    await paste(COMMON, lines(161, 10));
    await page.waitForFunction(() => !document.querySelector("#gCreateErr").classList.contains("hidden"));
    assert.ok((await createErr()).startsWith('Không dán được vào "Nhiệm vụ chung"'), await createErr());
    assert.equal(await editorText(COMMON), before);
    await closeForm();
  });

  await step("P0-3 create: 161 paragraphs at save are refused BEFORE any write, naming the field; content unchanged; the same for Nhiệm vụ nhóm 2", async () => {
    await newForm("P0 161 đoạn");
    await paste(COMMON, lines(160, 20)); await typeAtEnd(COMMON, ["Enter", "x"]);
    const text = await editorText(COMMON);
    await saveCreateExpectError('"Nhiệm vụ chung" có 161 đoạn/khối, vượt giới hạn 160');
    assert.equal(await editorText(COMMON), text);
    await typeAtEnd(COMMON, ["Backspace", "Backspace"]);
    await paste(GROUP(2), lines(160, 20)); await typeAtEnd(GROUP(2), ["Enter", "y"]);
    await saveCreateExpectError('"Nhiệm vụ nhóm 2" có 161 đoạn/khối, vượt giới hạn 160');
    await closeForm();
  });

  await step("P0-4 create: 80,001 characters and a 20,001-character paragraph are refused with the measured value", async () => {
    await newForm("P0 ký tự");
    await paste(COMMON, lines(160)); await typeAtEnd(COMMON, ["z"]);
    await saveCreateExpectError("80.001 ký tự, vượt giới hạn 80.000");
    await closeForm();
    await newForm("P0 đoạn dài");
    await paste(COMMON, "ế".repeat(20000)); await typeAtEnd(COMMON, ["z"]);
    await saveCreateExpectError("một đoạn dài 20.001 ký tự, vượt giới hạn 20.000 ký tự mỗi đoạn");
    await closeForm();
  });

  await step("P0-5 web-new / Rules-old window + image integrity: 45 paragraphs and an uploaded image (V2, previous cap 40) are refused as a SERVER LIMIT (not 'no permission'); the image object is NOT deleted; after the Rules release the retry saves and the image displays", async () => {
    await setRules(PREVIOUS_RULES);
    await newForm("P0 cửa sổ chuyển tiếp");
    const imagePath = await uploadImage(COMMON);
    assert.ok(await storageExists(imagePath), "uploaded");
    await paste(COMMON, lines(45, 30));   // with an image the document is V2, whose previous server cap is 40 blocks
    const text = await editorText(COMMON);
    await saveCreateExpectError('Máy chủ hiện chỉ nhận tối đa 40 đoạn/khối cho "Nhiệm vụ chung"');
    assert.equal(await editorText(COMMON), text, "content kept");
    assert.ok(await page.$(COMMON + ' [data-rt-block="image"]'), "image block kept");
    assert.ok(await storageExists(imagePath), "the failed save did NOT delete the uploaded image");
    await setRules(P0_RULES);
    const id = await saveCreateOk();
    const a = await get(`groupActivities/${id}`);
    assert.ok(a.instructionsRich.blocks.some((b) => b.type === "image" && b.storagePath === imagePath), "saved document references the image");
    assert.ok(await storageExists(imagePath), "the image object exists after the successful retry");
    await page.waitForFunction(() => { const img = document.querySelector("#gLiveInstructions img"); return img && img.complete && img.naturalWidth > 0; }, null, { timeout: 60000 });
  });

  await step("P0-6 cancel: images uploaded into a never-saved form are removed only after the server confirms the activity does not exist", async () => {
    await newForm("P0 hủy");
    const imagePath = await uploadImage(COMMON);
    assert.ok(await storageExists(imagePath));
    await closeForm();
    const t0 = Date.now(); while (await storageExists(imagePath)) { assert.ok(Date.now() - t0 < 20000, "cleanup within 20 s"); await new Promise((r) => setTimeout(r, 300)); }
  });

  await step("P0-7 edit form: Nhiệm vụ nhóm 1 at 161 paragraphs is refused naming the group; nothing written; back to 160 the form closes", async () => {
    const id = globalThis.P0_LONG_ID; const before = await get(`groupActivities/${id}/topics/1`);
    await openGroups(); await page.click(`[data-group-info="${id}"]`); await page.waitForSelector("#siSave", { timeout: 30000 });
    await typeAtEnd("#si-1-topic-rt", ["Enter", "x"]);
    await page.click("#siSave");
    await page.waitForFunction(() => (document.querySelector("#siError")?.textContent || "").length > 0, null, { timeout: 60000 });
    const msg = await textOf("#siError"); assert.ok(msg.includes('"Nhiệm vụ nhóm 1" có 161 đoạn/khối, vượt giới hạn 160'), msg);
    assert.deepEqual(await get(`groupActivities/${id}/topics/1`), before, "nothing written");
    await typeAtEnd("#si-1-topic-rt", ["Backspace", "Backspace"]);
    await page.click("#siSave"); await page.waitForFunction(() => !document.querySelector("#siSave"), null, { timeout: 60000 });
  });

  await step("P0-8 edit form in the web-new / Rules-old window: 35 paragraphs refused as a server limit with content kept; after the Rules release the same save succeeds", async () => {
    await newForm("P0 sửa ngắn"); await paste(COMMON, lines(5, 30)); const id = await saveCreateOk();
    await setRules(PREVIOUS_RULES);
    await openGroups(); await page.click(`[data-group-info="${id}"]`); await page.waitForSelector("#siSave", { timeout: 30000 });
    await paste("#si-0-instructions-rt", lines(30, 30, 100));
    const text = await editorText("#si-0-instructions-rt");
    await page.click("#siSave");
    await page.waitForFunction(() => (document.querySelector("#siError")?.textContent || "").length > 0, null, { timeout: 60000 });
    const msg = await textOf("#siError"); assert.ok(msg.includes('Máy chủ hiện chỉ nhận tối đa 20 đoạn/khối cho "Nhiệm vụ chung"'), msg);
    assert.equal(await editorText("#si-0-instructions-rt"), text, "content kept");
    await setRules(P0_RULES);
    await page.click("#siSave"); await page.waitForFunction(() => !document.querySelector("#siSave"), null, { timeout: 60000 });
    assert.equal((await get(`groupActivities/${id}`)).instructionsRich.blocks.length, 34);   // the first pasted line joins the paragraph holding the caret: 5 + 30 - 1
  });

  // Known pre-existing baseline race (Vault: teacherOverview writes innerHTML after navigating away) is reported, not hidden.
  const KNOWN = "Cannot set properties of null (setting 'innerHTML')";
  const unknown = pageErrors.filter((m) => m !== KNOWN);
  console.log("page error stacks:", JSON.stringify(pageErrorStacks)); console.log("page errors: known baseline teacherOverview race x" + (pageErrors.length - unknown.length) + ", other " + unknown.length);
  assert.deepEqual(unknown, [], "no other uncaught page errors");
  console.log("ALL PASS (" + results.length + " steps)");
} catch (e) {
  console.error("FAIL", e && e.stack || e); if (pageErrors.length) console.error("page errors:", pageErrors);
  try { await page.screenshot({ path: path.join(dir, "failure.png") }); } catch {}
  process.exitCode = 1;
} finally {
  await browser.close(); server.close();
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(emu.pid), "/T", "/F"], { shell: true }); else emu.kill("SIGINT");
}
