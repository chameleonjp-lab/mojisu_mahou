const assert = require("node:assert/strict");

// Use the shipped arena, camera, actors and label renderer. Start at the
// affected wave here so UI coverage does not need a second ten-wave replay.
module.exports = async function checkBattleView(page, base) {
  await page.goto(base);
  await page.locator('[data-do="choose"]').waitFor();
  await page.evaluate(async () => {
    const { makeWorld } = await import("./js/world.js");
    const { createBattleLabels } = await import("./js/battle-labels.js");
    const battle = await import("./js/battle.mjs");
    const arena = document.querySelector("#arena"), canvas = arena.querySelector("canvas");
    document.querySelector("#app").hidden = true;
    arena.hidden = false;
    const world = makeWorld(canvas), labels = createBattleLabels(arena);
    window.checkFraming = () => {
      const g = battle.adventure(battle.spell([0]));
      battle.nextWave(g);
      const paint = () => {
        world.render(g, 1/60, [0,0], true, true);
        return [world.project(-6,0,4), world.project(6,0,-4), world.project(0,3,0)];
      };
      const samples = [paint()];
      g.player = {x:8, z:2};
      g.gate.x = -8;
      g.events.push({kind:"cast", x:-8,z:0,r:2,from:{...g.player},length:4});
      samples.push(paint());
      world.reset();
      g.wave = 9; g.phase = "between";
      battle.nextWave(g); battle.tick(g);
      g.enemies[0].x = 8; g.enemies[0].z = -3;
      g.player = {x:-8,z:0};
      samples.push(paint());
      return samples;
    };
    window.viewWave = wave => {
      world.reset();
      labels.reset();
      const g = battle.adventure(battle.spell([2,3,4]));
      g.wave = wave - 1;
      battle.nextWave(g);
      const paint = () => {
        world.render(g, 1/60, [0,0], true, true);
        labels.render(g, world, 1/60);
      };
      if (g.gate) {
        paint();
        const p = world.project(g.gate.x, 1.08, g.gate.z);
        const ctx = document.createElement("canvas").getContext("2d");
        ctx.canvas.width = canvas.clientWidth;
        ctx.canvas.height = canvas.clientHeight;
        ctx.drawImage(canvas, 0, 0, ctx.canvas.width, ctx.canvas.height);
        const data = ctx.getImageData(Math.round(p.x)-35, Math.round(p.y)-35, 70, 70).data;
        let violet = 0;
        for (let i=0; i<data.length; i+=4) {
          if (data[i] > 170 && data[i+2] > 210 && data[i+2] > data[i+1]+42) violet++;
        }
        return { violet, active: g.enemies.length };
      }
      for (let i=0; i<168; i++) battle.tick(g);
      g.enemies[1].hp -= 42;
      // Bring the two heads next to one another to exercise label stacking.
      g.enemies[1].x = g.enemies[0].x + .1;
      g.enemies[1].z = g.enemies[0].z;
      paint();
      const bars = Array.from(arena.querySelectorAll(".boss-hp"));
      const hp = bars.map(b => [b.getAttribute("aria-valuenow"), b.getAttribute("aria-valuemax")]);
      const rects = bars.map(b => b.getBoundingClientRect());
      const inView = rects.every(r => r.left >= 0 && r.top >= 0 && r.right <= arena.clientWidth && r.bottom <= arena.clientHeight);
      g.enemies.shift();
      paint();
      return {hp, inView, separated: rects[0].top >= rects[1].bottom || rects[1].top >= rects[0].bottom,
        survivor: arena.querySelector(".boss-hp").getAttribute("aria-label"), count: arena.querySelectorAll(".boss-hp").length};
    };
  });
  let previous;
  for (const size of [{ width:402, height:700 }, { width:874, height:402 }, {width:820,height:1180}, {width:1280,height:800}]) {
    await page.setViewportSize(size);
    const [before, cast, boss] = await page.evaluate(() => window.checkFraming());
    assert.deepEqual(cast, before, "walking and casting must keep the camera fixed");
    assert.deepEqual(boss, before, "switching from a gate to a boss must keep the camera fixed");
    if (previous) assert.notDeepEqual(before, previous, "a viewport resize must reframe the arena");
    previous = before;
    const gate = await page.evaluate(() => window.viewWave(1));
    assert(gate.violet > 8, 'the gate rim must be visible on the canvas');
    assert.equal(gate.active, 0);
    for (const [wave, max] of [[5,600], [10,840]]) {
      const view = await page.evaluate(w => window.viewWave(w), wave);
      assert.deepEqual(view, {hp:[[String(max),String(max)],[String(max-42),String(max)]],
        inView:true, separated:true, survivor:"BOSS 2 HP", count:1});
    }
  }
};
