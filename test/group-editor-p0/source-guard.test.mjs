// GROUP P0 (Thảo luận nhóm — double content capacity) — scope / safety guard (pure).
// Relative to the production web release c6c66ed the slice changes EXACTLY: 5 constants (+ comment) in rich-text-contract.mjs,
// 2 block caps in firestore.rules.production-candidate, the 12 pinned edit pairs in index.html, and the historical tests
// listed in ALIGNED_TESTS; it adds only test/group-editor-p0/*. Every other tracked file is byte-identical.
// Run: node --test test/group-editor-p0/source-guard.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  CONTRACT_EDITS_P0, RULES_EDITS_P0, INDEX_EDITS_P0,
  reverseP0ContractEdits, reverseP0RulesEdits, reverseP0IndexEdits, applyP0ContractEdits, applyP0RulesEdits, applyP0IndexEdits,
  P0_BASE, P0_ALIGNED_TESTS, P0_ALIGNED_TEST_DIFF_SHA, EDITOR_EDITS_P01, applyP01EditorEdits, reverseP01EditorEdits, buildRsafeRules, RSAFE_EDITS
} from "./p0-edits.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
// REPLAY (P0-REPLAY-AB): the slice is replayed on origin/main ce89869 (Library V2 P4-S5). There the contract, the Rules candidate and the editor are
// byte-identical to c6c66ed (the production web release), so every byte statement below keeps its meaning; index.html also carries the three S5 pairs.
const BASE = "50dc011ccc1eba42dfb343071345a62f34e1c124";                                   // P0-ON-50DC011: replay base = origin/main 50dc011 (Mini Game D3); was ce898696 (P4-S5), before that c6c66ed (P4-S4)
// Preserve the original P0 byte checks against the reviewed P0 SHA. The merge
// already brought Main's Mini Game updates, so Issue #2 is scoped from the merge.
const P0_REVIEWED = "5e9f798752e6833a85d6cddbb126a16e7e8b02ec";
const WORD_PASTE_BASE = "391bca814553bb58cac20d029759b2ff4c301f10";
const CONTINUOUS_EDITOR_BASE = "4157a7d40a20a3b876c556430e04be45e720b02d";
const CONTINUOUS_MODIFIED = new Set([
  "index.html", "rich-text-editor.mjs", "rich-text-editor-serializer.mjs",
  "test/gate2b-rt-integration/source-guard.test.mjs", "test/group-editor-p0/source-guard.test.mjs",
  "test/group-word-paste/paste.test.mjs"
]);
const CONTINUOUS_ADDED = new Set([
  "test/group-editor-continuous/editor.test.mjs", "test/group-editor-continuous/editor.browser.mjs"
]);
const WORD_PASTE_MODIFIED = new Set([
  "index.html", "package.json", "package-lock.json", "rich-text-editor.mjs",
  "test/gate2b-rt-contract/renderer.test.mjs", "test/gate2b-rt-editor/serializer.test.mjs",
  "test/gate2b-rt-integration/source-guard.test.mjs", "test/gate2b-rt-rules/richtext-boundary.test.mjs",
  "test/group-editor-p0/source-guard.test.mjs"
]);
const WORD_PASTE_ADDED = new Set([
  "rich-text-paste-html.mjs", "test/group-word-paste/paste.test.mjs",
  "test/group-word-paste/word.html", "test/group-word-paste/word.rtf"
]);
const BASE_RULES_SHA = "F6B9DE012C7F7D3D0FCE6EFC19D760B3B2E0BCA9C9979811786EDE93C9B17D4A";  // the repo Rules candidate at the base (unchanged since ce898696); NOTE live Production is now a9d69b7b (= this + the Mini Game block, deployed outside the repo) - the Production P0 Rules are built separately (A-2: R-P0-PROD 1fc4dcfb)
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const gitBuf = (rev, p) => execFileSync("git", ["show", rev + ":" + p], { cwd: root, maxBuffer: 64 * 1024 * 1024 });
const text = (p) => readFileSync(root + p, "utf8");
const sha = (b) => createHash("sha256").update(b).digest("hex").toUpperCase();
const PRODUCT_EDITED = new Set(["rich-text-contract.mjs", "firestore.rules.production-candidate", "index.html", "rich-text-editor.mjs"]);   // P0.1: + the editor
// TIMER-AUDIO-10S (Owner real-Edge QA PASS 2026-10-29): not part of the P0 slice; exactly these two files are allowed, each byte-pinned
const TIMER_AUDIO_10S = Object.freeze({ "group-classroom-timer.mjs": "8D069128B7F9D2BBD89116FDAC22AF8AE5F58C1D8438F74B50DF5F5B18905682", "test/classroom-presentation/audio-latency.test.mjs": "84B7ADEDB97EB9D22C9F982BDA56A7C5CDC5CD72E78493BE2B0F1D394781D90E" });
const timerAudioOk = (p) => Object.hasOwn(TIMER_AUDIO_10S, p) && sha(readFileSync(root + p)) === TIMER_AUDIO_10S[p];
// Historical tests aligned by this slice (each one only reverses the P0 edits before its own unchanged pin, extends an
// allow-list by exact names, or moves a limit-boundary fixture to the new approved limit). Their exact changes are pinned
// by P0_ALIGNED_TEST_DIFF_SHA (generated) and checked below, so no aligned test can change further unnoticed.
const ALIGNED_TESTS = new Set(P0_ALIGNED_TESTS);
const changedLines = (f) => git("diff", "-U0", "--no-color", BASE, P0_REVIEWED, "--", f).split("\n")
  .filter((l) => (l.startsWith("+") || l.startsWith("-")) && !l.startsWith("+++") && !l.startsWith("---"));

