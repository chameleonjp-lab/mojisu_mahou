// Each bar has a low-to-high chord and a sung line, one place per eighth note.
// A dot leaves a rest. A dash holds the preceding note for another eighth.
const scores = {
  selection: {
    bpm: 77, meter: 6, lead: "flute", bass: "bow", pluck: "harp",
    bassBeats: [0], picking: ["0.21.3", "0.213."], drums: [],
    bars: [
      ["D3 A3 D4 F4", ". A4 D5 - E5 F5"],
      ["C3 G3 C4 E4", "E5 - D5 G4 - ."],
      ["G2 D3 B3 E4", ". B4 D5 - A4 G4"],
      ["A2 E3 A3 C#4", "E4 - - . A4 C#5"],
      ["Bb2 F3 A3 D4", "D5 - F5 A5 - G5"],
      ["F3 A3 C4 F4", "F5 - E5 C5 - A4"],
      ["G2 D3 G3 Bb3", "Bb4 D5 - A4 G4 -"],
      ["A2 E3 G3 C#4", "E4 - C#5 D5 - ."],
    ],
  },
  battle: {
    bpm: 115, meter: 8, lead: "reed", bass: "cello", pluck: "lute",
    bassBeats: [0, 3, 6], picking: [".1.203.1", ".2.1.031"],
    drums: ["K..tS.h.", "K.h.S.tk", "K..kS.h.", "K.t.S.th"],
    bars: [
      ["D3 A3 D4 F4", "A4 D5 - . F5 E5 D5 A4"],
      ["C3 G3 C4 E4", "G4 - C5 D5 E5 - . G4"],
      ["Bb2 F3 Bb3 D4", "A4 Bb4 D5 - F5 - D5 Bb4"],
      ["A2 E3 G3 C#4", "C#5 - . B4 A4 - E4 G4"],
      ["D3 A3 D4 F4", "A4 D5 - F5 A5 - G5 F5"],
      ["G2 D3 G3 Bb3", "G5 - D5 Bb4 D5 - C5 Bb4"],
      ["Bb2 F3 Bb3 E4", "A4 - Bb4 D5 E5 F5 - E5"],
      ["A2 E3 G3 C#4", "C#5 - A4 - . E4 G4 A4"],
      ["F3 A3 C4 F4", "C5 F5 - . A5 G5 F5 C5"],
      ["C3 G3 C4 E4", "E5 - G5 E5 D5 - C5 ."],
      ["G2 D3 G3 Bb3", "Bb4 D5 G5 - F5 D5 - Bb4"],
      ["D3 A3 D4 F4", "A4 - F5 - E5 D5 A4 ."],
      ["Bb2 F3 A3 D4", "D5 - . A4 F5 - E5 D5"],
      ["G2 D3 Bb3 E4", "G4 Bb4 D5 E5 - D5 Bb4 G4"],
      ["A2 E3 A3 C#4", "A4 E5 - D5 C#5 - B4 A4"],
      ["D3 A3 D4 F4", "D5 - - A4 F4 - E4 ."],
    ],
  },
  boss: {
    bpm: 91, meter: 6, lead: "horn", bass: "cello", pluck: "bronze",
    bassBeats: [0, 4], picking: ["1..2.3", "1.3.2."],
    drums: ["K..S.t", "K.k..S"],
    bars: [
      ["B2 F#3 B3 D4", "F#4 - B4 D5 - C#5"],
      ["C3 G3 B3 E4", "C5 - G4 E4 - ."],
      ["B2 F#3 A3 D4", "F#4 B4 - A4 F#4 D4"],
      ["F#2 C#3 A#3 E4", "C#4 - - . F#4 A#4"],
      ["G2 D3 B3 D4", "B4 - D5 G5 - F#5"],
      ["D3 A3 D4 F#4", "D5 - A4 F#4 - A4"],
      ["E3 B3 D4 G4", "G4 B4 E5 - D5 B4"],
      ["F#2 C#3 A#3 E4", "A#4 - C#5 F#4 - ."],
      ["B2 F#3 B3 D4", "B4 - F#5 D5 - B4"],
      ["C3 G3 B3 E4", "C5 E5 - G5 E5 C5"],
      ["F#2 C#3 A#3 E4", "C#5 - A#4 E5 C#5 -"],
      ["B2 F#3 B3 D4", "B4 - - F#4 - ."],
    ],
  },
  final: {
    bpm: 132, meter: 8, lead: "choir", bass: "cello", pluck: "lute",
    bassBeats: [0, 3, 6], picking: ["1.23.12.", "1.32.13."],
    drums: ["K..S..Kt", "K.kS.tS.", "K..S..Kt", "K.tS.hSt"],
    bars: [
      ["E3 B3 E4 G4", "B4 - C5 E5 - F5 E5 B4"],
      ["F3 A3 C4 E4", "A4 C5 - F5 E5 C5 A4 -"],
      ["E3 B3 D4 G4", "G4 B4 E5 G5 - F5 E5 D5"],
      ["B2 F#3 A3 D#4", "D#5 - - F#5 - D#5 B4 ."],
      ["C3 G3 C4 E4", "E5 G5 - B5 - G5 E5 D5"],
      ["A2 E3 A3 C4", "C5 E5 A5 - G5 E5 C5 B4"],
      ["F3 A3 C4 F4", "A4 - C5 F5 - G5 F5 C5"],
      ["B2 F#3 A3 D#4", "D#5 - B4 . F#4 A4 B4 D#5"],
      ["E3 B3 E4 G4", "E5 - B4 G4 - E4 G4 B4"],
      ["D3 A3 D4 F4", "A4 D5 - F5 - E5 D5 A4"],
      ["G2 D3 B3 D4", "B4 D5 G5 - A5 G5 D5 B4"],
      ["C3 G3 C4 E4", "C5 - E5 G5 - - E5 D5"],
      ["A2 E3 A3 C4", "C5 E5 - A5 G5 E5 C5 -"],
      ["F3 A3 C4 E4", "A4 - C5 F5 E5 C5 - A4"],
      ["B2 F#3 A3 D#4", "B4 F#5 - E5 D#5 F#5 B5 -"],
      ["E3 B3 E4 G4", "E5 - - B4 - G4 E4 ."],
    ],
  },
  results: {
    bpm: 82, meter: 8, lead: "flute", bass: "bow", pluck: "glass",
    bassBeats: [0], picking: [".1.23.2.", ".2.31.2."], drums: [],
    bars: [
      ["F3 A3 C4 E4", "C5 - A4 C5 F5 - - ."],
      ["A2 E3 A3 C4", "E5 - C5 - A4 - . G4"],
      ["Bb2 F3 Bb3 D4", "Bb4 - D5 F5 D5 - Bb4 A4"],
      ["C3 G3 C4 E4", "G4 - - . C5 D5 E5 -"],
      ["D3 A3 D4 F4", "F5 - A5 - G5 F5 E5 D5"],
      ["Bb2 F3 A3 D4", "D5 - F5 D5 Bb4 - - A4"],
      ["C3 G3 Bb3 E4", "G4 C5 - E5 G5 - E5 D5"],
      ["F3 A3 C4 F4", "F5 - - C5 A4 - F4 -"],
    ],
  },
};

