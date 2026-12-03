import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { JSDOM } from "jsdom";
import { htmlToRichBlocks } from "../../rich-text-paste-html.mjs";
import { validateRichText } from "../../rich-text-contract.mjs";
import { RichTextEditor } from "../../rich-text-editor.mjs";

const fixture = name => readFileSync(new URL(name, import.meta.url), "utf8");
const word = fixture("word.html");
const rtf = fixture("word.rtf");
const paragraph = (text, format) => ({ type: "paragraph", runs: [{ text, ...format }] });
const imageBlock = ({ mimeType, size, name }) => ({
  type: "image", storagePath: `groupActivityContent/u/a/common/${name}`, alt: "", mimeType, size
});

function setup(t, options = {}) {
  const { window } = new JSDOM("<main></main>", { pretendToBeVisual: true });
  const doc = window.document;
  const editor = new RichTextEditor({ doc, win: window, container: doc.querySelector("main"), ...options });
  t.after(() => { editor.destroy(); window.close(); });
  return { window, doc, editor };
}

function select(window, node, start = 0, end = start) {
  const range = window.document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(range);
}

function paste(editor, html, plain = "", rich = "") {
  let prevented = false;
  const operation = editor._handlePaste({
    preventDefault: () => { prevented = true; },
    clipboardData: { getData: type => ({ "text/html": html, "text/plain": plain, "text/rtf": rich })[type] || "" }
  });
  assert.equal(prevented, true);
  return operation;
}

test("Word clipboard maps ordered blocks, run tokens, list levels, merged cells, repeated headers and RTF bytes", t => {
  const { doc } = setup(t);
  const result = htmlToRichBlocks(doc, word, { rtf });
  assert.deepEqual(result.notices, []);
  const { blocks, images } = result;
  assert.deepEqual(blocks.map(block => block.type), [
    "paragraph", "paragraph", "paragraph", "paragraph", "paragraph", "__image", "table", "__image", "table", "table"
  ]);
  assert.deepEqual(blocks[0], { ...paragraph("Tiêu đề", { size: 24, bold: true }), align: "center" });
  assert.deepEqual(blocks[1], paragraph("Nội dung đỏ", { italic: true, underline: true, color: "red", font: "times", size: 18 }));
  assert.deepEqual(blocks.slice(2, 5).map(({ list, indent }) => [list, indent]), [["number", undefined], ["number", 1], ["bullet", undefined]]);
  assert.deepEqual(blocks[6].rows.map(row => row.cells.length), [4, 4, 4]);
  assert.deepEqual(blocks[6].rows[0].cells[0].runs, [{ text: "A", bold: true }, { text: "\nB" }]);
  assert.deepEqual(blocks[6].rows[1].cells[1].runs, []);
  assert.deepEqual(blocks.slice(8).map(block => block.rows.length), [10, 6]);
  assert.deepEqual(blocks[8].rows[0], blocks[9].rows[0]);
  assert.deepEqual(images.map(image => [image.index, image.mimeType, Buffer.from(image.bytes).toString("hex")]), [
    [0, "image/png", "89504e470d0a1a0a"], [1, "image/jpeg", "ffd8ffd9"]
  ]);
  const valid = blocks.map(block => block.type === "__image"
    ? imageBlock({ name: `asset-${block.index}.png`, mimeType: images[block.index].mimeType, size: images[block.index].bytes.length }) : block);
  assert.equal(validateRichText({ version: 2, blocks: valid }), true);
});

test("inert parser and live editor discard scripts, hidden content, attributes and image URLs", async t => {
  const { editor, window, doc } = setup(t);
  const html = '<p style="background:url(https://example.test/tracker)"><a href="javascript:alert(1)">Nội dung</a>' +
    '<script>alert(1)</script><span style="display:none">hidden</span><img src="https://example.test/img" onerror="alert(1)"></p>';
  const result = htmlToRichBlocks(doc, html);
  assert.deepEqual(result.blocks, [paragraph("Nội dung")]);
  assert.equal(result.notices.length, 1);
  select(window, editor.editableEl.querySelector("[data-rt-block]"));
  await paste(editor, html);
  assert.equal(editor.getPlainText(), "Nội dung");
  assert.equal(editor.editableEl.querySelector("script,a,img,[onerror],[href],[style*='url']"), null);
});

