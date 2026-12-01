import assert from "node:assert/strict";
import test from "node:test";
import { createScore } from "../js/score.js";
import { bossPatterns, normalPatterns } from "../js/patterns.mjs";

function setup() {
  const notes = [], timers = new Set(), page = new EventTarget();
  let opened = 0;
  function parameter() {
    return {
      changes: [],
      setValueAtTime(value, when) { this.changes.push([value, when]); },
      exponentialRampToValueAtTime(value, when) { this.changes.push([value, when]); },
    };
  }
  const node = () => ({ connect() {}, disconnect() { this.detached = true; } });
  const ctx = Object.assign(new EventTarget(), {
    currentTime: 0, sampleRate: 8000, state: "running", destination: node(),
    createGain: () => ({ ...node(), gain: parameter() }),
    createBiquadFilter: () => ({ ...node(), Q: parameter(), frequency: parameter() }),
    createPeriodicWave: (_, imag) => Array.from(imag),
    createBuffer: (_, size) => ({ getChannelData: () => new Float32Array(size) }),
    createOscillator: () => ({
      ...source(), frequency: parameter(), setPeriodicWave(wave) { this.wave = wave; },
    }),
    createBufferSource: () => source(),
    close: async () => { ctx.state = "closed"; },
  });
  function source() {
    return {
      ...node(),
      start(time) { this.startTime = time; notes.push(this); },
      stop(time = ctx.currentTime) { this.endTime = time; },
    };
  }
  const score = createScore({
    makeContext: () => { opened++; return ctx; },
    page,
    setTimer(fn) { timers.add(fn); return fn; },
    clearTimer(fn) { timers.delete(fn); },
  });
  function play(seconds) {
    const horizon = ctx.currentTime + seconds;
    while (ctx.currentTime + .05 <= horizon + .00001) {
      ctx.currentTime += .05;
      for (const s of notes) if (s.onended && s.endTime <= ctx.currentTime) s.onended();
      for (const timer of timers) timer();
    }
  }
  return { score, page, timers, notes, play, opened: () => opened };
}
const signature = (notes, from = 0) => notes.slice(from).map(n => [
  n.wave, n.frequency?.changes.map(([hz]) => hz), +(n.startTime - notes[from].startTime).toFixed(3),
]);

test("all five pieces play different phrases, with variation across bars", () => {
  const openings = new Set();
  for (const [name, bpm, meter] of [
    ["selection",77,6], ["battle",115,8], ["boss",91,6], ["final",132,8], ["results",82,8],
  ]) {
    const { notes, score, play } = setup();
    score.scene(name);
    score.unlock();
    const barLength = 30 / bpm * meter;
    play(barLength * 5);
    // Follow the lead timbre; accompaniment remains present during melody rests.
    const lead = notes.find(n => n.frequency?.changes[0][0] > 250 && n.wave?.[1] === 1
      && [0.16, 0.32, 0.56, 0.25].some(v => Math.abs(n.wave[2] - v) < 1e-5));
    assert.ok(lead, name);
    const melody = notes.filter(n => n.wave === lead.wave);
    const bars = Array.from({ length: 5 }, (_, i) => melody
      .filter(n => n.startTime >= i * barLength && n.startTime < (i + 1) * barLength)
      .map(n => Math.round(n.frequency.changes[0][0])).join(","));
    assert.equal(new Set(bars).size, bars.length, name);
    openings.add(JSON.stringify(bars));
    score.dispose();
  }
  assert.equal(openings.size, 5);
});

test("gesture, scene transitions, pause, visibility and mute control scheduled voices", () => {
  const { score, notes, timers, opened, page, play } = setup();
  score.scene("selection");
  score.cue("tap");
  assert.equal(opened(), 0);
  score.unlock();
  assert.equal(opened(), 1);
  const opening = notes.slice();
  assert.ok(opening.length);
  score.scene("selection");
  assert.equal(notes.length, opening.length);
  score.scene("boss");
  assert.ok(opening.every(n => n.detached));
  score.event({ kind: "cast", length: 60 });
  score.muted(true);
  assert.ok(notes.every(n => n.detached));
  const mutedCount = notes.length;
  score.event({ kind: "hurt" });
  score.cue("wave");
  play(1);
  assert.equal(notes.length, mutedCount);
  assert.equal(timers.size, 0);
  score.muted(false);
  score.paused(true);
  page.hidden = true;
  page.dispatchEvent(new Event("visibilitychange"));
  score.paused(false);
  assert.equal(timers.size, 0);
  page.hidden = false;
  page.dispatchEvent(new Event("visibilitychange"));
  assert.equal(timers.size, 1);
  score.scene(null);
  assert.equal(timers.size, 0);
  assert.ok(notes.every(n => n.detached));
  score.scene("battle");
  assert.equal(timers.size, 1);
  score.dispose();
});

test("each of the 19 enemy attacks has a distinct warning and impact", () => {
  for (const kind of ["warn", "strike"]) {
    const all = new Set();
    for (const [type, patterns] of Object.entries({ ...normalPatterns, ...bossPatterns })) {
      for (const pattern of [patterns].flat()) {
        const { score, notes } = setup();
        score.unlock();
        const ev = { kind, pattern, type, hit: 900, duration: 600, id: 9 };
        score.event(ev);
        const count = notes.length;
        assert.ok(count >= 2, pattern);
        all.add(JSON.stringify(signature(notes)));
        score.event(ev);
        // Two simultaneous parts of a formation share one sound.
        assert.equal(notes.length, count, pattern);
        score.event({ ...ev, hit: 1100, duration: 800 });
        if (kind === "warn") assert.equal(notes.length, count, pattern);
        else assert.ok(notes.length > count, pattern);
        score.dispose();
      }
    }
    assert.equal(all.size, 19);
  }
});

test("cast-length boundaries and contact damage select their intended sounds", () => {
  function sound(ev) {
    const { score, notes } = setup();
    score.unlock();
    score.event(ev);
    const sound = JSON.stringify(signature(notes));
    score.dispose();
    return sound;
  }
  const casts = [4, 12, 13, 24, 25, 40, 41, 60].map(length => sound({ kind: "cast", length }));
  for (let i = 0; i < casts.length; i += 2) assert.equal(casts[i], casts[i + 1]);
  assert.equal(new Set(casts).size, 4);
  assert.notEqual(sound({ kind: "hurt", source: "contact" }), sound({ kind: "hurt", source: "attack" }));
});
