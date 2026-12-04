// GROUP P0 — pure tests: the doubled contract limits through the real contract + trusted serializer, and the P0 helpers
// of index.html (extracted verbatim and evaluated with injected stand-ins for their few globals).
// Run: node --test test/group-editor-p0/limits.unit.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FakeDocument } from "../gate2b-rt-editor/fake-editor-dom.mjs";
import { legacyPlainTextToDom, serializeToRichText, createRunSpan } from "../../rich-text-editor-serializer.mjs";
import * as C from "../../rich-text-contract.mjs";

const para = (runs) => ({ type: "paragraph", runs });
const doc1 = (blocks) => ({ version: 1, blocks });
const rootFor = (text) => { const d = new FakeDocument(), root = d.createElement("div"); root.appendChild(legacyPlainTextToDom(d, text)); return { d, root }; };
const lines = (n, len, ch = "x") => Array.from({ length: n }, () => ch.repeat(len)).join("\n");

// ---------------- contract ----------------
test("CONTRACT: 160 blocks valid, 161 invalid (V1 and V2)", () => {
  assert.equal(C.validateRichText(doc1(Array.from({ length: 160 }, () => para([])))), true);
  assert.equal(C.validateRichText(doc1(Array.from({ length: 161 }, () => para([])))), false);
  assert.equal(C.validateRichText({ version: 2, blocks: Array.from({ length: 160 }, () => para([])) }), true);
  assert.equal(C.validateRichText({ version: 2, blocks: Array.from({ length: 161 }, () => para([])) }), false);
});
test("CONTRACT: 80,000 code points valid, 80,001 invalid; a run of 1,000 valid, 1,001 invalid; 20 runs x 1,000 = 20,000 per paragraph", () => {
  const full = doc1(Array.from({ length: 80 }, () => para([{ text: "a".repeat(1000) }])));
  assert.equal(C.validateRichText(full), true);
  full.blocks.push(para([{ text: "b" }]));
  assert.equal(C.validateRichText(full), false);
  assert.equal(C.validateRichText(doc1([para([{ text: "a".repeat(1001) }])])), false);
  assert.equal(C.validateRichText(doc1([para(Array.from({ length: 20 }, () => ({ text: "a".repeat(1000) })))])), true);
  assert.equal(C.validateRichText(doc1([para(Array.from({ length: 21 }, () => ({ text: "a" })))])), false);
});
test("CONTRACT: the 512 KiB JSON guard still rejects a document that satisfies every count limit (4-byte characters + full formatting)", () => {
  const blocks = Array.from({ length: C.MAX_BLOCKS }, () => para(Array.from({ length: C.MAX_RUNS_PER_BLOCK }, () => ({ text: "😀".repeat(25), bold: true, italic: true, font: "roboto", size: 24, color: "purple" }))));
  const d = doc1(blocks);
  assert.equal(blocks.reduce((s, b) => s + b.runs.reduce((t, r) => t + C.codePointLength(r.text), 0), 0), C.MAX_TOTAL_TEXT_LENGTH);
  assert.ok(new TextEncoder().encode(JSON.stringify(d)).length > C.MAX_SERIALIZED_BYTE_LENGTH);
  assert.equal(C.validateRichText(d), false);
});
test("CONTRACT: every document valid under the previous limits is still valid (raising maxima only)", () => {
  const old = doc1(Array.from({ length: 80 }, () => para(Array.from({ length: 20 }, () => ({ text: "ế".repeat(25), bold: true })))));
  assert.equal(C.validateRichText(old), true);
  assert.equal(C.validateRichText({ version: 2, blocks: [para([{ text: "x" }]), { type: "table", rows: [{ cells: ["a", { runs: [{ text: "b" }] }] }] }] }), true);
});