test("rich inline paste replaces the selection, preserves the suffix, and commits one undo step", async t => {
  let changes = 0;
  const { editor, window } = setup(t, { onChange: () => changes++ });
  editor.setRichText({ version: 1, blocks: [paragraph("abcd")] });
  changes = 0;
  select(window, editor.editableEl.querySelector("[data-rt-run]").firstChild, 1, 3);
  await paste(editor, "<p><b>X</b><i>Y</i></p>");
  assert.deepEqual(editor.getRichText().value.blocks[0].runs, [
    { text: "a" }, { text: "X", bold: true }, { text: "Y", italic: true }, { text: "d" }
  ]);
  assert.equal(changes, 1);
  assert.equal(window.getSelection().anchorNode.textContent, "Y");
  assert.equal(window.getSelection().anchorOffset, 1);
  editor._undo();
  assert.equal(editor.getPlainText(), "abcd");
});

test("over-limit rich paste restores DOM and leaves history and change callback untouched", async t => {
  const errors = [];
  let changes = 0;
  const { window, editor } = setup(t, { onLimitExceeded: error => errors.push(error), onChange: () => changes++ });
  editor.setRichText({ version: 1, blocks: [paragraph("before")] });
  const state = editor.editableEl.innerHTML;
  const history = editor._history.length;
  changes = 0;
  select(window, editor.editableEl.querySelector("[data-rt-run]").firstChild, 1, 4);
  await paste(editor, `<p>${"x".repeat(10000)}</p>`.repeat(10));
  assert.equal(editor.editableEl.innerHTML, state);
  assert.deepEqual(errors, [{ operation: "paste", reason: "limit_exceeded" }]);
  assert.equal(editor._history.length, history);
  assert.equal(changes, 0);
});

test("paste inside a table cell takes the existing plain-text route", async t => {
  const { editor, window } = setup(t);
  editor.setRichText({ version: 2, blocks: [{ type: "table", rows: [{ cells: [{ runs: [{ text: "cell" }] }] }] }] });
  const cell = editor.editableEl.querySelector("[data-rt-cell] [data-rt-run]").firstChild;
  select(window, cell, 4);
  await paste(editor, "<p><b>ignored</b></p>", " plain");
  assert.deepEqual(editor.getRichText().value.blocks[0].rows[0].cells[0].runs, [{ text: "cell plain" }]);
});

test("mixed paste locks while uploading sequentially and omits a failed image without reordering", async t => {
  const files = [];
  const notices = [];
  const { editor, window } = setup(t, {
    onPasteNotice: messages => notices.push(...messages),
    onImageUpload: async file => {
      files.push(file);
      assert.equal(editor.rootEl.querySelector('[role="status"]').textContent, "Đang dán…");
      assert.equal(editor.editableEl.querySelector("[data-rt-text-region]").getAttribute("contenteditable"), "false");
      if (files.length === 2) throw Error("upload failed");
      return imageBlock({ mimeType: file.type, size: file.size, name: file.name });
    }
  });
  editor.setRichText({ version: 1, blocks: [paragraph("startend")] });
  select(window, editor.editableEl.querySelector("[data-rt-run]").firstChild, 5);
  await paste(editor, '<p>A</p><img src="data:image/png;base64,AQID"><p>B</p><img src="data:image/jpeg;base64,BAUG">');
  assert.deepEqual(files.map(file => [file.name, file.type, file.size]), [["pasted-1.png", "image/png", 3], ["pasted-2.jpg", "image/jpeg", 3]]);
  assert.equal(notices.length, 1);
  assert.equal(editor.rootEl.querySelector('[role="status"]'), null);
  assert.deepEqual(editor.getRichText().value.blocks.map(block => block.runs?.[0]?.text || block.type), ["start", "A", "image", "B", "end"]);
  editor._undo();
  assert.equal(editor.getPlainText(), "startend");
});

