import test from "node:test";
import assert from "node:assert/strict";
import {
  spell,
  adventure,
  nextWave,
  tick,
  touches,
  waves,
} from "../js/battle.mjs";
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
for (const ids of [[0], [2, 3, 4], [2, 3, 6, 7, 8, 10]]) {
  test(
    "all ten waves via normal movement, " + spell(ids).length + " letters",
    () => {
      const g = adventure(spell(ids));
      nextWave(g);
      let steps = 0,
        firstHit = 0,
        firstMulti = 0;
      while (g.phase === "fight" && steps++ < 300000) {
        const time = (g.time + 10) / 1000,
          x = -3.5 + 3.5 * Math.cos(time),
          z = 3.5 * Math.sin(time);
        tick(g, (x - g.player.x) / 0.04, (z - g.player.z) / 0.04);
        if (g.events.some((e) => e.kind === "cast") && !firstHit) {
          firstHit = g.time;
          firstMulti = g.multi;
        }
        g.events.length = 0;
        if (g.phase === "between") nextWave(g);
      }
      assert.equal(firstHit, spell(ids).interval);
      if (firstHit === 30000) assert.equal(firstMulti, 3);
      assert.equal(g.phase, "won");
      assert.equal(g.wave, 10);
      assert(g.score <= 11600 && g.score >= 11100);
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
  assert.equal(g.charge, 13000);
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
});