// ---------------- trusted serializer (the editor export path) ----------------
test("SERIALIZER: 160 paragraphs export, 161 fail closed without touching the authored text", () => {
  assert.equal(serializeToRichText(rootFor(lines(160, 10)).root).ok, true);
  const { root } = rootFor(lines(161, 10)); const before = root.textContent;
  assert.deepEqual(serializeToRichText(root), { ok: false, reason: "limit_exceeded" });
  assert.equal(root.textContent, before);
});
test("SERIALIZER: 80,000 characters export (160 x 500), 80,001 fail closed", () => {
  const ok = serializeToRichText(rootFor(lines(160, 500)).root);
  assert.equal(ok.ok, true); assert.equal(C.richTextToPlainText(ok.value).replace(/\n/g, "").length, 80000);
  assert.equal(serializeToRichText(rootFor(lines(159, 500) + "\n" + "x".repeat(501)).root).ok, false);
});
test("SERIALIZER: one paragraph of 20,000 characters exports as 20 runs of 1,000; 20,001 fails closed", () => {
  const ok = serializeToRichText(rootFor("ế".repeat(20000)).root);
  assert.equal(ok.ok, true); assert.equal(ok.value.blocks[0].runs.length, 20);
  assert.ok(ok.value.blocks[0].runs.every((r) => C.codePointLength(r.text) === 1000));
  const { root } = rootFor("ế".repeat(20001)); const before = root.textContent;
  assert.equal(serializeToRichText(root).ok, false); assert.equal(root.textContent, before);
});
test("SERIALIZER: partitioning cannot bypass 20 runs per paragraph with mixed formatting", () => {
  const { d, root } = rootFor("x".repeat(19001));                    // 20 runs after partitioning
  assert.equal(serializeToRichText(root).ok, true);
  root.firstChild.firstChild.appendChild(createRunSpan(d, { text: "y", bold: true }));   // a 21st, differently formatted run
  assert.equal(serializeToRichText(root).ok, false);
});

// ---------------- index.html helpers ----------------
const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const START = "// GROUP P0 (2026-10-15, Owner-approved): pre-save budget", END = "async function openSessionInfoEditor(";
const helperSource = html.slice(html.indexOf(START), html.indexOf(END, html.indexOf(START)));
function helpers(over = {}) {
  const calls = { deleted: [], toasts: [] };
  const b = {
    RT_MAX_BLOCKS: C.MAX_BLOCKS, RT_MAX_RUNS_PER_BLOCK: C.MAX_RUNS_PER_BLOCK, RT_MAX_RUN_TEXT_LENGTH: C.MAX_RUN_TEXT_LENGTH,
    RT_MAX_TOTAL_TEXT_LENGTH: C.MAX_TOTAL_TEXT_LENGTH, RT_MAX_SERIALIZED_BYTE_LENGTH: C.MAX_SERIALIZED_BYTE_LENGTH,
    richTextToPlainText: C.richTextToPlainText, mapError: (e) => "MAPERROR:" + (e && e.code), STATE: { user: { uid: "owner" } },
    getDocFromServer: async () => ({ exists: () => false, data: () => ({}) }),
    rollbackNewGroupAssets: async (paths) => { calls.deleted.push(...paths); return []; },
    toast: (m) => calls.toasts.push(m), document: { getElementById: () => null }, ...over
  };
  const fns = new Function(...Object.keys(b), helperSource + "\nreturn { GROUP_P0_LIMITS, groupFirestoreDocBytes, groupFirestoreValueBytes, groupRichLimitMessage, groupPasteLimitMessage, groupCreateWrites, groupEditWrites, groupBudgetProblem, groupPreviousServerCapOverflow, classifyGroupSaveError, groupCreateAlreadyCommitted, groupCleanupUnsavedCreateImages, groupFieldLabel };")(...Object.values(b));
  return { ...fns, calls };
}
const blocksDoc = (n, version = 1) => ({ version, blocks: Array.from({ length: n }, () => para([{ text: "x" }])) });

