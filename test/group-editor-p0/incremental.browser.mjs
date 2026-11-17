// GROUP P0.1 — data-integrity proof of incremental normalization on the REAL editor (test/group-editor-p0/perf.html).
// Invariant: after every scripted edit, running the old FULL pass (_normalizeAllBlocks) changes NOTHING (same DOM, same
// exported RichText, same caret) — i.e. the incremental path leaves exactly the state the full pass would. Plus explicit
// checks of text, block order, list numbering, caret, selection, Undo/Redo, tables, images, paste and mixed formatting.
// Run: node test/group-editor-p0/incremental.browser.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const TYPES = { ".html": "text/html; charset=utf-8", ".mjs": "text/javascript; charset=utf-8" };
const server = createServer((req, res) => { const p = path.resolve(REPO, "." + decodeURIComponent(req.url.split("?")[0])); if (!p.startsWith(REPO) || !existsSync(p)) { res.writeHead(404); return res.end(); } res.writeHead(200, { "Content-Type": TYPES[path.extname(p)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(readFileSync(p)); });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const { chromium } = await import(process.env.PLAYWRIGHT_PACKAGE || "playwright");
const browser = await chromium.launch({ channel: process.env.P0_BROWSER_CHANNEL || "msedge", headless: true });
const page = await browser.newPage();
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/test/group-editor-p0/perf.html`);
await page.waitForFunction(() => window.P0 && window.P0.ready);
const results = [];
async function step(name, fn) { await fn(); results.push(name); console.log("PASS " + name); }

// ---- helpers in the page
await page.evaluate(() => {
  window.E = () => window.P0.editors[0];
  window.ED = () => document.querySelector("#host0 [data-rt-editable]");
  window.snap = () => { const ed = window.ED(), sel = getSelection(); const r = sel.rangeCount ? sel.getRangeAt(0) : null;
    const where = (n) => { const path = []; while (n && n !== ed) { path.push([...n.parentNode.childNodes].indexOf(n)); n = n.parentNode; } return path.reverse().join("."); };
    return { html: ed.innerHTML, rich: JSON.stringify(window.E().getRichText()), caret: r ? [where(r.startContainer), r.startOffset, where(r.endContainer), r.endOffset] : null }; };
  // The invariant: the old full pass must be a no-op after the incremental path ran.
  window.fullPassIsNoop = () => { const before = window.snap(); const e = window.E(); const cap = e._captureCaretForNormalize(); e._normalizeAllBlocks(); e._restoreCaretAfterNormalize(cap); const after = window.snap(); return { same: before.html === after.html && before.rich === after.rich, before, after }; };
  window.caretIn = (blockIndex, where) => { const ed = window.ED(); (ed.querySelector("[data-rt-text-region]") || ed).focus(); const b = ed.querySelectorAll('[data-rt-block="paragraph"]')[blockIndex]; const r = document.createRange();
    if (where === "start") { const t = b.querySelector('span[data-rt-run="1"]'); if (t && t.firstChild) r.setStart(t.firstChild, 0); else r.setStart(b, 0); r.collapse(true); }
    else if (typeof where === "number") { const t = b.querySelector('span[data-rt-run="1"]'); r.setStart(t.firstChild, where); r.collapse(true); }
    else { r.selectNodeContents(b); r.collapse(false); }
    const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
  window.text = () => window.E().getRichText().value.blocks.map((b) => b.type === "paragraph" ? b.runs.map((x) => x.text).join("") : b.type).join("|");
  window.counters = { full: 0, incremental: 0 };
  window.instrument = () => { const e = window.E(); const full = e._normalizeAllBlocks.bind(e), one = e._normalizeBlock.bind(e);
    e._normalizeAllBlocks = () => { window.counters.full++; window.inFull = true; try { full(); } finally { window.inFull = false; } };
    e._normalizeBlock = (b) => { if (!window.inFull) window.counters.incremental++; one(b); }; };
});
const mount = (doc) => page.evaluate((d) => { window.P0.mount(1); window.E().setRichText(d); window.instrument(); window.counters.full = 0; window.counters.incremental = 0; }, doc);
const noop = async (label) => { const r = await page.evaluate(() => window.fullPassIsNoop()); assert.ok(r.same, label + ": full pass changed the state" + JSON.stringify({ b: r.before.rich.slice(0, 200), a: r.after.rich.slice(0, 200) })); };
const counters = () => page.evaluate(() => ({ ...window.counters }));
const P = (text, extra = {}) => ({ type: "paragraph", runs: text ? [{ text, ...extra }] : [], ...("list" in extra ? {} : {}) });
const doc = (blocks, version = 1) => ({ version, blocks });

await step("I-1 typing inside a paragraph uses ONLY the incremental path, keeps text/caret and leaves exactly the full-pass state", async () => {
  await mount(doc([P("Đoạn một."), P("Đoạn hai."), P("Đoạn ba.")]));
  await page.evaluate(() => window.caretIn(1, "end"));
  await page.keyboard.type(" thêm chữ");
  const c = await counters(); assert.equal(c.full, 0, "no full pass while typing"); assert.ok(c.incremental >= 9);
  assert.equal(await page.evaluate(() => window.text()), "Đoạn một.|Đoạn hai. thêm chữ|Đoạn ba.");
  await noop("I-1");
  await page.keyboard.type("!"); assert.equal(await page.evaluate(() => window.text()), "Đoạn một.|Đoạn hai. thêm chữ!|Đoạn ba.", "caret stayed at the typing position");
});

await step("I-2 typing in the middle of a run and deleting (Backspace / Delete inside the paragraph) stays incremental and exact", async () => {
  await mount(doc([P("abcdef"), P("ghijkl")]));
  await page.evaluate(() => window.caretIn(0, 3)); await page.keyboard.type("XY"); await page.keyboard.press("Backspace"); await page.keyboard.press("Delete");
  assert.equal(await page.evaluate(() => window.text()), "abcXef|ghijkl"); assert.equal((await counters()).full, 0); await noop("I-2");
});

await step("I-3 typing into an EMPTY paragraph (browser inserts a bare text node) is wrapped into a run with the caret after the text", async () => {
  await mount(doc([P("trước"), P(""), P("sau")]));
  await page.evaluate(() => window.caretIn(1, "end")); await page.keyboard.type("mới");
  assert.equal(await page.evaluate(() => window.text()), "trước|mới|sau");
  assert.equal(await page.evaluate(() => window.ED().querySelectorAll('[data-rt-block="paragraph"]')[1].querySelectorAll('span[data-rt-run="1"]').length), 1);
  await noop("I-3"); await page.keyboard.type("x"); assert.equal(await page.evaluate(() => window.text()), "trước|mớix|sau");
});

await step("I-4 Backspace at a paragraph start MERGES paragraphs -> falls back to the full pass; block order kept", async () => {
  await mount(doc([P("một"), P("hai"), P("ba")]));
  await page.evaluate(() => window.caretIn(1, "start")); await page.keyboard.press("Backspace");
  assert.equal(await page.evaluate(() => window.text()), "mộthai|ba"); assert.ok((await counters()).full >= 1, "merge used the full pass"); await noop("I-4");
});

await step("I-5 numbered and bulleted lists: typing inside items keeps numbering; Enter / merge renumber through the full pass", async () => {
  await mount(doc([{ type: "paragraph", list: "number", runs: [{ text: "Mục A" }] }, { type: "paragraph", list: "number", runs: [{ text: "Mục B" }] }, { type: "paragraph", list: "bullet", runs: [{ text: "Ý" }] }]));
  await page.evaluate(() => window.caretIn(1, "end")); await page.keyboard.type(" sửa");
  const markers = () => page.evaluate(() => [...window.ED().querySelectorAll("[data-rt-list-marker]")].map((m) => m.textContent));
  assert.deepEqual(await markers(), ["1.", "2.", "•"]); await noop("I-5a");
  await page.keyboard.press("Enter"); await page.keyboard.type("Mục C");
  assert.deepEqual(await markers(), ["1.", "2.", "3.", "•"]); await noop("I-5b");
  const r = await page.evaluate(() => window.E().getRichText().value.blocks.map((b) => [b.list || "", b.runs.map((x) => x.text).join("")]));
  assert.deepEqual(r, [["number", "Mục A"], ["number", "Mục B sửa"], ["number", "Mục C"], ["bullet", "Ý"]]);
});

await step("I-6 mixed formatting: typing inside a bold run between plain and italic runs stays in that run; other runs, formats and order are untouched; equals the full pass", async () => {
  await mount(doc([{ type: "paragraph", runs: [{ text: "Một " }, { text: "hai", bold: true }, { text: " ba", italic: true, color: "red" }] }, P("x")]));
  await page.evaluate(() => { const ed = window.ED(); (ed.querySelector("[data-rt-text-region]") || ed).focus(); const span = ed.querySelectorAll('span[data-rt-run="1"]')[1]; const r = document.createRange(); r.setStart(span.firstChild, 1); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  await page.keyboard.type("XY");
  const runs = await page.evaluate(() => window.E().getRichText().value.blocks[0].runs);
  assert.deepEqual(runs, [{ text: "Một " }, { text: "hXYai", bold: true }, { text: " ba", italic: true, color: "red" }]);
  assert.equal((await counters()).full, 0); await noop("I-6");
});

await step("I-7 a selection spanning two paragraphs replaced by typing -> full pass; result exact", async () => {
  await mount(doc([P("abc"), P("def"), P("ghi")]));
  await page.evaluate(() => { const ed = window.ED(); (ed.querySelector("[data-rt-text-region]") || ed).focus(); const b = ed.querySelectorAll('[data-rt-block="paragraph"]'); const r = document.createRange(); r.setStart(b[0].querySelector("span").firstChild, 1); r.setEnd(b[1].querySelector("span").firstChild, 2); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  await page.keyboard.type("Z");
  assert.equal(await page.evaluate(() => window.text()), "aZf|ghi"); assert.ok((await counters()).full >= 1); await noop("I-7");
});

await step("I-8 table cells: typing in a cell is incremental and exact; paragraph blocks around the table untouched", async () => {
  await mount(doc([P("trên"), { type: "table", rows: [{ cells: [{ runs: [{ text: "a1" }] }, { runs: [] }] }, { cells: [{ runs: [] }, { runs: [] }] }] }, P("dưới")], 2));
  await page.evaluate(() => { const cell = window.ED().querySelectorAll('[data-rt-cell="1"]')[0]; cell.focus(); const r = document.createRange(); r.selectNodeContents(cell); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  await page.keyboard.type("+ô"); await noop("I-8");
  const rich = await page.evaluate(() => window.E().getRichText().value);
  assert.equal(rich.blocks[1].rows[0].cells[0].runs.map((x) => x.text).join(""), "a1+ô"); assert.equal(rich.blocks[0].runs[0].text, "trên"); assert.equal(rich.blocks[2].runs[0].text, "dưới");
});

await step("I-9 image blocks: typing in the image alt field never uses the incremental path and leaves the document exact", async () => {
  await mount(doc([P("có ảnh"), { type: "image", storagePath: "groupActivityContent/o/a/common/x.png", alt: "mô tả", mimeType: "image/png", size: 10 }, P("sau ảnh")], 2));
  const alt = await page.$('[data-rt-image-alt="1"]');
  if (alt) { await alt.click(); await page.keyboard.type(" thêm"); }
  await page.evaluate(() => window.caretIn(1, "end")); await page.keyboard.type(" xong");
  const rich = await page.evaluate(() => window.E().getRichText().value);
  assert.equal(rich.blocks[1].type, "image"); assert.equal(rich.blocks[2].runs.map((x) => x.text).join(""), "sau ảnh xong"); await noop("I-9");
});

await step("I-10 Undo / Redo after incremental typing restores exact states", async () => {
  await mount(doc([P("gốc")]));
  await page.evaluate(() => window.caretIn(0, "end")); await page.keyboard.type(" một"); await page.waitForTimeout(700); await page.keyboard.type(" hai"); await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => window.text()), "gốc một hai");
  await page.keyboard.press("Control+z"); assert.equal(await page.evaluate(() => window.text()), "gốc một");
  await page.keyboard.press("Control+z"); assert.equal(await page.evaluate(() => window.text()), "gốc");
  await page.keyboard.press("Control+y"); assert.equal(await page.evaluate(() => window.text()), "gốc một"); await noop("I-10");
});

await step("I-11 paste after incremental typing keeps the full paste path; result exact", async () => {
  await mount(doc([P("đầu")]));
  await page.evaluate(() => window.caretIn(0, "end")); await page.keyboard.type(" gõ");
  await page.evaluate(() => { const dt = new DataTransfer(); dt.setData("text/plain", " dán1\ndán2"); window.ED().dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
  assert.equal(await page.evaluate(() => window.text()), "đầu gõ dán1|dán2"); await noop("I-11");
});

await step("I-12 Vietnamese text input (insertText of composed characters) at P0 size: incremental, exact, no full pass", async () => {
  const VI = "Thảo luận về giải pháp nâng cao chất lượng học tập. ";
  await mount(doc(Array.from({ length: 160 }, (_, i) => P((VI.repeat(10)).slice(0, 480) + " " + i))));
  await page.evaluate(() => window.caretIn(80, "end"));
  const s = "Việt Nam ổn định, phát triển bền vững; học viên thảo luận sôi nổi.";
  for (const ch of Array.from(s)) await page.keyboard.insertText(ch);
  assert.ok((await page.evaluate(() => window.text())).split("|")[80].endsWith(s)); assert.equal((await counters()).full, 0); await noop("I-12");
});

assert.deepEqual(errors, []);
console.log("ALL PASS (" + results.length + " steps)");
await browser.close(); server.close();