test("ALIGNMENT PINS: every aligned historical test differs from the replay base by exactly its pinned change (SHA-256 of the changed lines); each one is marked GROUP P0", () => {
  assert.equal(P0_BASE, BASE);
  assert.equal(P0_ALIGNED_TESTS.length, 31 + 2 + 2);   // REPLAY: + the two P4-S5 tests aligned on replay (source-guard, historical-guard.negative); P0-ON-50DC011: + the two Mini Game guards (minigame-r1, minigame-sso-r1)
  for (const f of P0_ALIGNED_TESTS) {
    const lines = changedLines(f);
    assert.ok(lines.length > 0, f + " is changed");
    assert.equal(createHash("sha256").update(lines.join("\n"), "utf8").digest("hex"), P0_ALIGNED_TEST_DIFF_SHA[f], f + ": the change is exactly the pinned P0 alignment");
    assert.ok(lines.some((l) => l.startsWith("+") && l.includes("GROUP P0")), f + ": the alignment is marked GROUP P0");
    assert.ok(lines.filter((l) => l.startsWith("-")).length <= 12, f + ": the alignment stays small");
  }
});

const changes = (...refs) => git("diff", "--name-status", ...refs).trim().split("\n")
  .filter(Boolean).map(line => line.split("\t"));

test("SCOPE: original P0 slice touches only its product files, aligned tests and approved additions", () => {
  const all = changes(BASE, P0_REVIEWED);
  for (const [status, p] of all) {
    if (status === "A") assert.ok(/^test\/group-editor-p0\/[A-Za-z0-9._-]+$/.test(p) || timerAudioOk(p), "added outside the P0 allow-list: " + p);
    else if (status === "M") assert.ok(PRODUCT_EDITED.has(p) || ALIGNED_TESTS.has(p) || timerAudioOk(p), "modified outside the P0 allow-list: " + p);
    else assert.fail("unexpected P0 change: " + status + " " + p);
  }
  for (const p of PRODUCT_EDITED) assert.ok(all.some(([, q]) => q === p), p + " is part of the original slice");
});