test("HELPERS: the block of P0 helpers exists once, between RICH_ROW_KEY and openSessionInfoEditor", () => {
  assert.ok(helperSource.length > 1000); assert.equal(html.split(START).length - 1, 1);
  const h = helpers(); assert.equal(h.GROUP_P0_LIMITS.blocks, 160); assert.equal(h.GROUP_P0_LIMITS.paragraphChars, 20000); assert.equal(h.GROUP_P0_LIMITS.docBytes, 900 * 1024); assert.equal(h.GROUP_P0_LIMITS.requestBytes, 9 * 1024 * 1024);
});
test("HELPERS: Firestore size estimate follows the documented formula", () => {
  const h = helpers();
  assert.equal(h.groupFirestoreValueBytes("ế"), 4); assert.equal(h.groupFirestoreValueBytes(7), 8); assert.equal(h.groupFirestoreValueBytes(true), 1); assert.equal(h.groupFirestoreValueBytes(null), 1);
  assert.equal(h.groupFirestoreValueBytes({ ab: "c" }), 3 + 2); assert.equal(h.groupFirestoreValueBytes([1, "a"]), 8 + 2);
  assert.equal(h.groupFirestoreDocBytes("groupActivities/a", { x: 1 }), (16 + 2) + 16 + (2 + 8) + 32);
});
test("HELPERS: per-field JSON > 512 KiB, document > 900 KiB and request > 9 MiB are refused before any write, naming the field", () => {
  const h = helpers();
  const heavy = doc1(Array.from({ length: 160 }, () => para(Array.from({ length: 20 }, () => ({ text: "😀".repeat(25), bold: true, italic: true, font: "roboto", size: 24, color: "purple" })))));
  assert.match(h.groupBudgetProblem(h.groupCreateWrites("A", heavy, [])), /^"Nhiệm vụ chung" quá lớn \(.* KiB \/ 512 KiB\)/);
  const fat = doc1([para([{ text: "a" }])]);
  const writes = h.groupCreateWrites("A", fat, [fat]); writes[1].data.topic = "ế".repeat(310000);        // ~909 KiB document
  assert.match(h.groupBudgetProblem(writes), /^"Nhiệm vụ nhóm 1" quá lớn để lưu trong một bản ghi \(.* KiB \/ 900 KiB\)/);
  const big = Array.from({ length: 12 }, () => { const w = { label: "x", path: "groupActivities/A/topics/1", rich: fat, data: { topic: "ế".repeat(270000) }, allowance: 64 }; return w; });
  assert.match(h.groupBudgetProblem(big), /^Tổng nội dung của tất cả các nhóm quá lớn để lưu một lần \(.* MiB \/ 9 MiB\)/);
  assert.equal(h.groupBudgetProblem(h.groupCreateWrites("A", blocksDoc(160), Array.from({ length: 12 }, () => blocksDoc(160)))), "");
});
test("HELPERS: limit messages name the field, the measured value and the limit", () => {
  const h = helpers();
  assert.match(h.groupRichLimitMessage("Nhiệm vụ nhóm 3", { blocks: 161, chars: 10, longestParagraph: 1, maxRuns: 1 }), /^"Nhiệm vụ nhóm 3" có 161 đoạn\/khối, vượt giới hạn 160\. Nội dung vẫn được giữ\./);
  assert.match(h.groupRichLimitMessage("Nhiệm vụ chung", { blocks: 10, chars: 80001, longestParagraph: 1, maxRuns: 1 }), /có 80\.001 ký tự, vượt giới hạn 80\.000/);
  assert.match(h.groupRichLimitMessage("Nhiệm vụ chung", { blocks: 1, chars: 20001, longestParagraph: 20001, maxRuns: 21 }), /một đoạn dài 20\.001 ký tự, vượt giới hạn 20\.000 ký tự mỗi đoạn/);
  assert.match(h.groupRichLimitMessage("Nhiệm vụ chung", { blocks: 1, chars: 30, longestParagraph: 30, maxRuns: 21 }), /đổi định dạng quá nhiều lần \(tối đa 20 lần mỗi đoạn\)/);
  assert.match(h.groupRichLimitMessage("Nhiệm vụ chung", { blocks: 1, chars: 30, longestParagraph: 30, maxRuns: 1 }), /vượt giới hạn dữ liệu cho phép \(tối đa 512 KiB/);
  assert.match(h.groupPasteLimitMessage("Nhiệm vụ nhóm 2"), /^Không dán được vào "Nhiệm vụ nhóm 2".*Nội dung hiện có được giữ nguyên\.$/);
  assert.equal(h.groupFieldLabel("instructions", null), "Nhiệm vụ chung"); assert.equal(h.groupFieldLabel("topic", 7), "Nhiệm vụ nhóm 7");
});
test("CLASSIFY: permission-denied above the PREVIOUS server cap (V1 20 / V2 40, up to 160) is a server limit, never 'no permission'", () => {
  const h = helpers(), denied = { code: "permission-denied", message: "Missing or insufficient permissions." };
  for (const [n, v, cap] of [[21, 1, 20], [160, 1, 20], [41, 2, 40], [160, 2, 40]]) {
    const msg = h.classifyGroupSaveError(denied, [{ label: "Nhiệm vụ nhóm 1", rich: blocksDoc(n, v) }]);
    assert.match(msg, new RegExp("^Máy chủ hiện chỉ nhận tối đa " + cap + " đoạn/khối cho \"Nhiệm vụ nhóm 1\""), n + "/" + v);
    assert.ok(!/không có quyền/i.test(msg));
  }
  for (const [n, v] of [[20, 1], [40, 2], [161, 1]]) assert.match(h.classifyGroupSaveError(denied, [{ label: "x", rich: blocksDoc(n, v) }]), /^Tài khoản không có quyền sửa hoạt động này/);
  assert.match(h.classifyGroupSaveError(denied, []), /^Tài khoản không có quyền/);
});
test("CLASSIFY: 1 MiB entity, network, plain errors and every other code (falls back to the unchanged shared mapError)", () => {
  const h = helpers();
  assert.match(h.classifyGroupSaveError({ code: "invalid-argument", message: "3 INVALID_ARGUMENT: maximum entity size is 1048576 bytes" }, []), /^Nội dung vượt giới hạn 1 MiB/);
  assert.equal(h.classifyGroupSaveError({ code: "invalid-argument", message: "other" }, []), "MAPERROR:invalid-argument");
  assert.match(h.classifyGroupSaveError({ code: "unavailable" }, []), /^Mất kết nối\. Nội dung vẫn được giữ/);
  assert.match(h.classifyGroupSaveError({ code: "deadline-exceeded" }, []), /^Mất kết nối/);
  assert.equal(h.classifyGroupSaveError(new Error("Thông báo cụ thể"), []), "Thông báo cụ thể");
  assert.equal(h.classifyGroupSaveError({ code: "internal" }, []), "MAPERROR:internal");
});
test("IMAGES: unsaved create images are deleted ONLY when the server refuses the activity read (it does not exist); an existing activity or an unknown outcome keeps them", async () => {
  const paths = new Set(["groupActivityContent/owner/A/common/x.png"]);
  let h = helpers({ getDocFromServer: async () => { const e = new Error("denied"); e.code = "permission-denied"; throw e; } });
  await h.groupCleanupUnsavedCreateImages(paths, { id: "A" }); assert.deepEqual(h.calls.deleted, [...paths]);
  h = helpers({ getDocFromServer: async () => ({ exists: () => true, data: () => ({ ownerId: "owner" }) }) });
  await h.groupCleanupUnsavedCreateImages(paths, { id: "A" }); assert.deepEqual(h.calls.deleted, []);
  h = helpers({ getDocFromServer: async () => { const e = new Error("offline"); e.code = "unavailable"; throw e; } });
  await h.groupCleanupUnsavedCreateImages(paths, { id: "A" }); assert.deepEqual(h.calls.deleted, []);
  h = helpers(); await h.groupCleanupUnsavedCreateImages(new Set(), { id: "A" }); assert.deepEqual(h.calls.deleted, []);
});
test("RECONCILE: a coded save error is a success only when the server holds the activity owned by the current teacher", async () => {
  let h = helpers({ getDocFromServer: async () => ({ exists: () => true, data: () => ({ ownerId: "owner" }) }) });
  assert.equal(await h.groupCreateAlreadyCommitted({ id: "A" }, { code: "unavailable" }), true);
  assert.equal(await h.groupCreateAlreadyCommitted({ id: "A" }, new Error("limit")), false, "client-side limit errors never reconcile");
  h = helpers({ getDocFromServer: async () => ({ exists: () => true, data: () => ({ ownerId: "someone-else" }) }) });
  assert.equal(await h.groupCreateAlreadyCommitted({ id: "A" }, { code: "unavailable" }), false);
  h = helpers({ getDocFromServer: async () => { throw Object.assign(new Error("x"), { code: "permission-denied" }); } });
  assert.equal(await h.groupCreateAlreadyCommitted({ id: "A" }, { code: "permission-denied" }), false);
});
test("EDIT WRITES: the budget measures the resulting document (stored fields + patch) and the request (patch only)", () => {
  const h = helpers(), rich = blocksDoc(5);
  const model = { rows: [{ ref: { path: "groupActivities/A" }, original: { title: "t", instructions: "old" }, group: undefined }, { ref: { path: "groupActivities/A/topics/1" }, original: { group: 1, topic: "o" }, group: 1 }] };
  const w = h.groupEditWrites(model, [null, { richKey: "topicRich", richValue: rich, plainKey: "topic", plainValue: "x" }]);
  assert.equal(w.length, 1); assert.equal(w[0].label, "Nhiệm vụ nhóm 1"); assert.equal(w[0].data.group, 1); assert.deepEqual(w[0].request, { topicRich: rich, topic: "x" });
});
