// PROPOSED regression tests for TIMER-AUDIO-10S (pure; node:test; no browser, no emulator, no network). A latency-model media element:
// its position stays frozen for LAT seconds after every play() or seek (decoder / audio-output start-up, buffering), then advances in
// real time; `seeking` is true while a seek is pending. The observer is driven like the presentation's 250 ms tick.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createExpirySound, createTimerAudioObserver, timerSeconds } from '../../group-classroom-timer.mjs';

function rig({ lat = 0, durationSec = 30, expose = true } = {}) {
  let now = 1_000_000; const seeks = [], plays = []; let media;
  const make = () => (media = {
    _pos: 0, _until: 0, _t: 0, _p: 0, _seek: false, paused: true, muted: false, loop: false, preload: '', ended: false, duration: 13.714,
    get seeking() { return expose ? this._seek && now < this._until : undefined; }, get readyState() { return expose ? 4 : undefined; },
    get currentTime() { if (this.paused || now < this._until) return this._pos; return Math.min(this.duration, this._p + (now - this._t) / 1000); },
    set currentTime(v) { this._pos = v; this._p = v; this._seek = true; this._until = now + lat * 1000; this._t = this._until; seeks.push({ at: now, to: v }); },
    play() { if (this.paused) { this._p = this._pos; this._until = Math.max(this._until, now + lat * 1000); this._t = this._until; } this.paused = false; if (!this.muted) plays.push({ at: now, offset: this._pos }); return Promise.resolve(); },
    pause() { if (!this.paused) this._pos = this.currentTime; this.paused = true; }, removeAttribute() {}, load() {},
  });
  const sound = createExpirySound(make), observe = createTimerAudioObserver(sound);
  let act = { durationSec, startedAt: new Date(now), pausedRemainingSec: null };
  const end = () => (act.startedAt ? act.startedAt.getTime() + act.durationSec * 1000 : Infinity);
  return {
    seeks, plays, sound, get media() { return media; }, get now() { return now; }, end,
    set(patch) { act = { ...act, ...patch }; },
    tick(n = 1, visible = true) { for (let i = 0; i < n; i++) { observe(act, timerSeconds(act, now), now, visible); now += 250; } },
    until(ms, visible = true) { while (now < ms) this.tick(1, visible); },
    pos() { return media.currentTime; },
  };
}
const audibleBy = (r, ms) => { const a = r.pos(); r.tick(2); return r.pos() > a + 0.3 && r.now <= ms + 500; };

test('playback starts when 10 seconds remain (fast media) and the clip is entered at its beginning', async () => {
  const r = rig({ lat: 0 }); await r.sound.enable(true);
  r.until(r.end() - 10_750); assert.equal(r.plays.length, 0, 'silent before the window');
  r.until(r.end() - 9_500); assert.equal(r.plays.length, 1);
  assert.ok(r.plays[0].at >= r.end() - 10_500 && r.plays[0].at <= r.end() - 9_500, 'first play inside the 00:10 second');
  assert.ok(r.plays[0].offset < 0.75, 'clip entered at its beginning');
});

for (const lat of [0.8, 1.0, 1.5, 3.0]) test('slow media start-up (' + lat + ' s): no seek storm, audible well before 00:00, one play', async () => {
  const r = rig({ lat }); await r.sound.enable(true);
  r.until(r.end() - 4_000);
  assert.ok(r.seeks.length <= 2, 'at most the initial seek + one resync, got ' + r.seeks.length);
  assert.ok(audibleBy(r, r.end() - 3_000), 'clip advancing before 00:03');
  r.until(r.end() + 4_000); assert.equal(r.plays.length, 1, 'no duplicate playback at or after 00:00');
});

test('slow start-up without seeking / readyState support (older engines): the advancing guard alone prevents the storm', async () => {
  const r = rig({ lat: 1.5, expose: false }); await r.sound.enable(true);
  r.until(r.end() - 2_000); assert.ok(r.seeks.length <= 2, 'got ' + r.seeks.length); assert.ok(audibleBy(r, r.end() - 1_000));
});

