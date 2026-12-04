// GROUP P0-RSAFE — the rollback-safe Rules artifact (test/group-editor-p0/rsafe.firestore.rules) on a LOCAL emulator
// (demo project, never production). It must: keep activities that already store up to 160 blocks manageable (rename, open,
// close, timer, soft delete / restore, edit without growing), refuse NEW content above the previous caps, never widen
// authorization, and keep shape / version / 160-ceiling checks. Compared with the previous ruleset (02ca5a30).
// Port: GROUP_P0_EMULATOR_PORT (default 8398) — never 8080.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, setDoc, updateDoc, getDoc, serverTimestamp } from "firebase/firestore";
import { reverseP0RulesEdits, buildRsafeRules } from "./p0-edits.mjs";

const PORT = Number(process.env.GROUP_P0_EMULATOR_PORT || 8398);
assert.notEqual(PORT, 8080);
// P0-ON-50DC011 (Owner post-review R1): GROUP_P0_RULES_TARGET=PROD runs the SAME tests on the Production rollback Rules rebuilt on the
// live baseline a9d69b7b (R-SAFE-PROD 571b9f29, GROUP_P0_PROD_RSAFE_FILE) with the previous = R-P0-PROD reversed = a9d69b7b; hash-pinned.
const PROD = process.env.GROUP_P0_RULES_TARGET === "PROD";
const PREVIOUS = reverseP0RulesEdits(PROD ? readFileSync(process.env.GROUP_P0_PROD_RULES_FILE || "", "utf8") : readFileSync(new URL("../../firestore.rules.production-candidate", import.meta.url), "utf8"));
const RSAFE = PROD ? readFileSync(process.env.GROUP_P0_PROD_RSAFE_FILE || "", "utf8") : readFileSync(new URL("./rsafe.firestore.rules", import.meta.url), "utf8");
const sha = (s) => createHash("sha256").update(s).digest("hex").toUpperCase();
assert.equal(sha(PREVIOUS), PROD ? "A9D69B7BB6F9A9233087819C83092CF6D1EAFE9FF1A06E7EAE90FCB01D19EBCF" : "F6B9DE012C7F7D3D0FCE6EFC19D760B3B2E0BCA9C9979811786EDE93C9B17D4A", PROD ? "built on the live Production ruleset a9d69b7b" : "built on the deployed ruleset 02ca5a30");
if (PROD) assert.equal(sha(RSAFE), "571B9F297116C032A67A2BD0477BB92C3D204492367402D74C43D5C45CB6A9F0", "PROD target = R-SAFE-PROD 571b9f29");
assert.equal(RSAFE, buildRsafeRules(PREVIOUS), "the artifact is exactly the previous ruleset + the pinned R-SAFE edits");

const para = () => ({ type: "paragraph", runs: [{ text: "x" }] });
const rich = (n, version = 1) => ({ version, blocks: Array.from({ length: n }, para) });
let rs, prev;
async function makeEnv(projectId, rules) {
  const env = await initializeTestEnvironment({ projectId, firestore: { host: "127.0.0.1", port: PORT, rules } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [uid, role, status] of [["owner", "teacher", "active"], ["other", "teacher", "active"], ["pending", "teacher", "pending"], ["admin", "admin", "active"]]) await setDoc(doc(db, "users", uid), { role, status });
    const base = { ownerId: "owner", title: "T", groupCount: 2, status: "draft", instructions: "x", startedAt: null, durationSec: 900 };
    await setDoc(doc(db, "groupActivities", "big"), { ...base, instructionsRich: rich(160) });
    await setDoc(doc(db, "groupActivities", "big2"), { ...base, instructionsRich: rich(150, 2) });
    await setDoc(doc(db, "groupActivities", "small"), { ...base, instructionsRich: rich(5) });
    await setDoc(doc(db, "groupActivities", "big", "topics", "1"), { group: 1, topic: "x", topicRich: rich(160) });
    await setDoc(doc(db, "groupActivities", "small", "topics", "1"), { group: 1, topic: "x", topicRich: rich(5) });
    await setDoc(doc(db, "groupActivities", "open1"), { ...base, status: "open", instructionsRich: rich(160) });
    for (const id of ["mRename", "mOpen", "mTimer", "mDelete"]) await setDoc(doc(db, "groupActivities", id), { ...base, instructionsRich: rich(160) });
    await setDoc(doc(db, "groupActivities", "mClose"), { ...base, status: "open", startedAt: new Date(), instructionsRich: rich(160) });
    await setDoc(doc(db, "groupActivities", "mRestore"), { ...base, status: "deleted", statusBeforeDelete: "closed", deletedAt: new Date(), deletedBy: "owner", instructionsRich: rich(160) });
    await setDoc(doc(db, "groupActivities", "open1", "topics", "1"), { group: 1, topic: "x", topicRich: rich(160) });
    await setDoc(doc(db, "groupActivities", "open1", "topics", "2"), { group: 2, topic: "y" });
    await setDoc(doc(db, "groupActivities", "open1", "members", "student"), { group: 1, joinedAt: new Date(), joinCode: "SYNTH1" });
  });
  return env;
}
const teacher = (env, uid = "owner") => env.authenticatedContext(uid, { firebase: { sign_in_provider: "password" } }).firestore();
const student = (env, uid = "student") => env.authenticatedContext(uid, { firebase: { sign_in_provider: "anonymous" } }).firestore();
test.before(async () => { rs = await makeEnv("demo-group-p0-rsafe", RSAFE); prev = await makeEnv("demo-group-p0-rsafe-prev", PREVIOUS); });
test.after(async () => { if (rs) await rs.cleanup(); if (prev) await prev.cleanup(); });

