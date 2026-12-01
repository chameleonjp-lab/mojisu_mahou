export const phrases = [
  "火の粉よ",
  "闇を照らせ",
  "夜空を渡る銀の風よ",
  "眠れる雷を呼び覚ませ",
  "我が指先に集え",
  "約束の星よ",
  "夜の鐘を今鳴らせ",
  "月影に眠る古き声よ",
  "失われた空の名を呼べ",
  "幾千の星よこの地に降り注げ",
  "忘れられた古い塔の鐘を鳴らせ",
  "この杖の先から夜を切り開け",
];
export function spell(ids) {
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 6 ||
    new Set(ids).size !== ids.length ||
    ids.some((i) => !Number.isInteger(i) || i < 0 || i >= phrases.length)
  )
    throw Error("selection");
  const lines = ids.map((i) => phrases[i]),
    length = lines.reduce((n, s) => n + Array.from(s).length, 0);
  if (length > 60) throw Error("length");
  return {
    version: 1,
    ids: [...ids],
    lines,
    length,
    interval: length * 500,
    damage: length * 6,
    radius: Math.sqrt(length / Math.PI),
  };
}
export const waves = [
  "PPP",
  "PFPF",
  "SPPS",
  "FPSPF",
  "M",
  "PFPSFP",
  "BSFFS",
  "PBPFBP",
  "SFBFSB",
  "Z",
];
const caps = [3, 3, 3, 3, 1, 4, 3, 4, 4, 1];
// HP, damage, first strike, repeat, warning duration, walking speed (metres/s).
export const types = {
  P: [24, 8, 2400, 4000, 900, 2.8],
  F: [60, 12, 3000, 4500, 1100, 1.25],
  S: [126, 16, 4000, 5200, 1350, 1.45],
  B: [55, 22, 3200, 4800, 1200, 1.1],
  M: [600, 18, 2000, 0, 1400, 1.65],
  Z: [840, 20, 2600, 0, 1300, 1.1],
};
export function adventure(book) {
  return {
    book,
    wave: 0,
    time: 0,
    charge: 0,
    hp: 100,
    score: 0,
    casts: 0,
    multi: 0,
    phase: "between",
    player: { x: 0, z: 0 },
    serial: 0,
  };
}
export function nextWave(g) {
  if (g.phase !== "between" || g.wave === 10) return;
  Object.assign(g, {
    wave: g.wave + 1,
    time: 0,
    spawn: 0,
    spawnAt: 0,
    enemies: [],
    phase: "fight",
    invuln: 0,
    events: [],
    player: { x: 0, z: 0 },
  });
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function bounded(x, z) {
  const k = Math.min(1, 8.7 / (Math.hypot(x, z) || 1));
  return { x: x * k, z: z * k };
}
function spawn(g) {
  const row = waves[g.wave - 1],
    i = g.spawn;
  if (
    i >= row.length ||
    g.time < g.spawnAt ||
    g.enemies.length >= caps[g.wave - 1]
  )
    return;
  const type = row[i],
    s = types[type],
    points = [
      [-5, -4],
      [0, -6],
      [5, -4],
      [-6, 3],
      [6, 3],
      [0, 6],
    ];
  let [x, z] = g.wave === 5 || g.wave === 10 ? [0, -4] : points[i % 6];
  if (dist({ x, z }, g.player) < 2) {
    x = -x;
    z = -z;
  }
  g.enemies.push({
    id: ++g.serial,
    type,
    hp: s[0],
    x,
    z,
    hit: g.time + s[2] - (g.time === 10 ? 10 : 0),
    warn: null,
    beat: 1,
    beats: 2,
    feint: null,
  });
  g.spawn++;
  g.spawnAt = g.time + (g.wave === 1 ? 4000 : 2000) - (g.time === 10 ? 10 : 0);
}
function footprint(e, p) {
  const t = e.type,
    shape = t === "F" ? "line" : ["S", "M"].includes(t) ? "fan" : "circle";
  return {
    id: e.id,
    shape,
    x: shape === "circle" ? p.x : e.x,
    z: shape === "circle" ? p.z : e.z,
    angle: Math.atan2(p.x - e.x, p.z - e.z),
    r: { P: 1.05, B: 1.45, Z: 1.6, F: 8, S: 4.5, M: 6 }[t],
    half: ((t === "M" ? 25 : 22.5) * Math.PI) / 180,
    hit: e.hit,
    duration: types[t][4],
  };
}
export function touches(w, p) {
  const dx = p.x - w.x,
    dz = p.z - w.z,
    d = Math.hypot(dx, dz);
  if (w.shape === "circle") return d <= w.r + 0.3;
  const along = dx * Math.sin(w.angle) + dz * Math.cos(w.angle),
    side = Math.abs(dx * Math.cos(w.angle) - dz * Math.sin(w.angle));
  if (w.shape === "line")
    return (
      Math.hypot(Math.max(0, -along, along - w.r), Math.max(0, side - 0.7)) <=
      0.3
    );
  if (d <= 0.3) return true;
  if (along >= 0 && side <= along * Math.tan(w.half)) return d <= w.r + 0.3;
  const edge = Math.min(
    w.r,
    Math.max(0, along * Math.cos(w.half) + side * Math.sin(w.half)),
  );
  return (
    Math.hypot(
      along - edge * Math.cos(w.half),
      side - edge * Math.sin(w.half),
    ) <= 0.3
  );
}
function canEscape(g, newWarning) {
  const attacks = [
    ...g.enemies.map((e) => e.warn).filter(Boolean),
    newWarning,
  ].sort((a, b) => a.hit - b.hit);
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12;
    let p = g.player,
      last = g.time,
      clear = true;
    for (const w of attacks) {
      for (let t = last; t < w.hit; t += 50) {
        const step = (4 * Math.min(50, w.hit - t)) / 1000;
        p = bounded(p.x + Math.cos(a) * step, p.z + Math.sin(a) * step);
      }
      if (touches(w, p)) {
        clear = false;
        break;
      }
      last = w.hit;
    }
    if (clear) return true;
  }
  return false;
}
function enemyAttack(g, e) {
  const s = types[e.type];
  if (
    e.type === "Z" &&
    e.beat === 1 &&
    !e.feint &&
    g.time >= e.hit - s[4] - 500
  )
    e.feint = { x: g.player.x, z: g.player.z, until: e.hit - s[4] };
  if (!e.warn && g.time >= e.hit - s[4]) {
    const w = footprint(e, g.player);
    if (!canEscape(g, w)) {
      e.hit += 250;
      return;
    }
    e.warn = w;
    if (e.type === "Z" && e.beat === 1) e.beats = e.hp <= 420 ? 3 : 2;
  }
  if (!e.warn || g.time < e.hit) return;
  if (touches(e.warn, g.player) && g.time >= g.invuln) {
    g.hp = Math.max(0, g.hp - s[1]);
    g.invuln = g.time + 800;
    g.events.push({ kind: "hurt" });
  }
  g.events.push({ kind: "strike", ...e.warn });
  e.warn = null;
  e.feint = null;
  if (e.type === "M" || e.type === "Z") {
    if (e.beat === e.beats) {
      e.beat = 1;
      e.hit += e.type === "M" ? 4000 : 4200;
    } else {
      e.beat++;
      e.hit += e.type === "M" ? 2000 : e.beats === 2 ? 1800 : 1600;
    }
  } else e.hit += s[3];
}
export function tick(g, dx = 0, dz = 0) {
  if (g.phase !== "fight") return;
  g.time += 10;
  const scale = 0.04 / Math.max(1, Math.hypot(dx, dz));
  g.player = bounded(g.player.x + dx * scale, g.player.z + dz * scale);
  spawn(g);
  for (const e of g.enemies) {
    if (e.warn && e.type !== "P") continue;
    const d = dist(e, g.player),
      step = Math.min(d, types[e.type][5] * 0.01);
    if (d > 0.3) {
      e.x += ((g.player.x - e.x) * step) / d;
      e.z += ((g.player.z - e.z) * step) / d;
    }
  }
  g.charge = Math.min(g.book.interval, g.charge + 10);
  if (g.charge === g.book.interval && g.enemies.length) {
    const target = g.enemies.reduce((a, b) =>
      dist(a, g.player) <= dist(b, g.player) ? a : b,
    );
    let kills = 0;
    for (const e of g.enemies)
      if (dist(e, target) <= g.book.radius) {
        e.hp -= g.book.damage;
        if (e.hp <= 0) {
          kills++;
          g.score += e.type === "M" ? 400 : e.type === "Z" ? 800 : 100;
        }
      }
    g.events.push({
      kind: "cast",
      x: target.x,
      z: target.z,
      r: g.book.radius,
      from: { ...g.player },
    });
    g.multi = Math.max(g.multi, kills);
    g.casts++;
    g.charge = 0;
    g.enemies = g.enemies.filter((e) => e.hp > 0);
  }
  for (const e of g.enemies) enemyAttack(g, e);
  if (!g.hp) {
    g.phase = "lost";
    return;
  }
  if (!g.enemies.length && g.spawn === waves[g.wave - 1].length) {
    g.score += 500;
    if (g.wave === 10) {
      g.score += 1000 + g.hp * 5;
      g.phase = "won";
    } else {
      g.hp = Math.min(100, g.hp + (g.wave === 5 ? 25 : 12));
      g.phase = "between";
    }
  }
}
