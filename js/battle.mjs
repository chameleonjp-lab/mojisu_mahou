import {
  bossPatterns,
  normalPatterns,
  planAttack,
  touches,
} from "./patterns.mjs";
export { touches };

// Soft breaks are for display only. Counting and combat use the joined spell.
export const verseParts = [
  ["火の粉よ"],
  ["闇を", "照らせ"],
  ["夜空を渡る", "銀の風よ"],
  ["眠れる雷を", "呼び覚ませ"],
  ["我が指先に", "集え"],
  ["約束の星よ"],
  ["夜の鐘を", "今鳴らせ"],
  ["月影に眠る", "古き声よ"],
  ["失われた", "空の名を", "呼べ"],
  ["幾千の星よ", "この地に", "降り注げ"],
  ["忘れられた", "古い塔の", "鐘を鳴らせ"],
  ["この杖の先から", "夜を切り開け"],
];
export const phrases = verseParts.map(parts => parts.join(""));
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
    firstInterval: length * 250,
    interval: length * 500,
    damage: length * 6,
    radius: Math.sqrt(length / Math.PI),
  };
}
export function castInterval(g) {
  return g.casts === 0 ? g.book.firstInterval : g.book.interval;
}
export function lightningTier(length) {
  return Math.max(0, Math.min(5, Math.ceil(length / 10) - 1));
}
const boltCounts = [2, 4, 6, 9, 12, 16];
export const lightningBoltCount = length => boltCounts[lightningTier(length)];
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
].map((row) => row.repeat(2));
export const caps = [6, 5, 5, 5, 2, 6, 5, 6, 6, 2];