test("MANAGE stored long content (160 blocks), one fresh activity per operation, exact app shapes: rename, open, close, timer, soft delete, restore - all allowed under R-SAFE; rename / open / close refused under the previous ruleset", async () => {
  const { deleteField } = await import("firebase/firestore");
  const ops = {
    mRename: { title: "Đổi tên", updatedAt: serverTimestamp() },
    mOpen: { status: "open", startedAt: serverTimestamp(), updatedAt: serverTimestamp() },
    mClose: { status: "closed", updatedAt: serverTimestamp() },
    mTimer: { durationSec: 600, startedAt: null, pausedRemainingSec: null, updatedAt: serverTimestamp() },
    mDelete: { status: "deleted", statusBeforeDelete: "draft", deletedAt: serverTimestamp(), deletedBy: "owner", updatedAt: serverTimestamp() },
    mRestore: { status: "closed", statusBeforeDelete: deleteField(), deletedAt: deleteField(), deletedBy: deleteField(), updatedAt: serverTimestamp() }
  };
  const prevExpect = { mRename: false, mOpen: false, mClose: false, mTimer: true, mDelete: true, mRestore: true };
  for (const [id, data] of Object.entries(ops)) {
    try { await assertSucceeds(updateDoc(doc(teacher(rs), "groupActivities", id), data)); } catch (e) { throw new Error("R-SAFE " + id + ": " + e.message); }
    const p = updateDoc(doc(teacher(prev), "groupActivities", id), data);
    try { if (prevExpect[id]) await assertSucceeds(p); else await assertFails(p); } catch (e) { throw new Error("PREVIOUS " + id + ": " + e.message); }
  }
});

test("EDIT stored long content without growing: same 160, shorten to 100, V2 150 -> 150 / 120; topics alike", async () => {
  const db = teacher(rs);
  await assertSucceeds(updateDoc(doc(db, "groupActivities", "big"), { instructionsRich: rich(160), instructions: "edited" }));
  await assertSucceeds(updateDoc(doc(db, "groupActivities", "big"), { instructionsRich: rich(100), instructions: "shorter" }));
  await assertSucceeds(updateDoc(doc(db, "groupActivities", "big2"), { instructionsRich: rich(150, 2), instructions: "e" }));
  await assertSucceeds(updateDoc(doc(db, "groupActivities", "big2"), { instructionsRich: rich(120, 2), instructions: "e" }));
  await assertSucceeds(updateDoc(doc(db, "groupActivities", "big", "topics", "1"), { topicRich: rich(160), topic: "e" }));
  await assertSucceeds(updateDoc(doc(db, "groupActivities", "big", "topics", "1"), { topicRich: rich(90), topic: "e" }));
});