const semitone = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function pitch(name) {
  const midi = (Number(name.at(-1)) + 1) * 12 + semitone[name[0]]
    + (name[1] === "#" ? 1 : name[1] === "b" ? -1 : 0);
  return 440 * 2 ** ((midi - 69) / 12);
}
for (const score of Object.values(scores)) {
  score.bars = score.bars.map(([chord, line]) => {
    const tokens = line.split(" ");
    const melody = tokens.map((token, i) => {
      if (token === "-" || token === ".") return null;
      let length = 1;
      while (tokens[i + length] === "-") length++;
      return [pitch(token), length];
    });
    return { chord: chord.split(" ").map(pitch), melody };
  });
}

// Partial amplitudes define the instruments' tone colours. The attack and
// sustain fraction keep a held reed distinct from a rapidly damped harp.
const instruments = {
  flute:  { harmonics: [1, .16, .10, .035], attack: .045, sustain: .72 },
  reed:   { harmonics: [1, .32, .28, .10, .10], attack: .020, sustain: .61 },
  horn:   { harmonics: [1, .56, .34, .17, .09], attack: .050, sustain: .77 },
  choir:  { harmonics: [1, .25, .42, .44, .09, .055], attack: .044, sustain: .76 },
  bow:    { harmonics: [1, .41, .22, .08], attack: .078, sustain: .62 },
  cello:  { harmonics: [1, .55, .28, .21, .08], attack: .020, sustain: .54 },
  harp:   { harmonics: [1, .47, .26, .12, .08], attack: .009, sustain: .14 },
  lute:   { harmonics: [1, .61, .31, .18, .09, .04], attack: .006, sustain: .21 },
  bronze: { harmonics: [1, .12, .51, .08, .22, .09], attack: .008, sustain: .20 },
  glass:  { harmonics: [1, .07, .24, .02, .10], attack: .011, sustain: .19 },
  sine:   { harmonics: [1], attack: .009, sustain: .32 },
};