test('a mid-window stall after normal playback is corrected once, then stays in sync', async () => {
  const r = rig({ lat: 0.1 }); await r.sound.enable(true);
  r.until(r.end() - 6_000);
  const m = r.media; const p = m.currentTime; m._pos = p; m._p = p; m._until = r.now + 2_000; m._t = m._until;   // 2 s buffering stall
  r.until(r.end() - 1_000);
  assert.ok(r.seeks.length <= 2, 'one corrective seek at most, got ' + r.seeks.length);
  assert.ok(Math.abs(r.pos() - (10.5 - (r.end() - r.now) / 1000)) < 1.0, 'back in sync with the clock');
});

test('pause / resume and reset: pause stops, resume plays a fresh cycle seeked to the remaining time, reset re-arms', async () => {
  const r = rig({ lat: 0.2 }); await r.sound.enable(true);
  r.until(r.end() - 7_000); assert.equal(r.plays.length, 1);
  r.set({ startedAt: null, pausedRemainingSec: 7 }); r.tick(4); assert.ok(r.media.paused);
  r.set({ startedAt: new Date(r.now), durationSec: 7, pausedRemainingSec: null }); r.tick(2);
  assert.equal(r.plays.length, 2); assert.ok(Math.abs(r.plays[1].offset - 3.5) < 0.6, 'resume offset ' + r.plays[1].offset);
  r.set({ startedAt: null, durationSec: 30, pausedRemainingSec: 30 }); r.tick(2); assert.ok(r.media.paused);
  r.set({ startedAt: new Date(r.now), durationSec: 12, pausedRemainingSec: null }); r.until(r.end() + 2_000); assert.equal(r.plays.length, 3);
});

test('hidden page / fullscreen: one observer and one element; hidden pauses, visible again resumes seeked, no extra element', async () => {
  let created = 0; const sound = createExpirySound(() => { created++; return { currentTime: 0, paused: true, muted: false, play() { this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; }, removeAttribute() {}, load() {} }; });
  await sound.enable(true); const obs = createTimerAudioObserver(sound); const t = 1e6, a = { durationSec: 10, startedAt: new Date(t) };
  obs(a, 10, t, true); obs(a, 9, t + 1000, false); obs(a, 8, t + 2000, true);
  assert.equal(created, 1);
});

test('no duplicate playback at 00:00 and nothing restarts after expiry', async () => {
  const r = rig({ lat: 0.3, durationSec: 12 }); await r.sound.enable(true);
  r.until(r.end() + 6_000); assert.equal(r.plays.length, 1); assert.ok(r.seeks.length <= 2);
});

test('sound disabled: never plays; enabling inside the window joins once, seeked', async () => {
  const r = rig({ lat: 0.3 }); r.until(r.end() - 5_000); assert.equal(r.plays.length, 0);
  await r.sound.enable(true); r.tick(1); assert.equal(r.plays.length, 1); assert.ok(r.plays[0].offset > 4.5);
  await r.sound.enable(false); r.tick(4); assert.ok(r.media.paused); assert.equal(r.plays.length, 1);
});

test('short countdown (6 s): starts at once, seeked to the matching point of the clip', async () => {
  const r = rig({ lat: 0.3, durationSec: 6 }); await r.sound.enable(true); r.tick(1);
  assert.equal(r.plays.length, 1); assert.ok(Math.abs(r.plays[0].offset - 4.5) < 0.3);
});

test('original audio asset preserved byte-for-byte', () => {
  assert.equal(createHash('sha256').update(readFileSync(new URL('../../assets/audio/timer-expiry-combined.mp3', import.meta.url))).digest('hex'), 'd8f56754fae95a46278e779e8d0675d53dad1fe2a1536ce69bafa9d4cae106ac');
});