test("SCOPE: Issue #2 changes only the editor, its mount points, and the approved test files and dependencies", () => {
  for (const [status, p] of changes(WORD_PASTE_BASE, CONTINUOUS_EDITOR_BASE)) {
    const allowed = status === "A" ? WORD_PASTE_ADDED.has(p) : status === "M" && WORD_PASTE_MODIFIED.has(p);
    assert.ok(allowed, `change outside Issue #2 scope: ${status} ${p}`);
  }
});

test("SCOPE: Issue #5 changes only editor modules, editor CSS, and the approved tests", () => {
  const untracked = git("ls-files", "--others", "--exclude-standard").trim().split("\n")
    .filter(Boolean).map(p => ["A", p]);
  for (const [status, p] of [...changes(CONTINUOUS_EDITOR_BASE), ...untracked]) {
    const allowed = status === "A" ? CONTINUOUS_ADDED.has(p) : status === "M" && CONTINUOUS_MODIFIED.has(p);
    assert.ok(allowed, `change outside Issue #5 scope: ${status} ${p}`);
  }
  const file = "index.html";
  const base = gitBuf(CONTINUOUS_EDITOR_BASE, file).toString("utf8");
  const current = text(file);
  const editorCss = /\.rt-editor-host \[data-rt-editable\]\{[\s\S]*?(?=\.rt-image\{)/;
  const currentCss = editorCss.exec(current)?.[0];
  const baseCss = editorCss.exec(base)?.[0];
  assert.ok(currentCss && baseCss);
  assert.ok(current.includes('from "./rich-text-editor.mjs?v=group-continuous-page";'));
  assert.equal(current.replace(currentCss, baseCss)
    .replace("?v=group-continuous-page", "?v=group-word-paste"), base);
});

test("EDITS: reversing the P0 pairs restores the exact replay-base bytes of the three product files; applying them to the replay base reproduces the tree", () => {
  assert.equal(CONTRACT_EDITS_P0.length, 2); assert.equal(RULES_EDITS_P0.length, 1); assert.equal(INDEX_EDITS_P0.length, 12);
  for (const [file, reverse, apply] of [["rich-text-contract.mjs", reverseP0ContractEdits, applyP0ContractEdits], ["firestore.rules.production-candidate", reverseP0RulesEdits, applyP0RulesEdits], ["index.html", reverseP0IndexEdits, applyP0IndexEdits]]) {
    const base = gitBuf(BASE, file).toString("utf8");
    const now = file === "index.html" ? gitBuf(P0_REVIEWED, file).toString("utf8") : text(file);
    assert.equal(sha(Buffer.from(reverse(now), "utf8")), sha(gitBuf(BASE, file)), file + ": reversal restores the replay base");
    assert.equal(apply(base), now, file + ": applying the pairs to the replay base reproduces the working tree");
    assert.equal(reverse(base), base, file + ": reversal is idempotent on the baseline");
  }
  assert.equal(sha(Buffer.from(reverseP0RulesEdits(text("firestore.rules.production-candidate")), "utf8")), BASE_RULES_SHA);
});

test("CONTRACT: the approved limits (160 blocks, 80,000 code points, 1,000 per run, 20 runs, 512 KiB) and nothing else", async () => {
  const c = await import("../../rich-text-contract.mjs");
  assert.equal(c.MAX_BLOCKS, 160); assert.equal(c.MAX_V2_BLOCKS, 160); assert.equal(c.MAX_RUNS_PER_BLOCK, 20);
  assert.equal(c.MAX_RUN_TEXT_LENGTH, 1000); assert.equal(c.MAX_TOTAL_TEXT_LENGTH, 80000); assert.equal(c.MAX_SERIALIZED_BYTE_LENGTH, 512 * 1024);
  assert.equal(c.MAX_RUNS_PER_BLOCK * c.MAX_RUN_TEXT_LENGTH, 20000, "one paragraph holds 20,000 code points");
  assert.equal(c.MAX_TABLE_ROWS, 10); assert.equal(c.MAX_TABLE_COLUMNS, 8); assert.equal(c.MAX_TABLE_CELL_LENGTH, 1000); assert.equal(c.MAX_IMAGES, 10); assert.equal(c.MAX_IMAGE_BYTES, 5 * 1024 * 1024);
  const removed = git("diff", "-U0", "--no-color", BASE, "--", "rich-text-contract.mjs").split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---"));
  assert.equal(removed.length, 5, "exactly four of the five constant lines (MAX_RUNS_PER_BLOCK is unchanged) + the byte-guard line are rewritten");
});

test("RULES: only the two RichText block caps change (V1 20 -> 160, V2 40 -> 160); version / shape / authorization untouched", () => {
  const diff = git("diff", "-U0", "--no-color", BASE, "--", "firestore.rules.production-candidate").split("\n").filter((l) => /^[-+](?![-+])/.test(l));
  assert.deepEqual(diff, [
    "-        ((value.version == 1 && value.blocks.size() <= 20) ||", "-         (value.version == 2 && value.blocks.size() <= 40));",
    "+        ((value.version == 1 && value.blocks.size() <= 160) ||", "+         (value.version == 2 && value.blocks.size() <= 160));"
  ]);
});

test("INDEX: shared helpers untouched (mapError, toast, openModal/closeModal, saveSessionInfo, Library V2 wiring); no dynamic import added; only the editor cache token and the three paste notice hooks change", () => {
  const base = gitBuf(WORD_PASTE_BASE, "index.html").toString("utf8");
  const now = gitBuf(CONTINUOUS_EDITOR_BASE, "index.html").toString("utf8");
  const slice = (src, a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
  for (const [a, b] of [["function mapError(", "/* ---------------- Trạng thái toàn cục"], ["function toast(", "function debounce("], ["let modalCloseCleanup=null;", "// Gate 1A: field-level conflict checks"], ["async function saveSessionInfo(", "// GATE 2B-RT-INTEGRATION: which SESSION_INFO_FIELDS"], ["function adminOrganizations(c){", "// P2-S4: ordinary membership management"]]) {
    assert.ok(now.includes(a), a); assert.equal(slice(now, a, b), slice(base, a, b), "unchanged: " + a);
  }
  assert.equal((now.match(/import\(/g) || []).length, (base.match(/import\(/g) || []).length, "no new dynamic import()");
  for (const line of ['import { renderRichText } from "./rich-text-renderer.mjs?v=20260923-e2e-fixes";', 'import { RichTextEditor } from "./rich-text-editor.mjs?v=group-word-paste";', 'import { validateRichText, richTextToPlainText, IMAGE_MIME_TYPES, MAX_IMAGE_BYTES, imagePathMatchesContext } from "./rich-text-contract.mjs";']) assert.ok(now.includes(line), line);
  assert.ok(!now.includes("rich-text-contract.mjs?v="), "the contract module keeps ONE module URL (no cache token)");
  const editNotice = 'onPasteNotice:messages=>{const el=host.querySelector("#siError");if(el)el.textContent=messages.join(" ");},';
  const createNotice = 'onPasteNotice:messages=>groupShowCreateNotice(messages.join(" ")),';
  assert.equal(now.split(editNotice).length - 1, 1);
  assert.equal(now.split(createNotice).length - 1, 2);
  assert.equal(now.replace("?v=group-word-paste", "?v=20260923-e2e-fixes")
    .replace(editNotice, "").replaceAll(createNotice, ""), base);
});

test("IMAGES: no Thảo luận nhóm save path deletes Storage objects; cleanup of unsaved create images requires the server to confirm the activity does not exist", () => {
  const html = text("index.html");
  const create = html.slice(html.indexOf("async function openGroupCreateForm("), html.indexOf("async function softDeleteGroupActivity("));
  const onclick = create.slice(create.indexOf('$("#gCreate").onclick=async()=>{'));
  assert.ok(!/rollbackNewGroupAssets|deleteObject/.test(onclick), "the create/clone save handler never deletes images");
  assert.ok(create.includes("if(!committed)void groupCleanupUnsavedCreateImages(uploadedPaths,aRef);"));
  const helper = html.slice(html.indexOf("async function groupCleanupUnsavedCreateImages("), html.indexOf("async function openSessionInfoEditor("));
  assert.ok(helper.indexOf("getDocFromServer(aRef)") < helper.indexOf("rollbackNewGroupAssets("), "server check precedes any deletion");
  assert.ok(/if\(snap\.exists\(\)\)return;/.test(helper) && /!=="permission-denied"\)return;/.test(helper), "existing activity or unknown outcome keeps images");
  const edit = html.slice(html.indexOf("async function openSessionInfoEditor("), html.indexOf("/* ---------------- GATE 1B.3-D1"));
  assert.ok(!/rollbackNewGroupAssets|deleteObject/.test(edit), "the edit form never deletes images");
});

test("UNTOUCHED: product files outside Issue #5 match its target branch bytes", () => {
  const files = git("ls-tree", "-r", "--name-only", CONTINUOUS_EDITOR_BASE).split("\n")
    .filter(p => p && !p.startsWith("test/") && !CONTINUOUS_MODIFIED.has(p));
  assert.ok(files.length > 50);
  for (const p of files) assert.equal(sha(readFileSync(root + p)), sha(gitBuf(CONTINUOUS_EDITOR_BASE, p)), p + " unchanged");
});

test("P0.1 EDITOR: rich-text-editor.mjs differs from c6c66ed by EXACTLY the four pinned P0.1 pairs (reversal restores the bytes; applying them to c6c66ed reproduces the tree); serializer / renderer / contract logic untouched", () => {
  assert.equal(EDITOR_EDITS_P01.length, 4);
  const base = gitBuf(BASE, "rich-text-editor.mjs").toString("utf8");
  const p0 = gitBuf(P0_REVIEWED, "rich-text-editor.mjs").toString("utf8");
  assert.equal(sha(Buffer.from(reverseP01EditorEdits(p0), "utf8")), sha(gitBuf(BASE, "rich-text-editor.mjs")));
  assert.equal(applyP01EditorEdits(base), p0);
  const removed = git("diff", "-U0", "--no-color", BASE, P0_REVIEWED, "--", "rich-text-editor.mjs").split("\n").filter((l) => l.startsWith("-") && !l.startsWith("---"));
  assert.equal(removed.length, 1, "only the single full-pass call line is rewritten");
  assert.ok(text("rich-text-editor.mjs").includes("else this._normalizeAllBlocks();"), "the full pass remains the fallback");
  for (const f of ["rich-text-editor-serializer.mjs", "rich-text-renderer.mjs"]) assert.equal(sha(gitBuf(CONTINUOUS_EDITOR_BASE, f)), sha(gitBuf(BASE, f)), f + " unchanged before Issue #5");
});

test("P0-RSAFE ARTIFACT: test/group-editor-p0/rsafe.firestore.rules is exactly the deployed ruleset (02ca5a30 = P0 reversed) + the three pinned R-SAFE edits; it is NOT the deploy candidate", () => {
  assert.equal(RSAFE_EDITS.length, 3);
  const previous = reverseP0RulesEdits(text("firestore.rules.production-candidate"));
  assert.equal(sha(Buffer.from(previous, "utf8")), BASE_RULES_SHA);
  const artifact = text("test/group-editor-p0/rsafe.firestore.rules");
  assert.equal(artifact, buildRsafeRules(previous));
  assert.equal(sha(Buffer.from(artifact, "utf8")), "A92BB278D17E3940D8EE9161C55ECC6D8C582D81BE11FA48733BD981D5E8FDA1");
  assert.ok(!text("firestore.rules.production-candidate").includes("richUpdateRsafe"), "the deploy candidate stays the P0 Rules");
});
