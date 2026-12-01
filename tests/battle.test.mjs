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
  referenceTime,
  timePoints,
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
import { fixedRandom, steer } from "./support/replay.mjs";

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
        if (g.hp > oldHP) {
          assert.equal(g.hp, oldHP + 1);
          assert.equal(g.chantRate, 2);
        }
        g.events.length = 0;
        if (g.phase === "between") {
          const hpAtExit = g.hp;
          nextWave(g);
          assert.equal(g.hp, hpAtExit);
          recheck = true;
        }
      }
      assert.equal(firstHit, Math.max(1500, spell(ids).firstInterval));
      if (firstHit === 15000) assert.equal(firstMulti, 6);
      assert.equal(g.phase, "won");
      assert.equal(g.wave, 10);
      assert.equal(defeated.size, 82);
      const timing = timePoints(g.book, g.battleMs);
      assert.deepEqual(g.points, {kills: 10200, waves: 3000, clear: 500, time: timing});
      assert.equal(g.score, 13700 + timing - 10 * (g.damageTaken.contact + g.damageTaken.attack));
      assert(g.damageTaken.contact + g.damageTaken.attack >= 100 - g.hp);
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
  g.gate = null;
  g.spawnAt = 90000;
  for (let i = 0; i < 3900; i++) tick(g);
  assert.equal(g.charge, 6500);
  assert.equal(g.casts, 0);
  g.spawnAt = 0;
  for (let n = 0; n < 150; n++) tick(g);
  assert.equal(g.time, g.enemies[0].targetableAt - 10);
  assert.equal(g.casts, 0);
  assert.equal(g.charge, g.book.firstInterval);
  tick(g);
  assert.equal(g.casts, 1);
  assert.equal(g.charge, 0);
  g.phase = "between";
  g.charge = 4000;
  tick(g);
  nextWave(g);
  assert.equal(g.charge, 4000);
  g.gate = null;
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
    for (let n = 0; n < 100; n++) tick(g);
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
  for (let n = 0; n < 150; n++) tick(g);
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
  g.spawnAt = g.time;
  for (let n = 0; n <= 100; n++) tick(g);
  g.hp = 2;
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
  assert.equal(g.casts, 0);
  for (let n = 0; n < 100; n++) stepBattle(g);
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
  assert.equal(g.time, 1530);
});

test("idle casting leaves enemy travel, wind-up, impact and spawn on the battle clock", () => {
  const g = adventure(spell([2, 3, 4]), fixedRandom(8));
  nextWave(g);
  const entry = g.gate;
  for (let ms = 0; ms < 990; ms += 10) stepBattle(g);
  assert.equal(g.enemies.length, 0);
  stepBattle(g);
  const first = g.enemies[0];
  assert(Math.abs(Math.hypot(first.x - entry.x, first.z - entry.z) - types.P[5] * .01) < 1e-6);
  assert.equal(g.time, 1000);
  assert.equal(g.charge, 2000);
  for (let n = 0; n < 99; n++) stepBattle(g);
  assert.equal(first.warnings.length, 0);
  stepBattle(g);
  assert.equal(first.warnings[0].hit, 2900);
  for (let n = 0; n < 89; n++) stepBattle(g);
  assert(!g.events.some(e => e.kind === "strike"));
  stepBattle(g);
  assert(g.events.some(e => e.kind === "strike"));
  for (let n = 0; n < 59; n++) stepBattle(g);
  assert.equal(g.spawn, 1);
  stepBattle(g);
  assert.equal(g.time, 3500);
  assert.equal(g.spawn, 2);
});

test("standing heals per whole battle second and discards partial seconds on movement or wave change", () => {
  const g = adventure(spell([2, 3, 4]));
  nextWave(g);
  g.hp = 90;
  g.gate = null;
  g.spawnAt = 20000;
  const ticks = (n, dx = 0) => { for (let i = 0; i < n; i++) tick(g, dx); };
  ticks(99);
  assert.equal(g.hp, 90);
  ticks(1);
  assert.equal(g.hp, 91);
  ticks(90);
  assert.equal(g.hp, 91);
  ticks(1, 1);
  ticks(99);
  assert.equal(g.hp, 91);
  ticks(1);
  assert.equal(g.hp, 92);
  ticks(1000);
  assert.equal(g.hp, 100);
  ticks(76);
  g.phase = "between";
  const elapsed = g.battleMs;
  ticks(200);
  assert.equal(g.battleMs, elapsed);
  nextWave(g);
  assert.equal(g.stillMs, 0);
  assert.equal(g.battleMs, elapsed);
});