// The warning plays the opening interval of its call. The attack answers
// with the full phrase over a physical texture (flutter, metal, stone, etc.).
const calls = {
  "ink-peck":      ["harp",   [740, 985],         .047],
  "ember-lane":    ["reed",   [330, 660, 880],    .055],
  "stone-cleave":  ["cello",  [179, 146, 98],     .090],
  "dusk-orb":      ["glass",  [700, 527, 390],    .095],
  "bell-lance":    ["bronze", [566, 849],         .042],
  "bronze-sweep":  ["bronze", [392, 311, 196],    .084],
  "echo-rings":    ["bronze", [262, 524, 392],    .120],
  "cross-chime":   ["glass",  [659, 466, 932],    .054],
  "falling-bells": ["bronze", [784, 587, 392],    .077],
  "night-needle":  ["glass",  [831, 622],         .036],
  "eclipse-halo":  ["choir",  [220, 330, 247],    .105],
  "comet-rain":    ["harp",   [1047, 784, 523],   .050],
  "slow-moon":     ["choir",  [294, 247, 175],    .165],
  "split-fan":     ["reed",   [349, 494, 330],    .058],
  "star-lattice":  ["glass",  [988, 740, 831],    .063],
  "orbit-seals":   ["harp",   [440, 554, 659, 554], .055],
  "spiral-rays":   ["reed",   [311, 392, 494],    .068],
  "tidal-gate":    ["cello",  [247, 196, 294],    .094],
  "totality":      ["choir",  [196, 208, 147, 98], .110],
};
const basicCall = { P: "ink-peck", F: "ember-lane", S: "stone-cleave", B: "dusk-orb", M: "bell-lance", Z: "totality" };
const basicStyle = { P: "quick", F: "beam", S: "sweep", B: "fall", M: "pulse", Z: "eclipse" };

