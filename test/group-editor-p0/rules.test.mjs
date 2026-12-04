// GROUP P0 — Firestore Rules + document/batch size on a LOCAL emulator (demo project, never production).
// Runs against the P0 Rules candidate AND the previous rules (P0 edits reversed = the deployed ruleset 02ca5a30) so the
// web-new / Rules-old window is proven too. Port: GROUP_P0_EMULATOR_PORT (default 8398) — never 8080.
// Run: firebase emulators:exec --only firestore --config <config with firestore 8398> "node --test test/group-editor-p0/rules.test.mjs"
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, setDoc, updateDoc, getDoc, writeBatch, runTransaction } from "firebase/firestore";
import { reverseP0RulesEdits } from "./p0-edits.mjs";

const PORT = Number(process.env.GROUP_P0_EMULATOR_PORT || 8398);
assert.notEqual(PORT, 8080, "never the shared default emulator port");
// P0-ON-50DC011 (Owner post-review R1): GROUP_P0_RULES_TARGET=PROD runs the SAME tests on the Production P0 Rules rebuilt on the
// live baseline a9d69b7b (R-P0-PROD 1fc4dcfb, file given by GROUP_P0_PROD_RULES_FILE); both files are hash-pinned (fail-closed).
const PROD = process.env.GROUP_P0_RULES_TARGET === "PROD";
const P0_RULES = PROD ? readFileSync(process.env.GROUP_P0_PROD_RULES_FILE || "", "utf8") : readFileSync(new URL("../../firestore.rules.production-candidate", import.meta.url), "utf8");
if (PROD) assert.equal(createHash("sha256").update(P0_RULES).digest("hex").toUpperCase(), "1FC4DCFB7B4E2010698E4B8445978875A04C1E78E96C0C125A4C4ED041597AAD", "PROD target = R-P0-PROD 1fc4dcfb");
const PREVIOUS_RULES = reverseP0RulesEdits(P0_RULES);
assert.equal(createHash("sha256").update(PREVIOUS_RULES).digest("hex").toUpperCase(), PROD ? "A9D69B7BB6F9A9233087819C83092CF6D1EAFE9FF1A06E7EAE90FCB01D19EBCF" : "F6B9DE012C7F7D3D0FCE6EFC19D760B3B2E0BCA9C9979811786EDE93C9B17D4A", PROD ? "previous = the live Production ruleset a9d69b7b (F6B9 + Mini Game)" : "previous = the deployed ruleset 02ca5a30");

const para = (text = "x", extra = {}) => ({ type: "paragraph", runs: text ? [{ text, ...extra }] : [], });
const rich = (n, version = 1) => ({ version, blocks: Array.from({ length: n }, () => para()) });
const VI = "Thảo luận về giải pháp nâng cao chất lượng học tập, phát triển kinh tế – xã hội địa phương. ";
const take = (src, n) => { const cps = Array.from(src); const out = []; while (out.length < n) out.push(...cps); return out.slice(0, n).join(""); };
const FMT = [{ bold: true }, { italic: true }, { underline: true }, { color: "red" }, { size: 18 }, { font: "times" }, { strike: true }, { bold: true, italic: true, color: "blue", size: 20, font: "arial", underline: true, strike: true }];
function sized(blocks, chars, runsPer, alphabet, formatted) {
  return { version: 1, blocks: Array.from({ length: blocks }, () => {
    const cps = Array.from(take(alphabet, chars)), per = Math.ceil(cps.length / runsPer), runs = [];
    for (let r = 0; r < runsPer; r++) { const t = cps.slice(r * per, (r + 1) * per).join(""); if (t) runs.push({ text: t, ...(formatted ? FMT[r % FMT.length] : {}) }); }
    return { type: "paragraph", runs };
  }) };
}
const plainOf = (r) => r.blocks.map((b) => b.runs.map((x) => x.text).join("")).join("\n");
const S = {
  S1: sized(160, 500, 1, VI, false), S2: sized(160, 500, 20, VI, true), S3: sized(4, 20000, 20, VI, true),
  S4: sized(160, 500, 20, "ệ", true), S5: sized(160, 500, 20, "😀", true)
};

