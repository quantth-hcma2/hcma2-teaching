import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { RichTextEditor } from "../../rich-text-editor.mjs";
import { serializeToRichText } from "../../rich-text-editor-serializer.mjs";
import { validateRichText } from "../../rich-text-contract.mjs";

const paragraph = (text = "", extras = {}) => ({ type: "paragraph", runs: text ? [{ text }] : [], ...extras });
const image = { type: "image", storagePath: "groupActivityContent/u/a/common/sample.png", alt: "Ảnh mô tả", mimeType: "image/png", size: 1 };
const table = { type: "table", rows: [{ cells: [{ runs: [{ text: "Ô", italic: true }] }, { runs: [] }] }] };

function setup(t, value) {
  const { window } = new JSDOM("<main></main>", { pretendToBeVisual: true });
  const doc = window.document;
  const editor = new RichTextEditor({ doc, win: window, container: doc.querySelector("main") });
  editor.setRichText(value);
  t.after(() => { editor.destroy(); window.close(); });
  return { editor, window };
}

test("one paragraph editing host with noneditable islands and individually editable table cells", t => {
  const { editor } = setup(t, { version: 2, blocks: [image, table, image] });
  const root = editor.editableEl;
  assert.equal(root.getAttribute("contenteditable"), "true");
  assert.equal(root.querySelectorAll('[contenteditable="true"]:not([data-rt-cell])').length, 0);
  assert.equal(root.querySelectorAll('[contenteditable="false"][data-rt-block]').length, 3);
  assert.equal(root.querySelectorAll('[contenteditable="true"][data-rt-cell]').length, 2);
  assert.equal(root.querySelectorAll("[data-rt-caret-paragraph]").length, 4);
  assert.equal(root.querySelector('img').alt, "Ảnh mô tả");
  assert.equal(root.querySelector("button,input"), null);
});

test("serialization skips only untouched synthetic paragraphs and preserves authored empty paragraphs", t => {
  const value = { version: 2, blocks: [image, paragraph(), table, image] };
  const { editor } = setup(t, value);
  assert.deepEqual(serializeToRichText(editor.editableEl).value, value);
  editor.setRichText(value);
  const tail = editor.editableEl.querySelectorAll("[data-rt-caret-paragraph]")[2];
  editor._focusParagraph(tail, 0);
  editor._insertTextAtCaret("Sau ảnh");
  assert.deepEqual(editor.getRichText().value.blocks, [...value.blocks, paragraph("Sau ảnh")]);
});

test("loading V1, mixed V2, legacy string cells, and a 160-block fixture preserves saved JSON", t => {
  const oldCell = { type: "table", rows: [{ cells: ["Cũ", ""] }] };
  const fixtures = [
    { version: 1, blocks: [paragraph(), paragraph("Căn giữa", { align: "center", indent: 2, lineSpacing: "1.5", spacing: "wide" }), paragraph("Số", { list: "number" })] },
    { version: 2, blocks: [image, table, paragraph("Chữ")] },
    { version: 2, blocks: [oldCell, { type: "paragraph", runs: [{ text: "Gốc", size: 16, font: "default" }], align: "left" }] },
    { version: 2, blocks: [paragraph("Chỉ có chữ")] },
    { version: 2, blocks: Array.from({ length: 160 }, (_, i) => i % 16 ? paragraph(`Đoạn ${i}`) : image) }
  ];
  const { editor } = setup(t, fixtures[0]);
  for (const fixture of fixtures) {
    assert.equal(validateRichText(fixture), true);
    assert.equal(editor.setRichText(fixture).ok, true);
    assert.equal(JSON.stringify(editor.getRichText().value), JSON.stringify(fixture));
  }
});

for (const island of [image, table]) {
  test(`inserts ${island.type} at the caret between two formatted runs with one undo`, t => {
    const original = { version: 1, blocks: [{ type: "paragraph", runs: [{ text: "ĐầuCuối", bold: true }] }] };
    const { editor, window } = setup(t, original);
    const block = editor.editableEl.querySelector("[data-rt-block]");
    editor._focusParagraph(block, 3);
    assert.equal(window.getSelection().anchorOffset, 3);
    assert.equal(editor.insertBlock(island).ok, true);
    assert.deepEqual(editor.getRichText().value.blocks, [
      { type: "paragraph", runs: [{ text: "Đầu", bold: true }] }, island, { type: "paragraph", runs: [{ text: "Cuối", bold: true }] }
    ]);
    editor._undo();
    assert.deepEqual(editor.getRichText().value, original);
  });
}
