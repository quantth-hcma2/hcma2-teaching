// GROUP P0-QA-EXT — student flow with P0-size content on the REAL index.html against LOCAL emulators on ISOLATED ports
// (never 8080 / 9099 / 9199). Synthetic accounts in the local Auth emulator only (teacher by REST, students anonymous).
// Covers: students join (375 px phone viewport), see Nhiệm vụ chung + their own Nhiệm vụ nhóm complete and in order (incl. an
// image), never another group's task; live update after the teacher edits; classroom presentation; network bytes per
// activity snapshot (timer write) as the bandwidth cost of long content.
// Run: node test/group-editor-p0/student.e2e.mjs
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import net from "node:net";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PROJECT = "demo-hcma2-production-prep";
const PORTS = { firestore: 8398, auth: 9198, storage: 9298, hub: 4418, logging: 4518, ws: 9398 };
for (const p of Object.values(PORTS)) assert.ok(![8080, 9099, 9199, 8212, 4400, 4500].includes(p));
const FS = `http://127.0.0.1:${PORTS.firestore}/v1/projects/${PROJECT}/databases/(default)/documents`;
const AUTH = `http://127.0.0.1:${PORTS.auth}/identitytoolkit.googleapis.com/v1`;
const STORAGE_RULES = process.env.P0_STORAGE_RULES || "C:/Users/Admin/hcma2-p0-evidence/emu/storage.rules";
const portFree = (port) => new Promise((resolve) => { const s = net.createServer(); s.once("error", () => resolve(false)); s.once("listening", () => s.close(() => resolve(true))); s.listen(port, "127.0.0.1"); });
for (const p of Object.values(PORTS)) assert.ok(await portFree(p), "port " + p + " must be free");
const dir = path.join(REPO, ".local-tools", "p0-student"); mkdirSync(dir, { recursive: true });
writeFileSync(path.join(dir, "firestore.rules"), readFileSync(path.join(REPO, "firestore.rules.production-candidate"), "utf8"));
writeFileSync(path.join(dir, "storage.rules"), readFileSync(STORAGE_RULES, "utf8"));
writeFileSync(path.join(dir, "firebase.json"), JSON.stringify({ firestore: { rules: "firestore.rules" }, storage: { rules: "storage.rules" }, emulators: {
  firestore: { host: "127.0.0.1", port: PORTS.firestore, websocketPort: PORTS.ws }, auth: { host: "127.0.0.1", port: PORTS.auth }, storage: { host: "127.0.0.1", port: PORTS.storage },
  hub: { host: "127.0.0.1", port: PORTS.hub }, logging: { host: "127.0.0.1", port: PORTS.logging }, ui: { enabled: false }, singleProjectMode: true } }));
const emu = spawn("firebase", ["emulators:start", "--only", "auth,firestore,storage", "--config", path.join(dir, "firebase.json"), "--project", PROJECT], { cwd: dir, shell: true, stdio: ["ignore", "pipe", "pipe"] });
let emuLog = ""; emu.stdout.on("data", (d) => { emuLog += d; }); emu.stderr.on("data", (d) => { emuLog += d; });
const waitFor = async (url, label, ms = 120000) => { const t0 = Date.now(); for (;;) { try { await fetch(url); return; } catch { if (Date.now() - t0 > ms) throw new Error(label + ": " + emuLog.slice(-1500)); await new Promise((r) => setTimeout(r, 500)); } } };
await waitFor(`http://127.0.0.1:${PORTS.firestore}/`, "firestore"); await waitFor(`http://127.0.0.1:${PORTS.auth}/`, "auth"); await waitFor(`http://127.0.0.1:${PORTS.storage}/`, "storage");
const OWNER = { Authorization: "Bearer owner", "Content-Type": "application/json" };
function enc(v) { if (v === null) return { nullValue: null }; if (v instanceof Date) return { timestampValue: v.toISOString() }; if (typeof v === "string") return { stringValue: v }; if (typeof v === "boolean") return { booleanValue: v }; if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }; return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } }; }
const put = async (p, data) => { const r = await fetch(`${FS}/${p}`, { method: "PATCH", headers: OWNER, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, enc(v)])) }) }); assert.ok(r.ok, "seed " + p); };
const PASS = "Pw-" + Math.random().toString(36).slice(2) + "-A1", TEACHER = "gv.p0.hv@example.test";
const su = await (await fetch(`${AUTH}/accounts:signUp?key=demo-key`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: TEACHER, password: PASS, returnSecureToken: true }) })).json();
await put(`users/${su.localId}`, { uid: su.localId, role: "teacher", status: "active", displayName: "GV P0 học viên (thử)", email: TEACHER, createdAt: new Date() });