test("the gate reserves a fixed rim position and a full second even when the wave cap delays a slot", () => {
  const g = adventure(spell([2, 3, 4]));
  g.wave = 1;
  nextWave(g);
  const first = g.gate;
  assert(Math.abs(Math.hypot(first.x, first.z) - 8.45) < 1e-8);
  g.player = { x: first.x, z: first.z };
  for (let n = 0; n < 99; n++) tick(g);
  assert.equal(g.enemies.length, 0);
  assert.deepEqual(g.gate, first);
  tick(g);
  assert.equal(g.gate, null);
  assert.deepEqual([g.enemies[0].x, g.enemies[0].z], [first.x, first.z]);
  const enemy = g.enemies[0];
  g.enemies = Array.from({length:5}, (_, i) => ({ ...enemy, id: i + 1, x: 0, z: 0, warnAt: Infinity }));
  g.spawn = 5;
  g.time = 20000;
  tick(g);
  assert.equal(g.gate, null);
  g.enemies.pop();
  tick(g);
  const gate = g.gate;
  for (let n = 0; n < 99; n++) tick(g);
  assert.equal(g.spawn, 5);
  tick(g);
  assert.equal(g.spawn, 6);
  assert.equal(g.time - gate.opensAt, 1000);
  for (const wave of [5,10]) {
    const boss = adventure(spell([0]));
    boss.wave = wave - 1;
    nextWave(boss);
    tick(boss);
    assert.equal(boss.gate, null);
    assert.equal(boss.enemies.length, 1);
  }
});

test("every attainable length matches the perfect-area, no-hit reference on the real 10 ms clock", () => {
  const books = new Map();
  for (let mask = 1; mask < 4096; mask++) {
    const ids = Array.from({length:12}, (_, i) => i).filter(i => mask >> i & 1);
    try { const book = spell(ids); books.set(book.length, book); } catch {}
  }
  assert.equal(books.size, 56);
  assert(!books.has(6));
  for (const book of books.values()) {
    const g = adventure({...book, radius: Infinity}, fixedRandom(123));
    while (g.phase === "between") {
      nextWave(g);
      g.invuln = Infinity;
      while (g.phase === "fight" && g.battleMs < 400000) {
        tick(g);
        g.events.length = 0;
      }
    }
    assert.equal(g.phase, "won", String(book.length));
    assert.equal(g.battleMs, referenceTime(book));
    assert.equal(g.score, 16700);
    assert.equal(timePoints(book, 2 * g.battleMs), 1500);
    assert.equal(timePoints(book, g.battleMs - 10), 3000);
    g.damageTaken.contact = 108;
    g.damageTaken.attack = 12;
    assert.equal(g.hp, 100);
    assert.equal(g.score, 15500);
  }
  const retired = adventure(spell([0]));
  retired.damageTaken.attack = 8;
  assert.equal(retired.score, 0);
  assert.equal(retired.points.time, 0);
});

test("an emerging enemy is excluded from both aim and splash, bosses are immediately eligible", () => {
  const g = adventure(spell([2,3,6,7,8,10]));
  nextWave(g);
  while (g.spawn < 2) tick(g);
  const [older, fresh] = g.enemies;
  Object.assign(older, {x:1.5, z:0});
  Object.assign(fresh, {x:.6, z:0});
  g.charge = g.book.firstInterval;
  g.events.length = 0;
  tick(g);
  assert(g.events.find(e => e.kind === "cast").x > 1);
  assert.deepEqual(g.events.filter(e => e.kind === "damage").map(e => e.id), [older.id]);
  assert.equal(fresh.hp, types.P[0]);
  g.charge = g.book.interval;
  while (g.time < fresh.targetableAt - 10) tick(g);
  assert.equal(g.casts, 1);
  tick(g);
  assert.equal(g.casts, 2);
  assert(g.events.some(e => e.kind === "damage" && e.id === fresh.id));

  for (const wave of [5,10]) {
    const boss = adventure(spell([0]));
    boss.wave = wave - 1;
    nextWave(boss);
    boss.charge = boss.book.firstInterval;
    tick(boss);
    assert.equal(boss.casts, 1);
    assert.equal(boss.enemies[0].targetableAt, boss.time);
  }
});
