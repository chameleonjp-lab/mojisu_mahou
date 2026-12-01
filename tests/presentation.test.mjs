import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Scene, Vector3 } from "../vendor/three.module.min.js";
import { mage, monster, animateFigure, poseResultMage } from "../js/figures.js";
import { danceFigure, DANCE_TITLES, DANCE_LOOP_SECONDS } from "../js/dance.js";
import { createEffects } from "../js/effects.js";
import { chantAt } from "../js/battle-labels.js";
import { scoreHonor, honorThresholds } from "../js/honors.js";
import { locales } from "../js/i18n.js";
import { createMageProtection, roofImpactPixels } from "../js/world.js";
import { spell } from "../js/battle.mjs";

test("the last glyph gets its own half second before each phrase changes", () => {
  const book = spell([0, 1]);
  assert.deepEqual(chantAt(book, 1000, book.firstInterval), {line:1, text:"闇"});
  for (const [ms, line, text] of [[0,0,"火"], [499,0,"火"], [500,0,"火の"],
    [1500,0,"火の粉よ"], [1999,0,"火の粉よ"], [2000,1,"闇"], [4000,1,"闇を照らせ"]]) {
    assert.deepEqual(chantAt(book, ms), {line, text});
  }
});

test("seven solid figures, ten distinct poses, and a continuous return to the opening pose", () => {
  const hero = mage(), size = new Vector3();
  for (const model of [hero, ...["P","F","S","B","M","Z"].map(monster)]) {
    new Box3().setFromObject(model, true).getSize(size);
    assert(size.z > .3*size.x && size.y > .4);
  }
  assert.equal(DANCE_TITLES.length, 10);
  const tip = hero.getObjectByName("spell-origin"), probe = new Vector3();
  const positions = new Set();
  const period = DANCE_LOOP_SECONDS / 10;
  for (let i = 0; i < 10; i++) {
    assert.equal(danceFigure(hero,(i+.41)*period), i);
    positions.add(tip.getWorldPosition(probe).toArray().map(n=>n.toFixed(2)).join("/"));
  }
  assert.equal(positions.size, 10);
  danceFigure(hero, DANCE_LOOP_SECONDS - .00001);
  const tail = tip.getWorldPosition(new Vector3());
  assert.equal(danceFigure(hero, 0), 0);
  assert(tail.distanceTo(tip.getWorldPosition(probe)) < .001);
});

test("each face is attached to the head and a hit takes priority over a cast", () => {
  const hero = mage();
  const poses = [[{}, "idle"], [{movement:1},"travel"], [{cast:.9},"cast"], [{cast:1,hurt:.8},"hurt"]];
  const faces = ["idle","travel","cast","hurt"];
  for (const [state, expected] of poses) {
    animateFigure(hero,state);
    const visible = faces.filter(key => hero.userData.joints.head.getObjectByName("face-"+key).visible);
    assert.deepEqual(visible,[expected]);
  }
});

test("blue lightning tiers hit the centre immediately and keep their silhouette on low graphics", () => {
  let previousWidth = 0;
  for (const [length, trunks, forks, arcs] of [[4,2,1,2],[10,2,1,2],[11,4,2,4],[20,4,2,4],
    [21,6,3,6],[30,6,3,6],[31,9,4,8],[40,9,4,8],[41,12,5,10],[50,12,5,10],[51,16,6,12],[60,16,6,12]]) {
    for (const low of [false,true]) {
      const scene = new Scene(), effects = createEffects(scene);
      const r = Math.sqrt(length/Math.PI);
      const g = {book:{length},events:[{kind:"cast",x:2,z:-3,r,from:{x:0,z:1}}]};
      effects.update(g,0,low,false);
      const root = scene.children[0];
      const bolts = root.children.filter(o => o.name === "thunderbolt");
      assert.deepEqual(root.position.toArray(),[2,0,-3]);
      assert.equal(bolts.length,trunks);
      assert.equal(root.children.filter(o => o.name === "lightning-fork").length,forks);
      assert.equal(root.children.filter(o => o.name === "ground-arc").length,low ? Math.ceil(arcs/2) : arcs);
      const path = bolts[0].geometry.attributes.position, last = path.count-1;
      assert(path.getY(0) > 4 && path.getY(last) < .12);
      assert.equal(path.getX(last),0); assert.equal(path.getZ(last),0);
      const uniforms = bolts[0].material.uniforms;
      if (!low) {
        assert(uniforms.width.value > previousWidth);
        previousWidth = uniforms.width.value;
      }
      assert.equal(uniforms.head.value,1);
      assert(uniforms.color.value.b > uniforms.color.value.g && uniforms.color.value.g > uniforms.color.value.r);
      g.events.length = 0;
      effects.update(g,.3,low,true);
      for (const bolt of bolts) {
        assert(bolt.visible);
        assert(bolt.material.uniforms.opacity.value <= .66);
        const positions = bolt.geometry.attributes.position;
        const k = positions.count-1;
        assert(Math.hypot(positions.getX(k),positions.getZ(k)) <= r);
      }
      const landings = bolts.map(bolt => {
        const p = bolt.geometry.attributes.position, i = p.count - 1;
        return Math.hypot(p.getX(i),p.getZ(i));
      });
      assert(Math.max(...landings) > .89 * r);
      if (length > 30) assert(landings.some(distance => distance > 0 && distance < r * .5));
      effects.update(g,2,low,false);
      assert.equal(scene.children.length,0);
    }
  }
});