export function createScore({
  makeContext = () => {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    return Context ? new Context() : null;
  },
  page = globalThis.document,
  setTimer = (fn, ms) => setInterval(fn, ms),
  clearTimer = (timer) => clearInterval(timer),
} = {}) {
  let ctx, mix, noiseBuffer, timer = null, sceneName = null;
  let quiet = false, paused = false, hidden = Boolean(page?.hidden), disposed = false;
  let step = 0, nextTime = 0;
  const waves = new Map();
  const music = new Set(), effects = new Set();
  const lastAttack = new Map();
  const audible = () => !quiet && !hidden && !paused && !disposed && ctx?.state === "running";

  function makeGraph() {
    mix = ctx.createGain();
    mix.gain.value = .80;
    mix.connect(ctx.destination);
    for (const [name, instrument] of Object.entries(instruments)) {
      const imag = Float32Array.from([0, ...instrument.harmonics]);
      waves.set(name, ctx.createPeriodicWave(new Float32Array(imag.length), imag));
    }
    noiseBuffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .8), ctx.sampleRate);
    const samples = noiseBuffer.getChannelData(0);
    let seed = 137;
    for (let i = 0; i < samples.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      samples[i] = seed / 2147483648 - 1;
    }
    ctx.addEventListener("statechange", sync);
  }

  function voice(pool, source, envelope, filter, when, length) {
    const finish = () => {
      if (!pool.delete(item)) return;
      source.onended = null;
      source.disconnect();
      filter?.disconnect();
      envelope.disconnect();
    };
    const item = {
      stop() {
        source.stop();
        finish();
      },
    };
    pool.add(item);
    source.onended = finish;
    source.connect(filter || envelope);
    filter?.connect(envelope);
    envelope.connect(mix);
    source.start(when);
    source.stop(when + length + .005);
  }
  function tone(pool, timbre, hz, when, length, volume, endHz = hz) {
    if (pool.size >= (pool === music ? 16 : 32)) return;
    const source = ctx.createOscillator(), envelope = ctx.createGain();
    source.setPeriodicWave(waves.get(timbre));
    source.frequency.setValueAtTime(hz, when);
    if (endHz !== hz) source.frequency.exponentialRampToValueAtTime(endHz, when + length * .81);
    const instrument = instruments[timbre], gain = envelope.gain;
    gain.setValueAtTime(.0001, when);
    gain.exponentialRampToValueAtTime(volume, when + Math.min(instrument.attack, length * .28));
    gain.exponentialRampToValueAtTime(volume * instrument.sustain, when + length * .62);
    gain.exponentialRampToValueAtTime(.0001, when + length);
    voice(pool, source, envelope, null, when, length);
  }
  function noise(pool, when, length, hz, endHz, volume) {
    if (pool.size >= (pool === music ? 16 : 32)) return;
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), envelope = ctx.createGain();
    source.buffer = noiseBuffer;
    filter.type = "bandpass";
    filter.Q.value = .85;
    filter.frequency.setValueAtTime(hz, when);
    filter.frequency.exponentialRampToValueAtTime(endHz, when + length);
    envelope.gain.setValueAtTime(.0001, when);
    envelope.gain.exponentialRampToValueAtTime(volume, when + .007);
    envelope.gain.exponentialRampToValueAtTime(.0001, when + length);
    voice(pool, source, envelope, filter, when, length);
  }
  function beat(track, count, when) {
    const eighth = 30 / track.bpm, place = count % track.meter;
    const barIndex = Math.floor(count / track.meter) % track.bars.length;
    const { chord, melody } = track.bars[barIndex], note = melody[place];
    if (note) tone(music, track.lead, note[0], when, (note[1] - .08) * eighth, .083);
    if (track.bassBeats.includes(place)) {
      const strong = place === 0;
      const bass = strong ? chord[0] : place === 3 ? chord[1] : chord[0] * 2;
      tone(music, track.bass, bass / 2, when, eighth * (strong ? 2.7 : 1.25), strong ? .105 : .070);
    }
    const string = track.picking[barIndex % track.picking.length][place];
    if (string !== ".") tone(music, track.pluck, chord[Number(string)] * 2, when, eighth * 1.70, .056);
    const drum = track.drums.length ? track.drums[barIndex % track.drums.length][place] : ".";
    if (drum === "K" || drum === "k") tone(music, "sine", 145, when, .17, drum === "K" ? .13 : .070, 62);
    if (drum === "S") {
      tone(music, "harp", 194, when, .12, .053, 115);
      noise(music, when, .13, 1760, 720, .095);
    }
    if (drum === "h" || drum === "t") noise(music, when, .065, drum === "h" ? 4200 : 2050, 1400, .064);
  }
  function schedule() {
    if (!audible() || !sceneName) return;
    const track = scores[sceneName], eighth = 30 / track.bpm, now = ctx.currentTime;
    // Advance the score across timer stalls without playing accumulated notes.
    if (nextTime < now - .03) {
      const missed = Math.ceil((now - nextTime) / eighth);
      step += missed;
      nextTime += missed * eighth;
    }
    while (nextTime < now + .14) {
      beat(track, step++, nextTime);
      nextTime += eighth;
    }
  }
  function stop(pool) {
    for (const item of pool) item.stop();
  }
  function halt() {
    if (timer !== null) clearTimer(timer);
    timer = null;
    stop(music);
  }
  function sync() {
    if (!audible()) {
      halt();
      stop(effects);
      return;
    }
    if (sceneName && timer === null) {
      nextTime = ctx.currentTime + .018;
      schedule();
      timer = setTimer(schedule, 50);
    }
  }
  function wake() {
    if (quiet || hidden || paused || disposed || !ctx) return;
    if (ctx.state === "running") sync();
    else if (ctx.state !== "closed") void ctx.resume().then(sync, () => {});
  }
  function unlock() {
    if (disposed || hidden || quiet) return;
    if (!ctx) {
      try {
        ctx = makeContext();
        if (ctx) makeGraph();
      } catch {
        if (ctx) void ctx.close().catch(() => {});
        ctx = null;
        return;
      }
    }
    wake();
  }
  function scene(name, letEffectsRing = false) {
    const next = Object.hasOwn(scores, name) ? name : null;
    if (sceneName === next) return;
    halt();
    if (!letEffectsRing) stop(effects);
    lastAttack.clear();
    sceneName = next;
    step = 0;
    sync();
  }
  function setHidden(value) {
    hidden = Boolean(value);
    sync();
    if (!hidden) unlock();
  }
  function visibility() { setHidden(page.hidden); }
  page?.addEventListener("visibilitychange", visibility);

  function cast(length, when) {
    const note = (shape, hz, delay, duration, volume, end) =>
      tone(effects, shape, hz, when + delay, duration, volume, end);
    // Keep the lightning crack local and brief; longer incantations add a
    // lower thunder tail without delaying enemy warnings or the hit itself.
    noise(effects, when, .055 + length*.0006, 3800, 1050, .13);
    if (length <= 12) {
      note("harp", 590, 0, .095, .14, 920);
      note("glass", 1175, .09, .18, .11);
      note("sine", 175, .03, .14, .09, 73);
    } else if (length <= 24) {
      noise(effects, when, .23, 610, 3280, .23);
      note("flute", 320, 0, .21, .13, 790);
      note("glass", 790, .14, .27, .13);
      note("glass", 1175, .19, .25, .08);
      note("sine", 152, .05, .23, .11, 62);
    } else if (length <= 40) {
      note("cello", 165, 0, .23, .14, 490);
      noise(effects, when + .10, .32, 1850, 510, .27);
      note("sine", 238, .16, .35, .19, 73);
      note("bronze", 587, .19, .32, .11);
      note("glass", 880, .25, .29, .085);
    } else {
      note("choir", 147, 0, .36, .12, 294);
      note("choir", 220, .045, .32, .095, 440);
      note("glass", 587, .12, .30, .11);
      note("glass", 880, .19, .27, .09);
      noise(effects, when + .22, .48, 2600, 320, .30);
      note("sine", 205, .23, .54, .22, 54);
      note("bronze", 294, .25, .63, .14);
      note("glass", 740, .38, .48, .095);
    }
  }
  function attack(ev, when, warning) {
    const type = ev.type || ev.enemyType;
    const pattern = calls[ev.pattern] ? ev.pattern : basicCall[type];
    const call = calls[pattern];
    if (!call) return;
    // A cross or formation has several footprints but a single audible onset.
    if (Number.isFinite(ev.hit)) {
      const key = ev.id + "/" + ev.kind;
      const onset = warning ? ev.hit - ev.duration : ev.hit;
      if (lastAttack.get(key) === onset) return;
      lastAttack.set(key, onset);
    }
    const [timbre, notes, spacing] = call;
    const boss = type === "M" || type === "Z";
    if (warning) {
      notes.slice(0, 2).forEach((hz, i) =>
        tone(effects, timbre, hz * .75, when + i * spacing * 1.35, .12, i ? .065 : .082));
      return;
    }
    notes.forEach((hz, i) =>
      tone(effects, timbre, hz, when + i * spacing, boss ? .23 : .15, i ? .073 : .10));
    const style = ev.style || basicStyle[type];
    if (style === "quick") noise(effects, when, .10, 2700, 1000, .19);
    if (style === "beam") noise(effects, when, .23, 820, 3300, .21);
    if (style === "sweep") noise(effects, when, .28, 1900, 280, .23);
    if (style === "fall") tone(effects, "sine", 410, when, .28, .15, 82);
    if (style === "pulse") tone(effects, "bronze", notes[0] / 2, when, .42, .13);
    if (style === "orbit") noise(effects, when, .16, 980, 2700, .17);
    if (style === "eclipse") {
      tone(effects, "cello", 150, when, .46, .14, 68);
      noise(effects, when, .40, 2100, 330, .22);
    }
  }
  function event(ev, book) {
    if (!audible()) return;
    const when = ctx.currentTime + .003;
    if (ev.kind === "cast") cast(ev.length ?? book?.length ?? 4, when);
    if (ev.kind === "warn" || ev.kind === "strike") attack(ev, when, ev.kind === "warn");
    if (ev.kind === "hurt") {
      if (ev.source === "contact") {
        tone(effects, "harp", 155, when, .12, .17, 91);
        noise(effects, when, .13, 980, 360, .23);
        tone(effects, "sine", 112, when + .065, .10, .12, 70);
      } else {
        tone(effects, "cello", 207, when, .20, .19, 86);
        noise(effects, when, .11, 1400, 460, .23);
        tone(effects, "sine", 128, when + .085, .14, .12, 73);
      }
    }
    if (ev.kind === "feint") tone(effects, "glass", 510, when, .12, .066, 400);
  }
  function cue(kind = "tap") {
    if (!audible()) return;
    const when = ctx.currentTime + .003;
    if (kind === "tap") tone(effects, "harp", 610, when, .065, .07);
    if (kind === "seal") {
      [392, 523, 659, 784].forEach((hz, i) => tone(effects, "glass", hz, when + i * .085, .31, .10));
    }
    if (kind === "wave") {
      // Make room for the cadence even after a large simultaneous hit.
      if (effects.size > 22) stop(effects);
      for (const [beat, hz, length] of [[0,392,.15],[.17,523,.15],[.34,659,.19],[.56,784,.62]]) {
        tone(effects, "horn", hz, when + beat, length, .17);
        tone(effects, "horn", hz / 2, when + beat, length, .095);
      }
      tone(effects, "bronze", 523, when + .56, .84, .12);
      tone(effects, "glass", 1047, when + .58, .70, .08);
    }
  }
  return {
    unlock, scene, event, cue, hidden: setHidden,
    muted(value) {
      quiet = Boolean(value);
      sync();
      if (!quiet) wake();
    },
    paused(value) {
      paused = Boolean(value);
      sync();
      if (!paused) wake();
    },
    dispose() {
      disposed = true;
      sync();
      page?.removeEventListener("visibilitychange", visibility);
      ctx?.removeEventListener("statechange", sync);
      if (ctx) void ctx.close().catch(() => {});
    },
  };
}
