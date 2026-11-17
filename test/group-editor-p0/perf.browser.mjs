// GROUP P0 — editor performance at the doubled limits (PF-1..PF-8, PF-10 of GROUP_EDITOR_P0_PREFLIGHT_R1 section 6), measured
// on the production RichText modules in a local harness page (no Firebase, no network). Thresholds are DATA for the Owner:
// a value above the "review" threshold is reported, never "fixed" here. Writes JSON to P0_PERF_OUT (or prints it).
// Run: node test/group-editor-p0/perf.browser.mjs
import { createServer } from "node:http";
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const TYPES = { ".html": "text/html; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".js": "text/javascript; charset=utf-8" };
const server = createServer((req, res) => { const u = req.url.split("?")[0]; const p = path.resolve(REPO, "." + decodeURIComponent(u)); if (!p.startsWith(REPO) || !existsSync(p)) { res.writeHead(404); return res.end(); } res.writeHead(200, { "Content-Type": TYPES[path.extname(p)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(readFileSync(p)); });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/test/group-editor-p0/perf.html`;
const { chromium } = await import(process.env.PLAYWRIGHT_PACKAGE || "playwright");
const browser = await chromium.launch({ channel: process.env.P0_BROWSER_CHANNEL || "msedge", headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const cdp = await page.context().newCDPSession(page);
await cdp.send("Performance.enable");
const heapMB = async () => { await cdp.send("HeapProfiler.collectGarbage").catch(() => {}); const m = await cdp.send("Performance.getMetrics"); return +(m.metrics.find((x) => x.name === "JSHeapUsedSize").value / 1048576).toFixed(1); };
await page.goto(url); await page.waitForFunction(() => window.P0 && window.P0.ready);

// Documents (built in the page from the real contract): E1 160 x 500 (1 run), E2 160 x 500 (20 formatted runs), E3 4 x 20,000.
await page.evaluate(() => {
  const VI = "Thảo luận về giải pháp nâng cao chất lượng học tập, phát triển kinh tế – xã hội địa phương. ";
  const take = (n) => { let s = ""; while (Array.from(s).length < n) s += VI; return Array.from(s).slice(0, n).join(""); };
  const FMT = [{ bold: true }, { italic: true }, { underline: true }, { color: "red" }, { size: 18 }, { font: "times" }, { strike: true }, { color: "blue", size: 20 }];
  const doc = (blocks, chars, runs, fmt) => ({ version: 1, blocks: Array.from({ length: blocks }, () => { const cps = Array.from(take(chars)), per = Math.ceil(cps.length / runs); return { type: "paragraph", runs: Array.from({ length: runs }, (_, r) => ({ text: cps.slice(r * per, (r + 1) * per).join(""), ...(fmt ? FMT[r % FMT.length] : {}) })).filter((r) => r.text) }; }) });
  window.DOCS = { E1: doc(160, 500, 1, false), E2: doc(160, 500, 20, true), E3: doc(4, 20000, 20, true) };
  for (const [k, d] of Object.entries(window.DOCS)) if (!window.P0.C.validateRichText(d)) throw new Error(k + " invalid under the P0 contract");
});
const R = { machine: { cpus: os.cpus().length, cpu: os.cpus()[0]?.model, memGB: +(os.totalmem() / 1073741824).toFixed(1), platform: process.platform }, results: {} };
const median = (a) => { const s = [...a].sort((x, y) => x - y); return +s[Math.floor(s.length / 2)].toFixed(1); };
const p95 = (a) => { const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(s.length * 0.95))].toFixed(1); };

async function timeIn(fnSource, arg) { return page.evaluate(([src, a]) => { const fn = new Function("a", src); const t0 = performance.now(); fn(a); return performance.now() - t0; }, [fnSource, arg]); }
async function settle() { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); }

// PF-1 open (setRichText -> first frame), PF-5 export (getRichText), PF-8 student render
for (const k of ["E1", "E2", "E3"]) {
  const open = [], exp = [], render = [];
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => window.P0.mount(1));
    open.push(await page.evaluate(async (key) => { const t0 = performance.now(); window.P0.editors[0].setRichText(window.DOCS[key]); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return performance.now() - t0; }, k));
    exp.push(await timeIn("const r = window.P0.editors[0].getRichText(); if (!r.ok) throw new Error('export failed');", null));
    render.push(await timeIn("const v = document.getElementById('view'); window.P0.renderRichText(v, window.DOCS[a], '', undefined);", k));
  }
  R.results["PF-1 open " + k + " (ms, median)"] = median(open);
  R.results["PF-5 getRichText " + k + " (ms, median)"] = median(exp);
  R.results["PF-8 renderRichText " + k + " (ms, median)"] = median(render);
}

// PF-2 / PF-3 typing latency (keydown -> next frame after the input event), at the end and in the middle of E2
async function typingLatency(position, keys, viaInsertText) {
  await page.evaluate(() => window.P0.mount(1)); await page.evaluate(() => window.P0.editors[0].setRichText(window.DOCS.E2)); await settle();
  await page.evaluate((pos) => {
    const ed = document.querySelector("#host0 [data-rt-editable]"); const region = ed.querySelector("[data-rt-text-region]") || ed; region.focus();
    const paras = ed.querySelectorAll('[data-rt-block="paragraph"]'); const target = pos === "middle" ? paras[80] : paras[paras.length - 1];
    const r = document.createRange(); r.selectNodeContents(target); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    window.LAT = []; let t0 = 0;
    ed.addEventListener("keydown", () => { t0 = performance.now(); }, true);
    ed.addEventListener("beforeinput", () => { if (!t0) t0 = performance.now(); }, true);
    ed.addEventListener("input", () => { const s0 = t0; requestAnimationFrame(() => { window.LAT.push(performance.now() - s0); }); t0 = 0; }, true);
  }, position);
  for (const k of keys) { if (viaInsertText) await page.keyboard.insertText(k); else await page.keyboard.type(k); }
  await settle(); await page.waitForTimeout(700);
  const lat = await page.evaluate(() => window.LAT);
  const text = await page.evaluate(() => document.querySelector("#host0 [data-rt-editable]").innerText);
  return { lat, text };
}
const ascii = Array.from({ length: 200 }, (_, i) => "abcdefghij"[i % 10]);
let t = await typingLatency("end", ascii, false);
R.results["PF-2 typing at end of E2: p95 / median (ms, 200 keys)"] = [p95(t.lat), median(t.lat)];
t = await typingLatency("middle", ascii, false);
R.results["PF-2 typing in the middle of E2: p95 / median (ms, 200 keys)"] = [p95(t.lat), median(t.lat)];
const VN = Array.from("Việt Nam ổn định phát triển bền vững, học viên thảo luận sôi nổi; ").slice(0, 60);
const vnKeys = Array.from({ length: 200 }, (_, i) => VN[i % VN.length]);
t = await typingLatency("end", vnKeys, true);
R.results["PF-3 Vietnamese text input (insertText, composed characters): p95 / median (ms, 200 chars)"] = [p95(t.lat), median(t.lat)];
R.results["PF-3 Vietnamese characters all present (0 errors)"] = t.text.includes(vnKeys.join(""));

// PF-4 paste 20,000 / 80,000 characters (synchronous handler)
for (const [label, n, lineLen] of [["20,000 chars, one paragraph", 1, 20000], ["80,000 chars, 160 paragraphs", 160, 500]]) {
  await page.evaluate(() => window.P0.mount(1)); await settle();
  const ms = await page.evaluate(([n, len]) => {
    const line = Array.from("Thảo luận nhóm về chính sách. ".repeat(Math.ceil(len / 20))).slice(0, len).join("");
    const text = Array.from({ length: n }, () => line).join(String.fromCharCode(10));
    const ed = document.querySelector("#host0 [data-rt-editable]"); const region = ed.querySelector("[data-rt-text-region]") || ed; region.focus();
    const p = ed.querySelector('[data-rt-block="paragraph"]'); const r = document.createRange(); r.selectNodeContents(p); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    const dt = new DataTransfer(); dt.setData("text/plain", text);
    const t0 = performance.now(); ed.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); return performance.now() - t0;
  }, [n, lineLen]);
  R.results["PF-4 paste " + label + " (ms)"] = +ms.toFixed(1);
}

// PF-6 Undo / Redo after 100 discrete operations on E2; PF-7 heap
await page.evaluate(() => window.P0.mount(1)); await page.evaluate(() => window.P0.editors[0].setRichText(window.DOCS.E2)); await settle();
const heapBefore = await heapMB();
await page.evaluate(() => {
  const e = window.P0.editors[0], ed = document.querySelector("#host0 [data-rt-editable]"); const region = ed.querySelector("[data-rt-text-region]") || ed; region.focus();
  const paras = ed.querySelectorAll('[data-rt-block="paragraph"]');
  for (let i = 0; i < 100; i++) { const p = paras[i % paras.length]; const r = document.createRange(); r.selectNodeContents(p); const s = getSelection(); s.removeAllRanges(); s.addRange(r); e.boldBtn.click(); }
});
const heap100 = await heapMB();
const undo = [];
for (let i = 0; i < 20; i++) undo.push(await timeIn("window.P0.editors[0]._undo();", null));
R.results["PF-6 undo step on E2 after 100 operations (ms, median / max)"] = [median(undo), +Math.max(...undo).toFixed(1)];
R.results["PF-7 JS heap: E2 loaded / after 100 undo snapshots (MB)"] = [heapBefore, heap100];
await page.evaluate(() => window.P0.mount(13)); await page.evaluate(() => window.P0.editors.forEach((e) => e.setRichText(window.DOCS.E2))); await settle();
R.results["PF-7 JS heap: 13 editors each at E2 (create form with 12 groups) (MB)"] = await heapMB();

// PF-10 CPU throttling 4x
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
t = await typingLatency("end", ascii.slice(0, 100), false);
R.results["PF-10 typing at end of E2 with 4x CPU throttling: p95 / median (ms, 100 keys)"] = [p95(t.lat), median(t.lat)];
await page.evaluate(() => window.P0.mount(1)); await page.evaluate(() => window.P0.editors[0].setRichText(window.DOCS.E2));
const expT = []; for (let i = 0; i < 3; i++) expT.push(await timeIn("window.P0.editors[0].getRichText();", null));
R.results["PF-10 getRichText E2 with 4x CPU throttling (ms, median)"] = median(expT);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });

await browser.close(); server.close();
const out = JSON.stringify(R, null, 2);
if (process.env.P0_PERF_OUT) writeFileSync(process.env.P0_PERF_OUT, out);
console.log(out);