test("table and run caps keep text order and issue notices", t => {
  const { doc } = setup(t);
  const cells = "<td><p>" + "x".repeat(1001) + "</p></td>" + "<td>next</td>".repeat(8);
  const runs = Array.from({ length: 22 }, (_, i) => i % 2 ? "<i>b</i>" : "<b>a</b>").join("");
  const { blocks, notices } = htmlToRichBlocks(doc, `<p>${runs}</p><table><tr>${cells}</tr></table>`);
  assert.equal(blocks[0].runs.length, 20);
  assert.deepEqual(blocks[0].runs.at(-1), { text: "bab" });
  assert.equal(blocks[1].rows[0].cells.length, 8);
  assert.equal(blocks[1].rows[0].cells[0].runs[0].text.length, 1000);
  assert.equal(notices.length, 3);
  assert.ok(validateRichText({ version: 2, blocks }));
});

test("Word conditional list labels, HTML nesting and table line breaks retain structure", t => {
  const { doc } = setup(t);
  const { blocks } = htmlToRichBlocks(doc, `
    <p style="mso-list:l1 level2 lfo2"><!--[if !supportLists]><span style="mso-list:Ignore">A.&nbsp;</span><![endif]-->T</p>
    <ol><li>Parent<ul><li><b>Child</b></li></ul></li></ol>
    <p style="margin-left:72pt">First<br>Second</p>
    <table><tr><td><i>One</i><br><b>Two</b></td></tr></table>
  `);
  assert.deepEqual(blocks, [
    { ...paragraph("T"), list: "number", indent: 1 },
    { ...paragraph("Parent"), list: "number" },
    { ...paragraph("Child", { bold: true }), list: "bullet", indent: 1 },
    { ...paragraph("First"), indent: 2 },
    { ...paragraph("Second"), indent: 2 },
    { type: "table", rows: [{ cells: [{ runs: [{ text: "One", italic: true }, { text: "\n" }, { text: "Two", bold: true }] }] }] }
  ]);
});

test("mixed document does one normalization and counts images already in the editor", async t => {
  let uploads = 0;
  let fullPasses = 0;
  const notices = [];
  const { editor, window } = setup(t, {
    onImageUpload: async file => {
      uploads++;
      assert.equal(editor.getRichText().ok, false, "a form cannot save the interim selection deletion");
      return imageBlock({ mimeType: file.type, size: file.size, name: file.name });
    },
    onPasteNotice: messages => notices.push(...messages)
  });
  const existing = Array.from({ length: 6 }, (_, i) => imageBlock({ mimeType: "image/png", name: `old-${i}.png`, size: 1 }));
  editor.setRichText({ version: 2, blocks: [...existing, { type: "paragraph", runs: [] }] });
  const normalize = editor._normalizeAllBlocks.bind(editor);
  editor._normalizeAllBlocks = () => { fullPasses++; normalize(); };
  select(window, editor.editableEl.querySelector('[data-rt-block="paragraph"]'));
  const html = "<p>Word paragraph</p>".repeat(60) + "<table><tr><td>Cell</td></tr></table>".repeat(3) +
    '<img src="data:image/png;base64,AQID">'.repeat(5);
  await paste(editor, html);
  assert.equal(fullPasses, 1);
  assert.equal(uploads, 4);
  assert.deepEqual(notices, ["Có 1 ảnh không dán được, vui lòng chèn bằng nút Chèn ảnh"]);
  const { blocks } = editor.getRichText().value;
  assert.equal(blocks.filter(block => block.type === "image").length, 10);
  assert.equal(blocks.filter(block => block.type === "table").length, 3);
  assert.equal(blocks.filter(block => block.type === "paragraph" && block.runs.length).length, 60);
});