const TYPES = { ".html": "text/html; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".json": "application/json", ".ttf": "font/ttf", ".png": "image/png", ".mp3": "audio/mpeg", ".svg": "image/svg+xml" };
function servedAppEnvironment() { let s = readFileSync(path.join(REPO, "app-environment.mjs"), "utf8");
  for (const [a, b] of [['authUrl: "http://127.0.0.1:9099"', `authUrl: "http://127.0.0.1:${PORTS.auth}"`], ["firestorePort: 8080", `firestorePort: ${PORTS.firestore}`], ["storagePort: 9199", `storagePort: ${PORTS.storage}`]]) { assert.equal(s.split(a).length - 1, 1); s = s.replace(a, b); }
  assert.ok(!s.includes("8080") && !s.includes("9099") && !s.includes("9199")); return s; }
const server = createServer((req, res) => { try { const u = req.url.split("?")[0]; const p = path.resolve(REPO, "." + decodeURIComponent(u === "/" ? "/index.html" : u)); if (!p.startsWith(REPO) || !existsSync(p)) { res.writeHead(404); return res.end(); } res.writeHead(200, { "Content-Type": TYPES[path.extname(p)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(path.basename(p) === "app-environment.mjs" ? servedAppEnvironment() : readFileSync(p)); } catch { res.writeHead(500); res.end(); } });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const { chromium } = await import(process.env.PLAYWRIGHT_PACKAGE || "playwright");
const browser = await chromium.launch({ channel: process.env.P0_BROWSER_CHANNEL || "msedge", headless: true });
const tctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await tctx.newPage(); const pageErrors = []; page.on("pageerror", (e) => pageErrors.push("teacher: " + e.message)); page.on("dialog", (d) => d.accept());
const results = {}; const steps = [];
async function step(name, fn) { await fn(); steps.push(name); console.log("PASS " + name); }
const NL = String.fromCharCode(10);
const LINE = (tag, i, len = 500) => { const head = tag + " " + String(i).padStart(3, "0") + ": "; return (head + "Thảo luận về giải pháp nâng cao chất lượng học tập, phát triển bền vững. ".repeat(12)).slice(0, len); };
const lines = (tag, n, len = 500) => Array.from({ length: n }, (_, k) => LINE(tag, k + 1, len)).join(NL);
async function caretAtEnd(host) { await page.evaluate((sel) => { const ed = document.querySelector(sel + " [data-rt-editable]"); (ed.querySelector("[data-rt-text-region]") || ed).focus(); const ps = ed.querySelectorAll('[data-rt-block="paragraph"]'); const r = document.createRange(); r.selectNodeContents(ps[ps.length - 1]); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, host); }
async function paste(host, text) { await caretAtEnd(host); await page.evaluate(([sel, t]) => { const ed = document.querySelector(sel + " [data-rt-editable]"); const dt = new DataTransfer(); dt.setData("text/plain", t); ed.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }, [host, text]); }
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
let code = "", activityId = "";

try {
  await step("ST-0 teacher creates an activity with an image + 159 paragraphs (≈ 80,000 characters) in Nhiệm vụ chung and 160 paragraphs in Nhiệm vụ nhóm 1, then opens it", async () => {
    await page.goto(`${base}/index.html?emulator=1`); await page.waitForSelector("#loginEmail", { timeout: 60000 });
    await page.fill("#loginEmail", TEACHER); await page.fill("#loginPass", PASS); await page.click("#loginBtn"); await page.waitForSelector(".navlink", { timeout: 60000 });
    await page.click('[data-nav="groups"]'); await page.waitForSelector("#groupNewBtn"); await page.click("#groupNewBtn"); await page.waitForSelector("#gCreate");
    await page.fill("#gTitle", "P0 học viên"); await page.fill("#gCount", "2"); await page.dispatchEvent("#gCount", "change");
    await page.waitForFunction(() => document.querySelectorAll("#gTopicEditors .rt-editor-host").length === 2);
    await page.setInputFiles('#gInstructionsEditor input[type="file"]', { name: "anh.png", mimeType: "image/png", buffer: PNG });
    await page.waitForFunction(() => !!document.querySelector('#gInstructionsEditor [data-rt-block="image"]'), null, { timeout: 30000 });
    await paste("#gInstructionsEditor", lines("Chung", 159));
    await paste("#gTopicEditors .field:nth-child(1) .rt-editor-host", lines("Nhóm1", 160));
    await paste("#gTopicEditors .field:nth-child(2) .rt-editor-host", lines("Nhóm2", 3, 60));
    await page.click("#gCreate"); await page.waitForFunction(() => location.hash.startsWith("#/group/"), null, { timeout: 120000 });
    activityId = decodeURIComponent(page.url().split("#/group/")[1]);
    await page.waitForSelector("#gOpen"); await page.click("#gOpen");
    await page.waitForFunction(() => (document.querySelector("#gStatusBadge")?.textContent || "").includes("Đang mở"), null, { timeout: 30000 });
    code = (await page.evaluate(() => document.querySelector(".group-head b")?.textContent || "")).trim(); assert.ok(/^[A-Z0-9]{6,8}$/.test(code), "join code " + code);
  });

  const sctx1 = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const s1 = await sctx1.newPage(); s1.on("pageerror", (e) => pageErrors.push("student1: " + e.message));
  const sctx2 = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const s2 = await sctx2.newPage(); s2.on("pageerror", (e) => pageErrors.push("student2: " + e.message));
  const join = async (p, group) => { await p.goto(`${base}/index.html?emulator=1&group=${code}`); await p.waitForSelector("#gsGroup", { timeout: 60000 }); await p.selectOption("#gsGroup", String(group)); await p.waitForFunction((g) => (document.querySelector("#gsTopicLabel")?.textContent || "").includes("nhóm " + g), group, { timeout: 60000 }); };
  const textOf = (p, sel) => p.evaluate((s) => document.querySelector(s)?.innerText || "", sel);
  const inOrder = (text, tag, n) => { let pos = 0; for (let i = 1; i <= n; i++) { const k = text.indexOf(tag + " " + String(i).padStart(3, "0") + ":", pos); if (k < 0) return "missing " + tag + " " + i; pos = k + 1; } return "ok"; };

  await step("ST-1 student on a 375 px phone joins Nhóm 1 and sees Nhiệm vụ chung (159 paragraphs + image) and Nhiệm vụ nhóm 1 (160 paragraphs) complete and in order; no horizontal overflow", async () => {
    const t0 = Date.now(); await join(s1, 1); results.joinToTopicMs = Date.now() - t0;
    await s1.waitForFunction(() => (document.querySelector("#gsLiveInstructions")?.innerText || "").includes("Chung 159:"), null, { timeout: 60000 });
    try { await s1.waitForFunction(() => (document.querySelector("#gsTopicContent")?.innerText || "").includes("Nhóm1 160:"), null, { timeout: 60000 }); }
    catch (e) { const t = await textOf(s1, "#gsTopic"); await s1.screenshot({ path: path.join(dir, "student-failure.png"), fullPage: false }); throw new Error("student topic text (" + t.length + " chars): " + JSON.stringify(t.slice(0, 160)) + " ... " + JSON.stringify(t.slice(-160))); }
    assert.equal(inOrder(await textOf(s1, "#gsLiveInstructions"), "Chung", 159), "ok");
    assert.equal(inOrder(await textOf(s1, "#gsTopicContent"), "Nhóm1", 160), "ok");
    await s1.evaluate(() => document.querySelector("#gsLiveInstructions figure")?.scrollIntoView());   // the renderer uses loading="lazy"
    try { await s1.waitForFunction(() => { const img = document.querySelector("#gsLiveInstructions img"); return img && img.complete && img.naturalWidth > 0; }, null, { timeout: 60000 }); }
    catch (e) { const st = await s1.evaluate(() => { const f = document.querySelector("#gsLiveInstructions figure"); const i = f && f.querySelector("img"); return { figure: !!f, cls: f && f.className, err: f && f.dataset.imageError, src: i && i.src.slice(0, 30), complete: i && i.complete, nw: i && i.naturalWidth }; }); await s1.screenshot({ path: path.join(dir, "student-image.png") }); throw new Error("student image: " + JSON.stringify(st)); }
    const overflow = await s1.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    results.phoneOverflow = overflow; assert.ok(overflow.sw <= overflow.cw + 1, "no horizontal scroll at 375 px: " + JSON.stringify(overflow));
    results.studentPageHeightPx = await s1.evaluate(() => document.documentElement.scrollHeight);
  });

  await step("ST-2 a second student in Nhóm 2 sees only Nhóm 2's task (never Nhóm 1's long topic)", async () => {
    await join(s2, 2);
    await s2.waitForFunction(() => (document.querySelector("#gsTopicContent")?.innerText || "").includes("Nhóm2 003:"), null, { timeout: 60000 });
    assert.ok(!(await textOf(s2, "#gsTopicContent")).includes("Nhóm1"));
  });

  await step("ST-3 live update: the teacher edits Nhiệm vụ chung (SỬA PHIÊN) and the joined student sees the change through the snapshot", async () => {
    await page.click("#gSessionInfo"); await page.waitForSelector("#siSave", { timeout: 30000 });
    await caretAtEnd("#si-0-instructions-rt"); await page.keyboard.type(" — CẬP NHẬT TRỰC TIẾP");
    const t0 = Date.now(); await page.click("#siSave"); await page.waitForFunction(() => !document.querySelector("#siSave"), null, { timeout: 60000 });
    await s1.waitForFunction(() => (document.querySelector("#gsLiveInstructions")?.innerText || "").includes("CẬP NHẬT TRỰC TIẾP"), null, { timeout: 30000 });
    results.liveUpdateMs = Date.now() - t0;
  });

  await step("ST-4 classroom presentation (Phóng to) shows the long Nhiệm vụ chung complete and in order", async () => {
    // P0-ON-50DC011 (Owner post-review R1, Gemini R1): wait until the TEACHER page itself shows the ST-3 update (renderCommonInstructions
    // updates #gLiveInstructions and the presentation together) before opening the presentation; the presentation assertion below is unchanged,
    // so a presentation that still shows the old text after the teacher card updated still FAILS.
    await page.waitForFunction(() => (document.querySelector("#gLiveInstructions")?.innerText || "").includes("CẬP NHẬT TRỰC TIẾP"), null, { timeout: 30000 });    await page.click("#gCommonExpand"); await page.waitForFunction(() => document.querySelector("dialog.classroom-presentation")?.open, null, { timeout: 30000 });
    const text = await page.evaluate(() => document.querySelector("dialog.classroom-presentation [data-content]").innerText);
    assert.equal(inOrder(text, "Chung", 159), "ok"); assert.ok(text.includes("CẬP NHẬT TRỰC TIẾP"));
    await page.click("dialog.classroom-presentation [data-close]");
  });

  await step("ST-5 bandwidth: bytes received by one student for ONE activity snapshot caused by a timer write (long Nhiệm vụ chung re-sent)", async () => {
    const cdp = await sctx1.newCDPSession(s1); await cdp.send("Network.enable");
    let bytes = 0; cdp.on("Network.dataReceived", (e) => { bytes += e.encodedDataLength || e.dataLength || 0; });
    await s1.waitForTimeout(1500); bytes = 0;
    const t0 = Date.now(); await page.click('[data-action="start"]');
    await s1.waitForFunction(() => /\d/.test(document.querySelector("#gsTimer")?.textContent || ""), null, { timeout: 30000 });
    await s1.waitForTimeout(2500);
    results.snapshotBytesPerStudentForOneTimerWrite = bytes; results.timerToStudentMs = Date.now() - t0;
    results.estimatedBytesFor40StudentsPerWrite = bytes * 40;
  });

  const known = "Cannot set properties of null (setting 'innerHTML')";
  results.pageErrors = pageErrors;
  assert.deepEqual(pageErrors.filter((m) => !m.endsWith(known)), [], "no unexpected page errors");
  writeFileSync(path.join(dir, "student-results.json"), JSON.stringify(results, null, 2));
  console.log("RESULTS " + JSON.stringify(results));
  console.log("ALL PASS (" + steps.length + " steps)");
} catch (e) {
  console.error("FAIL", e && e.stack || e); console.error("results so far", JSON.stringify(results), "errors", pageErrors);
  try { await page.screenshot({ path: path.join(dir, "teacher-failure.png") }); } catch {}
  process.exitCode = 1;
} finally {
  await browser.close(); server.close();
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(emu.pid), "/T", "/F"], { shell: true }); else emu.kill("SIGINT");
}
