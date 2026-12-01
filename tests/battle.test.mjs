import test from "node:test";
import assert from "node:assert/strict";
import {
  spell,
  adventure,
  nextWave,
  tick,
  stepBattle,
  touches,
  waves,
  types,
} from "../js/battle.mjs";
import { bossPatterns, planAttack } from "../js/patterns.mjs";

test("all phrase subsets obey limits and proportional rules", () => {
  let max = 0,
    min = Infinity;
  for (let mask = 1; mask < 4096; mask++) {
    const ids = Array.from({ length: 12 }, (_, i) => i).filter(
      (i) => (mask >> i) & 1,
    );
    const sizes = [4, 5, 9, 10, 7, 5, 8, 9, 10, 13, 14, 13],
      l = ids.reduce((s, i) => s + sizes[i], 0);
    if (ids.length > 6 || l > 60) {
      assert.throws(() => spell(ids));
      continue;
    }
    const b = spell(ids);
    assert.equal(b.length, l);
    assert.equal(b.interval, l * 500);
    assert.equal(b.firstInterval, l * 250);
    assert.equal(b.damage, 6 * l);
    assert(Math.abs(b.radius ** 2 * Math.PI - l) < 1e-10);
    max = Math.max(l, max);
    min = Math.min(l, min);
  }
  assert.equal(min, 4);
  assert.equal(max, 60);
  for (const x of [[], [0, 0], [-1], [12], ["1"], [0.5]])
    assert.throws(() => spell(x));
});
function fixedRandom(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

// A player following the rim can turn when an enemy arrives or a floor mark
// appears. Try walking directions using only the enemies and tells visible
// now. The simulation below still advances exclusively through tick().
function steer(g) {
  const player = g.player;
  const radius = Math.hypot(player.x, player.z);
  const radial = Math.max(-1.8, Math.min(1.8, 7.7 - radius));
  const tangent =
    radius < 0.1
      ? 0
      : Math.atan2(player.x + player.z * radial, -player.z + player.x * radial);
  const warnings = g.enemies.flatMap((e) => e.warnings);
  const horizon = Math.max(800, ...warnings.map((w) => w.hit - g.time));
  let best = -Infinity,
    chosen = [1, 0];
  for (let i = 0; i <= 16; i++) {
    const angle = tangent + (i * Math.PI) / 8;
    const dx = i === 16 ? 0 : Math.cos(angle),
      dz = i === 16 ? 0 : Math.sin(angle);
    let x = player.x,
      z = player.z,
      clearance = 3,
      danger = 0;
    for (let ahead = 100; ahead <= horizon + 99; ahead += 100) {
      x += dx * 0.4;
      z += dz * 0.4;
      const scale = Math.min(1, 8.7 / (Math.hypot(x, z) || 1));
      x *= scale;
      z *= scale;
      for (const e of g.enemies) {
        const gap = Math.hypot(x - e.x, z - e.z) - types[e.type][6];
        clearance = Math.min(
          clearance,
          gap - Math.min(0.6, ahead / 1800) * types[e.type][5],
        );
        if (gap < 0.25) danger += 2;
      }
      for (const w of warnings) {
        if (Math.abs(g.time + ahead - w.hit) <= 55 && touches(w, { x, z }))
          danger += 12;
      }
    }
    const alignment = dx * Math.cos(tangent) + dz * Math.sin(tangent);
    const score = 3 * alignment + 4 * Math.min(clearance, 1.4) - 20 * danger;
    if (score > best) {
      best = score;
      chosen = [dx, dz];
    }
  }
  return chosen;
}

for (const ids of [[0], [2, 3, 4], [2, 3, 6, 7, 8, 10]]) {
  test(
    "all ten waves via normal movement, " + spell(ids).length + " letters",
    () => {
      const g = adventure(spell(ids), fixedRandom(123));
      nextWave(g);
      let steps = 0,
        firstHit = 0,
        firstMulti = 0;
      let direction = [1, 0],
        recheck = true;
      const patterns = { M: new Set(), Z: new Set() };
      const casters = { M: new Set(), Z: new Set() };
      const defeated = new Set();
      while (g.phase === "fight" && steps++ < 300000) {
        if (recheck || g.time % 250 === 0) direction = steer(g);
        const before = g.spawn,
          oldHP = g.hp;
        tick(g, ...direction);
        recheck = before !== g.spawn || g.events.some((e) => e.kind === "warn");
        for (const event of g.events) {
          if (event.kind === "cast" && !firstHit) {
            firstHit = g.time;
            firstMulti = g.multi;
          }
          if (
            event.kind === "damage" &&
            !g.enemies.some((e) => e.id === event.id)
          ) {
            assert(!defeated.has(event.id));
            defeated.add(event.id);
          }
          if (event.kind === "strike" && bossPatterns[event.type]) {
            patterns[event.type].add(event.pattern);
            casters[event.type].add(event.id);
          }
        }
        assert(g.hp <= oldHP);
        g.events.length = 0;
        if (g.phase === "between") {
          const hpAtExit = g.hp;
          nextWave(g);
          assert.equal(g.hp, hpAtExit);
          recheck = true;
        }
      }
      assert.equal(firstHit, spell(ids).firstInterval);
      if (firstHit === 15000) assert.equal(firstMulti, 3);
      assert.equal(g.phase, "won");
      assert.equal(g.wave, 10);
      assert.equal(defeated.size, 82);
      assert.equal(g.score, 16200 + g.hp * 5);
      assert.deepEqual(g.points, {kills: 10200, waves: 5000, clear: 1000 + g.hp * 5});
      assert.equal(g.damageTaken.contact + g.damageTaken.attack, 100 - g.hp);
      for (const type of ["M", "Z"]) {
        assert.deepEqual(patterns[type], new Set(bossPatterns[type]));
        assert.equal(casters[type].size, 2);
      }
    },
  );
}
test("standing in danger loses and stopped states freeze", () => {
  const g = adventure(spell([2, 3, 6, 7, 8, 10]));
  nextWave(g);
  for (let i = 0; i < 60000 && g.phase === "fight"; i++) {
    tick(g);
    g.events = [];
    if (g.phase === "between") nextWave(g);
  }
  assert.equal(g.phase, "lost");
  let time = g.time;
  tick(g);
  assert.equal(g.time, time);
});
test("telegraphs include player radius; rectangle corner and sector back side", () => {
  assert.equal(
    touches({ shape: "circle", x: 0, z: 0, r: 1 }, { x: 1.3, z: 0 }),
    true,
  );
  assert.equal(
    touches({ shape: "line", x: 0, z: 0, angle: 0, r: 8 }, { x: 1, z: 8.3 }),
    false,
  );
  assert.equal(
    touches(
      { shape: "fan", x: 0, z: 0, angle: 0, half: Math.PI / 8, r: 6 },
      { x: 0, z: -1 },
    ),
    false,
  );
});
test("ready charge is held once with no enemy; intermission freezes remaining time", () => {
  const g = adventure(spell([2, 3, 4]));
  nextWave(g);
  g.spawnAt = 90000;
  for (let i = 0; i < 3900; i++) tick(g);
  assert.equal(g.charge, 6500);
  assert.equal(g.casts, 0);
  g.spawnAt = 0;
  tick(g);
  assert.equal(g.casts, 1);
  assert.equal(g.charge, 0);
  g.phase = "between";
  g.charge = 4000;
  tick(g);
  nextWave(g);
  assert.equal(g.charge, 4000);
  g.spawnAt = 90000;
  for (let ms = 0; ms < 7000; ms += 10) tick(g);
  assert.equal(g.charge, 13000);
  assert.equal(g.casts, 1);
});

test("every wave has twice its original roster, including both boss pairs", () => {
  assert.deepEqual(
    waves.map((row) => row.length),
    [6, 8, 8, 10, 2, 12, 10, 12, 12, 2],
  );
  assert.equal(waves[4], "MM");
  assert.equal(waves[9], "ZZ");
});

test("contact applies to all six enemy types and shares the 800 ms protection", () => {
  for (const type of Object.keys(types)) {
    const g = adventure(spell([2, 3, 4]));
    nextWave(g);
    tick(g);
    const e = g.enemies[0];
    Object.assign(e, { type, hp: types[type][0], x: 0, z: 0, warnAt: 10000 });
    g.bossAt = 10000;
    g.spawnAt = 10000;
    tick(g);
    const first = g.events.find((ev) => ev.kind === "hurt");
    assert.deepEqual(first, {
      kind: "hurt",
      x: 0,
      z: 0,
      amount: types[type][4],
      id: e.id,
      type,
      source: "contact",
    });
    g.events.length = 0;
    e.warnings = [
      planAttack("ink-peck", e, g.player, g.time - 890, g.random)[0],
    ];
    for (let i = 0; i < 79; i++) tick(g);
    assert(g.events.some((ev) => ev.kind === "strike"));
    assert(!g.events.some((ev) => ev.kind === "hurt"));
    tick(g);
    assert.equal(g.events.filter((ev) => ev.kind === "hurt").length, 1);
    assert.equal(g.hp, 100 - 2 * types[type][4]);
    assert.deepEqual(g.damageTaken, { contact: 2 * types[type][4], attack: 0 });
  }
});

test("numbers report actual HP removed and a killed caster cannot strike on the same tick", () => {
  const g = adventure(spell([2, 3, 4]));
  nextWave(g);
  tick(g);
  const e = g.enemies[0];
  Object.assign(e, { x: 0, z: 0, hp: 9 });
  e.warnings = planAttack("ink-peck", e, g.player, g.time - 890, g.random);
  g.charge = g.book.firstInterval - 10;
  tick(g);
  assert.equal(g.events.find((ev) => ev.kind === "cast").length, 26);
  assert.deepEqual(
    g.events.find((ev) => ev.kind === "damage"),
    {
      kind: "damage",
      x: 0,
      z: 0,
      amount: 9,
      id: e.id,
      type: "P",
    },
  );
  assert(!g.events.some((ev) => ev.kind === "hurt" || ev.kind === "strike"));
  g.hp = 2;
  g.spawnAt = g.time;
  tick(g);
  Object.assign(g.enemies[0], { x: 0, z: 0 });
  tick(g);
  assert.equal(g.events.find((ev) => ev.kind === "hurt").amount, 2);
  assert.equal(g.phase, "lost");
});

test("ring holes, variable beam widths and scattered drops use the visible floor", () => {
  const ring = { shape: "ring", x: 0, z: 0, inner: 2, r: 3 };
  assert(!touches(ring, { x: 1.69, z: 0 }));
  assert(touches(ring, { x: 1.7, z: 0 }));
  assert(touches(ring, { x: 3.29, z: 0 }));
  assert(!touches(ring, { x: 3.31, z: 0 }));
  const beam = { shape: "line", x: 0, z: 0, r: 9, angle: 0, width: 0.45 };
  assert(touches(beam, { x: 0.749, z: 4 }));
  assert(!touches(beam, { x: 0.751, z: 4 }));
  const random = fixedRandom(192);
  const e = { type: "Z", id: 12, x: 0, z: -6 };
  const target = { x: 8.7, z: 0 };
  const sites = () => planAttack("comet-rain", e, target, 4700, random);
  for (let run = 0; run < 40; run++) {
    const zones = sites();
    assert.equal(new Set(zones.map((w) => w.key)).size, 5);
    assert(
      zones.every(
        (w) => w.hit === 4700 + w.duration && Math.hypot(w.x, w.z) <= 8.700001,
      ),
    );
    assert.notDeepEqual(
      zones.map((w) => [w.x, w.z]),
      sites().map((w) => [w.x, w.z]),
    );
  }
});

test("a new formation waits when existing marks leave no exit, then retries its turn", () => {
  const g = adventure(spell([2, 3, 4]));
  g.wave = 4;
  nextWave(g);
  tick(g);
  g.spawnAt = g.time;
  tick(g);
  const [first, second] = g.enemies;
  first.warnings = [
    {
      ...planAttack("ink-peck", first, g.player, g.time, g.random)[0],
      r: 50,
    },
  ];
  g.bossAt = g.time + 10;
  tick(g);
  assert.equal(g.bossTurn, 0);
  assert.equal(second.warnings.length, 0);
  assert(!g.events.some((ev) => ev.kind === "warn"));
  first.warnings = [];
  const retryAt = g.bossAt;
  while (g.time < retryAt) tick(g);
  assert.equal(g.bossTurn, 1);
  const broadcast = g.events.find((ev) => ev.kind === "warn");
  assert.equal(broadcast.pattern, "bell-lance");
  const { kind, ...footprint } = broadcast;
  assert.deepEqual(footprint, first.warnings[0]);
  const firstHit = footprint.hit;
  while (g.time < firstHit) tick(g, 1, 0);
  assert.deepEqual(
    g.events.find((ev) => ev.kind === "strike"),
    { kind: "strike", ...footprint },
  );
});

test("only the chant doubles at rest, including at the rim", () => {
  const g = adventure(spell([0]));
  nextWave(g);
  for (let ms = 0; ms < 490; ms += 10) stepBattle(g, .01, 0);
  assert.equal(g.charge, 980);
  assert.equal(g.casts, 0);
  stepBattle(g);
  assert.equal(g.time, 500);
  assert.equal(g.chantRate, 2);
  assert.equal(g.casts, 1);
  stepBattle(g, 1, 0);
  assert.equal(g.charge, 10);
  assert.equal(g.chantRate, 1);
  g.player.x = 8.7;
  stepBattle(g, 1, 0);
  assert.equal(g.charge, 30);
  assert.equal(g.chantRate, 2);
  stepBattle(g, -1, 0);
  assert.equal(g.charge, 40);
  assert.equal(g.chantRate, 1);
  assert.equal(g.time, 530);
});

test("idle casting leaves enemy travel, wind-up, impact and spawn on the battle clock", () => {
  const g = adventure(spell([2, 3, 4]), fixedRandom(8));
  nextWave(g);
  for (let ms = 0; ms < 1000; ms += 10) stepBattle(g);
  const first = g.enemies[0];
  assert(Math.abs(Math.hypot(first.x + 5, first.z + 4) - types.P[5]) < 1e-6);
  assert.equal(g.time, 1000);
  assert.equal(g.charge, 2000);
  assert.equal(first.warnings.length, 0);
  stepBattle(g);
  assert.equal(first.warnings[0].hit, 1910);
  for (let n = 0; n < 89; n++) stepBattle(g);
  assert(!g.events.some(e => e.kind === "strike"));
  stepBattle(g);
  assert.equal(g.time, 1910);
  assert(g.events.some(e => e.kind === "strike"));
  for (let n = 0; n < 59; n++) stepBattle(g);
  assert.equal(g.spawn, 1);
  stepBattle(g);
  assert.equal(g.time, 2510);
  assert.equal(g.spawn, 2);
});