test("NO GROWTH above the previous caps: stored 100 -> 101 refused; stored 120 (V2) -> 121 refused; topic 90 -> 91 refused; 161 refused everywhere", async () => {
  const db = teacher(rs);
  await assertFails(updateDoc(doc(db, "groupActivities", "big"), { instructionsRich: rich(101), instructions: "grow" }));
  await assertFails(updateDoc(doc(db, "groupActivities", "big2"), { instructionsRich: rich(121, 2), instructions: "grow" }));
  await assertFails(updateDoc(doc(db, "groupActivities", "big", "topics", "1"), { topicRich: rich(91), topic: "grow" }));
  await assertFails(updateDoc(doc(db, "groupActivities", "small"), { instructionsRich: rich(161), instructions: "x" }));
});

test("PREVIOUS CAPS for new or small content: small V1 5 -> 20 ok / 21 refused; V2 -> 40 ok / 41 refused; create with 21 refused / 20 ok; topic create 21 refused", async () => {
  const db = teacher(rs);
  await assertSucceeds(updateDoc(doc(db, "groupActivities", "small"), { instructionsRich: rich(20), instructions: "x" }));
  await assertFails(updateDoc(doc(db, "groupActivities", "small"), { instructionsRich: rich(21), instructions: "x" }));
  await assertSucceeds(updateDoc(doc(db, "groupActivities", "small"), { instructionsRich: rich(40, 2), instructions: "x" }));
  await assertFails(updateDoc(doc(db, "groupActivities", "small"), { instructionsRich: rich(41, 2), instructions: "x" }));
  const data = (code, r) => ({ ownerId: "owner", classId: null, className: "", title: "t", instructions: "x", instructionsRich: r, groupCount: 2, durationSec: 900, allowText: true, allowPhoto: true, allowFile: true, collectStudentNames: false, joinCode: code, status: "draft", startedAt: null });
  await assertFails(setDoc(doc(db, "groupActivities", "n21"), data("N21", rich(21))));
  await assertSucceeds(setDoc(doc(db, "groupActivities", "n20"), data("N20", rich(20))));
  await assertFails(setDoc(doc(db, "groupActivities", "small", "topics", "2"), { group: 2, topic: "x", topicRich: rich(21) }));
  await assertSucceeds(setDoc(doc(db, "groupActivities", "small", "topics", "2"), { group: 2, topic: "x", topicRich: rich(20) }));
});

test("SHAPE kept: version 3, string version, unknown key, empty or non-list blocks refused on a stored long activity", async () => {
  const db = teacher(rs);
  for (const bad of [{ version: 3, blocks: [para()] }, { version: "1", blocks: [para()] }, { version: 1, blocks: [para()], html: "<b>" }, { version: 1, blocks: [] }, { version: 1, blocks: "x" }]) {
    await assertFails(updateDoc(doc(db, "groupActivities", "big"), { instructionsRich: bad, instructions: "x" }));
    await assertFails(updateDoc(doc(db, "groupActivities", "big", "topics", "1"), { topicRich: bad, topic: "x" }));
  }
});

test("AUTHORIZATION not widened: other / pending teacher, anonymous member and signed-out cannot rename, open or edit long content; admin can", async () => {
  for (const db of [teacher(rs, "other"), teacher(rs, "pending"), student(rs), rs.unauthenticatedContext().firestore()]) {
    await assertFails(updateDoc(doc(db, "groupActivities", "big"), { title: "x", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, "groupActivities", "big"), { instructionsRich: rich(100), instructions: "x" }));
    await assertFails(updateDoc(doc(db, "groupActivities", "big", "topics", "1"), { topicRich: rich(10), topic: "x" }));
  }
  await assertSucceeds(updateDoc(doc(teacher(rs, "admin"), "groupActivities", "big"), { title: "Admin đổi tên", updatedAt: serverTimestamp() }));
});

test("READ scope unchanged: a member reads only its own group's long topic while open", async () => {
  await assertSucceeds(getDoc(doc(student(rs), "groupActivities", "open1", "topics", "1")));
  await assertFails(getDoc(doc(student(rs), "groupActivities", "open1", "topics", "2")));
  await assertFails(getDoc(doc(student(rs, "stranger"), "groupActivities", "open1", "topics", "1")));
  await assertSucceeds(getDoc(doc(student(rs), "groupActivities", "open1")));
});