async function makeEnv(projectId, rules) {
  const env = await initializeTestEnvironment({ projectId, firestore: { host: "127.0.0.1", port: PORT, rules } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [uid, role, status] of [["owner", "teacher", "active"], ["other", "teacher", "active"], ["pending", "teacher", "pending"], ["admin", "admin", "active"]]) await setDoc(doc(db, "users", uid), { role, status });
    await setDoc(doc(db, "groupActivities", "a1"), { ownerId: "owner", title: "Synthetic", groupCount: 12, status: "draft", instructions: "" });
    for (let g = 1; g <= 12; g++) await setDoc(doc(db, "groupActivities", "a1", "topics", String(g)), { group: g, topic: "" });
    await setDoc(doc(db, "groupActivities", "open1"), { ownerId: "owner", title: "Open", groupCount: 2, status: "open", instructions: "" });
    await setDoc(doc(db, "groupActivities", "open1", "topics", "1"), { group: 1, topic: "t1", topicRich: rich(160) });
    await setDoc(doc(db, "groupActivities", "open1", "topics", "2"), { group: 2, topic: "t2" });
    await setDoc(doc(db, "groupActivities", "open1", "members", "student"), { group: 1, joinedAt: new Date(), joinCode: "SYNTH1" });
  });
  return env;
}
const teacher = (env, uid = "owner") => env.authenticatedContext(uid, { firebase: { sign_in_provider: "password" } }).firestore();
const student = (env, uid = "student") => env.authenticatedContext(uid, { firebase: { sign_in_provider: "anonymous" } }).firestore();
const createData = (code, r) => ({ ownerId: "owner", classId: null, className: "", title: "t", instructions: "x", instructionsRich: r, groupCount: 2, durationSec: 900, allowText: true, allowPhoto: true, allowFile: true, collectStudentNames: false, joinCode: code, status: "draft", startedAt: null });

let p0, prev;
test.before(async () => { p0 = await makeEnv("demo-group-p0", P0_RULES); });
test.after(async () => { if (p0) await p0.cleanup(); if (prev) await prev.cleanup(); });

