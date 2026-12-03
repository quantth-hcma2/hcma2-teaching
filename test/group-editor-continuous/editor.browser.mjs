import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";

const playwright = process.env.PLAYWRIGHT_PACKAGE || "playwright";
const { chromium } = await import(isAbsolute(playwright) ? pathToFileURL(playwright).href : playwright);
const css = readFileSync(new URL("../../index.html", import.meta.url), "utf8").match(/<style>([\s\S]*?)<\/style>/)[1];
const scripts = new Set([
  "/rich-text-editor.mjs", "/rich-text-editor-serializer.mjs", "/rich-text-contract.mjs",
  "/rich-text-renderer.mjs", "/rich-text-paste-html.mjs"
]);
const picture = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+nkR0AAAAASUVORK5CYII=";
const image = { type: "image", storagePath: "groupActivityContent/u/a/common/test.png", alt: "Mô tả", mimeType: "image/png", size: 1 };
const table = { type: "table", rows: [{ cells: [{ runs: [{ text: "A" }] }, { runs: [{ text: "B" }] }] }] };
const p = text => ({ type: "paragraph", runs: [{ text }] });
let browser;
let server;
let base;

before(async () => {
  server = createServer((req, res) => {
    const path = new URL(req.url, "http://127.0.0.1").pathname;
    if (path === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><div class="rt-editor-host"></div>`);
    } else if (scripts.has(path)) {
      res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
      res.end(readFileSync(new URL(`../..${path}`, import.meta.url)));
    } else res.writeHead(404).end();
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE,
    args: ["--no-proxy-server"]
  });
});

after(async () => {
  await browser?.close();
  await new Promise(resolve => server ? server.close(resolve) : resolve());
});

async function mount(t, value, options = {}) {
  const page = await browser.newPage(options);
  page.setDefaultTimeout(8000);
  t.after(async () => page.close());
  await page.goto(base);
  await page.evaluate(async ({ value, image, picture }) => {
    const { RichTextEditor } = await import("/rich-text-editor.mjs");
    const bytes = await fetch(picture).then(response => response.blob());
    window.editor = new RichTextEditor({
      container: document.querySelector(".rt-editor-host"),
      onImageUpload: async file => ({ ...image, mimeType: file.type, size: file.size }),
      resolveImageUrl: () => URL.createObjectURL(bytes)
    });
    window.editor.setRichText(value);
  }, { value, image, picture });
  return page;
}

async function caret(page, selector, offset) {
  await page.locator(selector).first().evaluate((node, offset) => {
    const editingHost = node.closest("[contenteditable]");
    editingHost.focus();
    const range = document.createRange();
    const run = node.querySelector("[data-rt-run]")?.firstChild;
    range.setStart(run || node, offset);
    range.collapse(true);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  }, offset);
}

const documentValue = page => page.evaluate(() => window.editor.getRichText().value);
const island = '[data-rt-block="image"]';

test("arrow keys select an image, Backspace selects then deletes, and Undo restores it", async t => {
  const value = { version: 2, blocks: [p("Trước"), image, p("Sau")] };
  const page = await mount(t, value);
  await caret(page, '[data-rt-block="paragraph"]', 5);
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator(island).getAttribute("data-rt-selected"), "1");
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.evaluate(() => getSelection().anchorNode.textContent), "Sau");
  await page.keyboard.press("Backspace");
  assert.equal(await page.locator(island).count(), 1);
  await page.keyboard.press("Backspace");
  assert.deepEqual((await documentValue(page)).blocks, [p("Trước"), p("Sau")]);
  await page.keyboard.press("Control+z");
  assert.deepEqual(await documentValue(page), value);
});

test("typing and Enter after selecting an image add paragraphs without modifying the image", async t => {
  const page = await mount(t, { version: 2, blocks: [image, p("Sau")] });
  await page.locator(island).click();
  await page.keyboard.press("A");
  assert.deepEqual((await documentValue(page)).blocks, [image, p("A"), p("Sau")]);
  await page.locator(island).click();
  await page.keyboard.press("Enter");
  assert.deepEqual((await documentValue(page)).blocks, [image, { type: "paragraph", runs: [] }, p("A"), p("Sau")]);
});

test("Tab moves between cells, adds one row with one undo, and ArrowDown exits the last row", async t => {
  const page = await mount(t, { version: 2, blocks: [table, p("Sau")] });
  await caret(page, "[data-rt-cell]", 0);
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "B");
  await page.keyboard.press("Shift+Tab");
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "A");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  assert.equal(await page.locator("tr").count(), 2);
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.evaluate(() => getSelection().anchorNode.textContent), "Sau");
  await page.keyboard.press("Control+z");
  assert.equal(await page.locator("tr").count(), 1);
});

test("toolbar inserts a table and an uploaded image at saved carets", async t => {
  const page = await mount(t, { version: 1, blocks: [p("ABCDEF")] });
  await caret(page, '[data-rt-block="paragraph"]', 3);
  await page.getByRole("button", { name: "Chèn bảng 3×3" }).click();
  let value = await documentValue(page);
  assert.deepEqual(value.blocks.map(block => block.runs?.[0]?.text || block.type), ["ABC", "table", "DEF"]);
  await page.keyboard.press("Control+z");
  await caret(page, '[data-rt-block="paragraph"]', 2);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Chèn ảnh" }).click();
  await (await chooser).setFiles({ name: "test.png", mimeType: "image/png", buffer: Buffer.from(picture.split(",")[1], "base64") });
  await page.waitForFunction(() => document.querySelector('[data-rt-block="image"]'));
  value = await documentValue(page);
  assert.deepEqual(value.blocks.map(block => block.runs?.[0]?.text || block.type), ["AB", "image", "CDEF"]);
});

test("Word fixture pastes in order with one undo and shows no caret-only blocks in JSON", async t => {
  const page = await mount(t, { version: 1, blocks: [{ type: "paragraph", runs: [] }] });
  const html = readFileSync(new URL("../group-word-paste/word.html", import.meta.url), "utf8");
  const rtf = readFileSync(new URL("../group-word-paste/word.rtf", import.meta.url), "utf8");
  await caret(page, '[data-rt-block="paragraph"]', 0);
  await page.evaluate(({ html, rtf }) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/html", html);
    clipboardData.setData("text/rtf", rtf);
    document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }, { html, rtf });
  await page.waitForFunction(() => document.querySelectorAll('[data-rt-block="image"]').length === 2);
  assert.deepEqual((await documentValue(page)).blocks.map(block => block.type), [
    "paragraph", "paragraph", "paragraph", "paragraph", "paragraph", "image", "table", "image", "table", "table"
  ]);
  await page.keyboard.press("Control+z");
  assert.deepEqual(await documentValue(page), { version: 1, blocks: [{ type: "paragraph", runs: [] }] });
});

test("360px touch viewport keeps image and table tools within bounds and supports alt and column editing", async t => {
  const wide = { type: "table", rows: [{ cells: Array.from({ length: 8 }, () => ({ runs: [{ text: "LongestCellContent" }] })) }] };
  const page = await mount(t, { version: 2, blocks: [image, wide] }, { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
  await page.locator(island).tap();
  await page.keyboard.press("Alt+F10");
  await page.keyboard.press("Enter");
  await page.getByRole("textbox", { name: "Mô tả ảnh" }).fill("Chú thích");
  assert.equal((await documentValue(page)).blocks[0].alt, "Chú thích");
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("textbox", { name: "Mô tả ảnh" }).isVisible(), false);
  await page.locator("[data-rt-cell]").first().tap();
  assert.equal(await page.getByRole("button", { name: "Thêm cột phải" }).isDisabled(), true);
  await page.getByRole("button", { name: "Xóa cột" }).tap();
  assert.equal(await page.locator("td").count(), 7);
  await page.getByRole("button", { name: "Thêm cột phải" }).tap();
  assert.equal(await page.locator("td").count(), 8);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= 360), true);
  for (const button of await page.locator("[data-rt-island-tools] button:visible").all()) {
    const bounds = await button.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 360 && bounds.height >= 44);
  }
});

test("native select-all can replace an entire mixed document and continue typing in the shared host", async t => {
  const page = await mount(t, { version: 2, blocks: [p("Trước"), image, table, p("Sau")] });
  await caret(page, '[data-rt-block="paragraph"]', 2);
  await page.keyboard.press("Control+a");
  await page.keyboard.type("new text");
  assert.deepEqual(await documentValue(page), { version: 1, blocks: [p("new text")] });
  await page.keyboard.press("Enter");
  await page.keyboard.type("next");
  assert.deepEqual(await documentValue(page), { version: 1, blocks: [p("new text"), p("next")] });
});

test("table reaches its row cap and Tab exits; deleting the selected table has one undo", async t => {
  const capped = { type: "table", rows: Array.from({ length: 10 }, () => ({ cells: [{ runs: [] }] })) };
  const page = await mount(t, { version: 2, blocks: [capped, p("Sau")] });
  await caret(page, "tr:last-child [data-rt-cell]", 0);
  await page.keyboard.press("Tab");
  assert.equal(await page.locator("tr").count(), 10);
  assert.equal(await page.evaluate(() => getSelection().anchorNode.textContent), "Sau");
  await page.keyboard.press("Backspace");
  assert.equal(await page.locator('[data-rt-block="table"]').count(), 1);
  await page.keyboard.press("Delete");
  assert.deepEqual(await documentValue(page), { version: 1, blocks: [p("Sau")] });
  await page.keyboard.press("Control+z");
  assert.deepEqual((await documentValue(page)).blocks, [capped, p("Sau")]);
});

test("contextual controls follow the selected block even when the document extends below the viewport", async t => {
  const page = await mount(t, { version: 2, blocks: [image, ...Array.from({ length: 50 }, (_, i) => p(`Đoạn ${i}`))] },
    { viewport: { width: 360, height: 700 } });
  await page.locator(island).click();
  const action = await page.getByRole("button", { name: "Mô tả ảnh" }).boundingBox();
  const photo = await page.locator(island).boundingBox();
  assert.ok(action.y >= 0 && action.y + action.height <= 700);
  assert.ok(Math.abs(action.y - (photo.y + photo.height)) < 70);
});