// HP, attack damage, first warning, time between normal attacks, contact
// damage, walking speed (m/s), body collision radius including the player.
export const types = {
  P: [24, 8, 1000, 2850, 4, 2.8, 0.65],
  F: [60, 12, 1250, 3200, 6, 1.25, 0.8],
  S: [126, 16, 1550, 3750, 8, 1.45, 1.0],
  B: [55, 22, 1250, 3350, 6, 1.1, 0.78],
  M: [600, 18, 0, 0, 10, 1.65, 1.05],
  Z: [840, 20, 0, 0, 12, 1.1, 1.12],
};
export function adventure(book, random = Math.random) {
  return {
    book,
    random,
    wave: 0,
    time: 0,
    battleMs: 0,
    charge: 0,
    hp: 100,
    points: { kills: 0, waves: 0, clear: 0, time: 0 },
    get damagePenalty() { return (this.damageTaken.contact + this.damageTaken.attack) * 10; },
    get score() {
      const { kills, waves, clear, time } = this.points;
      return Math.max(0, kills + waves + clear + time - this.damagePenalty);
    },
    damageTaken: { contact: 0, attack: 0 },
    casts: 0,
    multi: 0,
    phase: "between",
    player: { x: 0, z: 0 },
    serial: 0,
  };
}
export function nextWave(g) {
  if (g.phase !== "between" || g.wave === waves.length) return;
  Object.assign(g, {
    wave: g.wave + 1,
    time: 0,
    spawn: 0,
    spawnAt: 10,
    gate: null,
    stillMs: 0,
    enemies: [],
    phase: "fight",
    chantRate: 2,
    invuln: 0,
    events: [],
    player: { x: 0, z: 0 },
    heading: { x: 0, z: 0 },
    bossTurn: 0,
    bossAt: 780,
    lastBoss: null,
  });
  spawn(g);
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const arenaRadius = 8.7;
function advance(p, dx, dz) {
  const x = p.x + dx,
    z = p.z + dz;
  const lengthSquared = x * x + z * z;
  const k = lengthSquared > arenaRadius * arenaRadius ? arenaRadius / Math.sqrt(lengthSquared) : 1;
  p.x = x * k;
  p.z = z * k;
}
function approach(enemy, player, step) {
  const dx = player.x - enemy.x,
    dz = player.z - enemy.z;
  const distanceSquared = dx * dx + dz * dz;
  if (distanceSquared <= 0.3 * 0.3) return;
  const ratio = step / Math.sqrt(distanceSquared);
  enemy.x += dx * ratio;
  enemy.z += dz * ratio;
}
const spawnPoints = [
  [-5, -4],
  [0, -6],
  [5, -4],
  [-6, 3],
  [6, 3],
  [0, 6],
];
const gateLead = 1000;
const gateProtectionMs = 500;
export const hitProtectionMs = 800;
function spawn(g) {
  const row = waves[g.wave - 1], i = g.spawn;
  if (i >= row.length || g.enemies.length >= caps[g.wave - 1]) return;
  const type = row[i], boss = Boolean(bossPatterns[type]);
  let x, z;
  if (boss) {
    if (g.time < g.spawnAt) return;
    [x, z] = i ? [4.2, -3.7] : [-3.8, -4.7];
    if (dist({ x, z }, g.player) < 4) { x = -x; z = -z; }
  } else {
    if (!g.gate) {
      if (g.time < g.spawnAt - gateLead) return;
      const [dx, dz] = spawnPoints[i % spawnPoints.length];
      const scale = 8.45 / Math.hypot(dx, dz);
      x = dx * scale;
      z = dz * scale;
      if (dist({ x, z }, g.player) < 2.6) { x = -x; z = -z; }
      g.gate = { x, z, opensAt: g.time, due: g.time + gateLead };
    }
    if (g.time < g.gate.due) return;
    ({ x, z } = g.gate);
    g.gate = null;
  }
  g.enemies.push({
    id: ++g.serial,
    type,
    number: i + 1,
    hp: types[type][0],
    targetableAt: g.time + (boss ? 0 : gateProtectionMs),
    x,
    z,
    warnings: [],
    warnAt: g.time + types[type][2],
  });
  g.spawn++;
  g.spawnAt = g.time + (boss ? 1670 : g.wave === 1 ? 2500 : 1450);
}

// Test one real stick direction against every published impact and moving
// body, including a short reaction window. Use exactly the same 10 ms step,
// roof rim and chase rule as the battle. Previously published zones stay put.
const escapeDirections = Array.from({ length: 24 }, (_, i) => ({
  x: Math.cos((i * Math.PI) / 12),
  z: Math.sin((i * Math.PI) / 12),
}));
function canEscape(g, caster, newZones) {
  const impacts = g.enemies
    .flatMap((e) => e.warnings)
    .concat(newZones)
    .sort((a, b) => a.hit - b.hit);
  const last = impacts.at(-1).hit;
  // Distant bodies cannot reach this route before the last advertised hit,
  // even if both sides walk directly toward each other at maximum speed.
  const horizon = (last - g.time) / 1000;
  const nearby = g.enemies.filter(
    (e) =>
      dist(e, g.player) <= types[e.type][6] + horizon * (4 + types[e.type][5]),
  );
  const bodies = nearby.map((e) => {
    const own = e === caster ? newZones : e.warnings;
    return {
      start: e,
      stillUntil:
        e.type !== "P" && own.length ? Math.max(...own.map((w) => w.hit)) : 0,
      step: types[e.type][5] * 0.01,
      radius: types[e.type][6],
      radiusSquared: types[e.type][6] ** 2,
      x: e.x,
      z: e.z,
      overlapping: false,
    };
  });
  for (const direction of [g.heading, ...escapeDirections]) {
    const p = { ...g.player };
    for (const body of bodies) {
      body.x = body.start.x;
      body.z = body.start.z;
      body.overlapping = dist(body, p) <= body.radius;
    }
    let next = 0,
      clear = true;
    for (let t = g.time + 10; t <= last && clear; t += 10) {
      const step = t - g.time <= 150 ? g.heading : direction;
      advance(p, step.x * 0.04, step.z * 0.04);
      for (const body of bodies) {
        if (t > body.stillUntil) approach(body, p, body.step);
        const inside =
          (body.x - p.x) ** 2 + (body.z - p.z) ** 2 <= body.radiusSquared;
        // Contact that already existed before this tell cannot be undone.
        if (inside && (!body.overlapping || t >= g.invuln)) {
          clear = false;
          break;
        }
        body.overlapping = inside;
      }
      while (next < impacts.length && impacts[next].hit === t) {
        if (touches(impacts[next++], p)) clear = false;
      }
    }
    if (clear) return true;
  }
  return false;
}
function announce(g, caster, pattern) {
  const zones = planAttack(pattern, caster, g.player, g.time, g.random);
  if (!canEscape(g, caster, zones)) return false;
  caster.warnings.push(...zones);
  for (const zone of zones) g.events.push({ kind: "warn", ...zone });
  return true;
}
function hurt(g, e, damage, source) {
  if (!g.hp || g.time < g.invuln) return;
  const amount = Math.min(g.hp, damage);
  g.hp -= amount;
  g.damageTaken[source] += amount;
  g.invuln = g.time + hitProtectionMs;
  g.events.push({
    kind: "hurt",
    ...g.player,
    amount,
    id: e.id,
    type: e.type,
    source,
  });
}
function resolveAttacks(g, e) {
  if (!e.warnings.length) return;
  for (let i = 0; i < e.warnings.length; ) {
    const w = e.warnings[i];
    if (w.hit > g.time) {
      i++;
      continue;
    }
    g.events.push({ kind: "strike", ...w });
    if (touches(w, g.player)) hurt(g, e, types[e.type][1], "attack");
    e.warnings.splice(i, 1);
  }
}
function scheduleBoss(g, type) {
  if (g.time < g.bossAt) return;
  const available = g.enemies.filter((e) => !e.warnings.length);
  const caster = available.find((e) => e.id !== g.lastBoss) ?? available[0];
  if (!caster) return;
  const list = bossPatterns[type];
  if (!announce(g, caster, list[g.bossTurn % list.length])) {
    g.bossAt = g.time + 250;
    return;
  }
  g.bossTurn++;
  g.lastBoss = caster.id;
  const remainingHP =
    g.enemies.reduce((sum, e) => sum + e.hp, 0) +
    (2 - g.spawn) * types[type][0];
  const faster = remainingHP <= types[type][0];
  g.bossAt = g.time + (type === "M" ? 1770 : 1600) - (faster ? 220 : 0);
}
function cast(g) {
  const targets = g.enemies.filter(enemy => enemy.targetableAt <= g.time);
  if (!targets.length) return;
  const target = targets.reduce((a, b) =>
    dist(a, g.player) <= dist(b, g.player) ? a : b,
  );
  let kills = 0;
  g.events.push({
    kind: "cast",
    x: target.x,
    z: target.z,
    r: g.book.radius,
    from: { ...g.player },
    length: g.book.length,
  });
  for (const e of targets) {
    if (dist(e, target) > g.book.radius) continue;
    const amount = Math.min(e.hp, g.book.damage);
    e.hp -= amount;
    g.events.push({
      kind: "damage",
      x: e.x,
      z: e.z,
      amount,
      id: e.id,
      type: e.type,
    });
    if (e.hp <= 0) {
      kills++;
      g.points.kills += e.type === "M" ? 400 : e.type === "Z" ? 800 : 100;
    }
  }
  g.multi = Math.max(g.multi, kills);
  g.casts++;
  g.charge = 0;
  g.enemies = g.enemies.filter((e) => e.hp > 0);
}
// The reference clock uses the same wave initialization, slot limits and spawn
// scheduler as play. Every cast hits every eligible enemy. Jump directly between
// spawn/charge events, rounded to the same 10 ms battle ticks.
const references = new Map();
export function referenceTime(book) {
  if (references.has(book.length)) return references.get(book.length);
  const g = adventure(book);
  let elapsed = 0;
  for (const row of waves) {
    nextWave(g);
    let readyAt = Math.ceil(castInterval(g) / 20) * 10;
    while (g.spawn < row.length || g.enemies.length) {
      const firstTargetAt = Math.min(...g.enemies.map(e => e.targetableAt));
      let next = Math.max(readyAt, firstTargetAt);
      if (g.spawn < row.length && g.enemies.length < caps[g.wave - 1]) {
        const boss = Boolean(bossPatterns[row[g.spawn]]);
        const spawnEvent = boss ? g.spawnAt : g.gate?.due ?? g.spawnAt - gateLead;
        next = Math.min(next, spawnEvent);
      }
      g.time = Math.max(g.time + 10, next);
      spawn(g);
      const targets = g.enemies.filter(e => e.targetableAt <= g.time);
      if (g.time >= readyAt && targets.length) {
        for (const e of targets) e.hp -= book.damage;
        g.enemies = g.enemies.filter(e => e.hp > 0);
        g.casts++;
        readyAt = g.time + Math.ceil(castInterval(g) / 20) * 10;
      }
    }
    elapsed += g.time;
    g.phase = "between";
  }
  references.set(book.length, elapsed);
  return elapsed;
}
export function timePoints(book, elapsed) {
  const reference = referenceTime(book);
  return Math.floor(3000 * reference / Math.max(reference, elapsed));
}

export function tick(g, dx = 0, dz = 0) {
  if (g.phase !== "fight") return;
  g.time += 10;
  g.battleMs += 10;
  const inputLength = Math.hypot(dx, dz);
  if (inputLength <= 0.05) dx = dz = 0;
  const { x, z } = g.player;
  const norm = Math.max(1, inputLength);
  g.heading.x = dx / norm;
  g.heading.z = dz / norm;
  advance(g.player, g.heading.x * 0.04, g.heading.z * 0.04);
  // Use actual displacement so pushing straight into the rim counts as still.
  const moved = Math.abs(g.player.x - x) + Math.abs(g.player.z - z) > 0.000001;
  g.chantRate = moved ? 1 : 2;
  g.stillMs = moved ? 0 : g.stillMs + 10;
  if (g.stillMs === 1000) {
    g.hp = Math.min(100, g.hp + 1);
    g.stillMs = 0;
  }
  spawn(g);
  for (const e of g.enemies) {
    if (e.type === "P" || !e.warnings.length)
      approach(e, g.player, types[e.type][5] * 0.01);
  }
  const interval = castInterval(g);
  g.charge = Math.min(interval, g.charge + 10 * g.chantRate);
  if (g.charge === interval && g.enemies.length) cast(g);
  for (const e of g.enemies) resolveAttacks(g, e);
  for (const e of g.enemies) {
    if (dist(e, g.player) <= types[e.type][6])
      hurt(g, e, types[e.type][4], "contact");
  }
  if (!g.hp) {
    g.phase = "lost";
    return;
  }
  if (g.enemies.length) {
    const type = g.enemies[0].type;
    if (bossPatterns[type]) scheduleBoss(g, type);
    else
      for (const e of g.enemies) {
        if (!e.warnings.length && g.time >= e.warnAt) {
          const sent = announce(g, e, normalPatterns[e.type]);
          e.warnAt = g.time + (sent ? types[e.type][3] : 250);
        }
      }
  }
  if (!g.enemies.length && g.spawn === waves[g.wave - 1].length) {
    g.points.waves += 300;
    if (g.wave === waves.length) {
      g.points.clear = 500;
      g.points.time = timePoints(g.book, g.battleMs);
      g.phase = "won";
    } else g.phase = "between";
  }
}

export { tick as stepBattle };