const BOUNDS = [[1, 1], [1, 20], [1, 21], [1, 80], [1, 81], [1, 160], [1, 161], [2, 1], [2, 40], [2, 41], [2, 80], [2, 81], [2, 160], [2, 161]];
test("P0 RULES: instructionsRich / topicRich update and create accept <= 160 blocks and refuse 161 (V1 and V2)", async () => {
  const db = teacher(p0);
  for (const [v, n] of BOUNDS) {
    const r = rich(n, v), expectOk = n <= 160, check = expectOk ? assertSucceeds : assertFails;
    await check(updateDoc(doc(db, "groupActivities", "a1"), { instructionsRich: r, instructions: "x" }));
    await check(updateDoc(doc(db, "groupActivities", "a1", "topics", "1"), { topicRich: r, topic: "x" }));
    await check(setDoc(doc(db, "groupActivities", "a1", "topics", "9" + v + "_" + n), { group: 1, topic: "x", topicRich: r }));
    await check(setDoc(doc(db, "groupActivities", "new_" + v + "_" + n), createData("C" + v + n, r)));
  }
});
test("PREVIOUS RULES (web-new / Rules-old window): V1 20 ok / 21 refused, V2 40 ok / 41 refused — as permission-denied", async () => {
  prev = await makeEnv("demo-group-p0-prev", PREVIOUS_RULES);
  const db = teacher(prev);
  for (const [v, n, ok] of [[1, 20, true], [1, 21, false], [2, 40, true], [2, 41, false], [1, 160, false], [2, 160, false]]) {
    const write = updateDoc(doc(db, "groupActivities", "a1", "topics", "2"), { topicRich: rich(n, v), topic: "x" });
    if (ok) await assertSucceeds(write); else { const e = await assertFails(write); assert.equal(e.code, "permission-denied"); }
  }
});
test("ROLLBACK RISK (documented, not a P0 defect): under the PREVIOUS rules an activity that already stores > 20 blocks can no longer be renamed / opened / closed (the legacy-edit branch re-checks the whole resulting instructionsRich); the same edit passes under P0", async () => {
  await prev.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "groupActivities", "big"), { ownerId: "owner", title: "Big", groupCount: 2, status: "draft", instructions: "x", instructionsRich: rich(160), startedAt: null });
  });
  const db = teacher(prev);
  await assertFails(updateDoc(doc(db, "groupActivities", "big"), { title: "Renamed" }));
  await assertFails(updateDoc(doc(db, "groupActivities", "big"), { status: "open" }));
  await p0.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "groupActivities", "big"), { ownerId: "owner", title: "Big", groupCount: 2, status: "draft", instructions: "x", instructionsRich: rich(160), startedAt: null });
  });
  await assertSucceeds(updateDoc(doc(teacher(p0), "groupActivities", "big"), { title: "Renamed" }));
  await assertSucceeds(updateDoc(doc(teacher(p0), "groupActivities", "big"), { status: "open" }));
});
test("AUTHORIZATION unchanged at 160 blocks: other / pending teacher, anonymous member, signed-out refused; admin allowed", async () => {
  const r = rich(160);
  for (const db of [teacher(p0, "other"), teacher(p0, "pending"), student(p0), p0.unauthenticatedContext().firestore()]) {
    await assertFails(updateDoc(doc(db, "groupActivities", "a1"), { instructionsRich: r, instructions: "x" }));
    await assertFails(updateDoc(doc(db, "groupActivities", "a1", "topics", "1"), { topicRich: r, topic: "x" }));
  }
  await assertSucceeds(updateDoc(doc(teacher(p0, "admin"), "groupActivities", "a1", "topics", "1"), { topicRich: r, topic: "x" }));
  await assertFails(setDoc(doc(teacher(p0, "other"), "groupActivities", "steal"), { ...createData("STEAL1", r), ownerId: "owner" }));
});
test("SHAPE still enforced: version 3 / string version / unknown key / empty or non-list blocks refused", async () => {
  const db = teacher(p0);
  for (const bad of [{ version: 3, blocks: [para()] }, { version: "1", blocks: [para()] }, { version: 1, blocks: [para()], html: "<b>" }, { version: 1, blocks: [] }, { version: 1, blocks: "x" }]) {
    await assertFails(updateDoc(doc(db, "groupActivities", "a1"), { instructionsRich: bad, instructions: "x" }));
    await assertFails(updateDoc(doc(db, "groupActivities", "a1", "topics", "1"), { topicRich: bad, topic: "x" }));
  }
});
test("READ scope unchanged: a member reads only its own group's 160-block topic while the activity is open", async () => {
  await assertSucceeds(getDoc(doc(student(p0), "groupActivities", "open1", "topics", "1")));
  await assertFails(getDoc(doc(student(p0), "groupActivities", "open1", "topics", "2")));
  await assertFails(getDoc(doc(student(p0, "stranger"), "groupActivities", "open1", "topics", "1")));
});
test("SIZE: realistic and worst-case P0 documents (S1-S5) save on the activity and on a topic and read back identical", async () => {
  const db = teacher(p0);
  for (const [name, r] of Object.entries(S)) {
    await assertSucceeds(updateDoc(doc(db, "groupActivities", "a1"), { instructionsRich: r, instructions: plainOf(r) }));
    await assertSucceeds(updateDoc(doc(db, "groupActivities", "a1", "topics", "1"), { topicRich: r, topic: plainOf(r) }));
    const back = (await getDoc(doc(db, "groupActivities", "a1", "topics", "1"))).data();
    assert.deepEqual(back.topicRich, r, name); assert.equal(back.topic, plainOf(r), name);
  }
});
test("SIZE: a document above 1 MiB is refused with invalid-argument 'maximum entity size' (the message the classifier matches)", async () => {
  const big = { version: 1, blocks: [{ type: "paragraph", runs: [{ text: "a".repeat(600 * 1024) }] }] };
  // assertFails only accepts permission errors, so the size refusal is caught directly.
  let e = null;
  try { await updateDoc(doc(teacher(p0), "groupActivities", "a1"), { instructionsRich: big, instructions: "b".repeat(500 * 1024) }); } catch (err) { e = err; }
  assert.ok(e, "the oversized write is refused");
  assert.equal(e.code, "invalid-argument"); assert.ok(String(e.message).includes("maximum entity size"), String(e.message));
});
test("SIZE: one create-like batch (activity + 12 topics) at S2 (~3.7 MB) and S4 (~7.0 MB) commits", async () => {
  const db = teacher(p0);
  for (const r of [S.S2, S.S4]) {
    const wb = writeBatch(db);
    wb.update(doc(db, "groupActivities", "a1"), { instructionsRich: r, instructions: plainOf(r) });
    for (let g = 1; g <= 12; g++) wb.update(doc(db, "groupActivities", "a1", "topics", String(g)), { topicRich: r, topic: plainOf(r) });
    await assertSucceeds(wb.commit());
  }
});
test("SIZE: one edit-like transaction updating Nhiệm vụ chung + 12 groups at S2 commits", async () => {
  const db = teacher(p0), r = S.S2;
  await assertSucceeds(runTransaction(db, async (tx) => {
    const refs = [doc(db, "groupActivities", "a1"), ...Array.from({ length: 12 }, (_, i) => doc(db, "groupActivities", "a1", "topics", String(i + 1)))];
    for (const ref of refs) await tx.get(ref);
    tx.update(refs[0], { instructionsRich: r, instructions: plainOf(r) });
    for (const ref of refs.slice(1)) tx.update(ref, { topicRich: r, topic: plainOf(r) });
  }));
});