test("the roof impact has four bounded strengths and settles within 240 ms", () => {
  for (const [length, peak] of [[24,0],[25,.85],[34,.85],[35,1.7],[44,1.7],[45,2.55],[54,2.55],[55,3.4],[60,3.4]]) {
    assert(Math.abs(roofImpactPixels(length,0) - peak) < 1e-8);
    for (let i = 0; i < 24; i++) assert(Math.abs(roofImpactPixels(length,i/100)) <= peak + 1e-8);
    assert.equal(roofImpactPixels(length,.24),0);
    assert.equal(roofImpactPixels(length,Infinity),0);
  }
});

test("the result mage raises both hands to celebrate and bows after a loss", () => {
  const model = mage(), j = model.userData.joints;
  const height = joint => joint.getWorldPosition(new Vector3()).y;
  poseResultMage(model,"won");
  assert(j["face-cheer"].visible);
  assert(height(j.staff) > height(j["casting-arm"]));
  assert(j.staff.getWorldPosition(new Vector3()).x > .52);
  assert(height(j["book-elbow"]) > height(j["book-arm"]));
  assert(j.head.rotation.x < 0);
  poseResultMage(model,"lost");
  assert(!j["face-cheer"].visible && j["face-hurt"].visible);
  assert(height(j.staff) < height(j["casting-arm"]));
  assert(j.head.rotation.x > .3 && j.spine.rotation.x > .3);
  poseResultMage(model,"retired");
  assert.equal(j.spine.rotation.x,0);
});

test("all 50 score bands have distinct titles in each supported language", () => {
  assert.equal(honorThresholds.length, 50);
  assert.equal(honorThresholds[0], 0);
  assert.equal(scoreHonor(1270, "ja"), "青雷の書記");
  for (const locale of locales) {
    const titles = honorThresholds.map((minimum, i) => {
      const title = scoreHonor(minimum, locale);
      assert(title?.trim());
      assert.equal(scoreHonor((honorThresholds[i+1] ?? 16701) - 1, locale), title);
      return title;
    });
    assert.equal(new Set(titles).size, 50);
    if (locale !== "ja") assert.notEqual(titles[0], scoreHonor(0, "ja"));
  }
});

test("the battle mage pulses between translucent finishes and restores every shared material", () => {
  const hero = mage(), original = new Map();
  hero.traverse(mesh => { if (mesh.isMesh) original.set(mesh, mesh.material); });
  const setProtection = createMageProtection(hero);
  const first = original.keys().next().value;
  setProtection(800, false);
  const dim = first.material.opacity;
  setProtection(600, false);
  assert(dim > 0 && first.material.opacity > dim && first.material.opacity < 1);
  for (const [mesh, shared] of original) {
    assert(mesh.material.transparent);
    assert.notEqual(mesh.material, shared);
    assert.equal(shared.opacity, 1);
    assert.equal(shared.transparent, false);
  }
  setProtection(300, true);
  const still = first.material.opacity;
  setProtection(100, true);
  assert.equal(first.material.opacity, still);
  setProtection(0, false);
  for (const [mesh, shared] of original) assert.equal(mesh.material, shared);
});
