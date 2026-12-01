import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Scene, Vector3 } from "../vendor/three.module.min.js";
import { mage, monster, animateFigure } from "../js/figures.js";
import { danceFigure, DANCE_TITLES, DANCE_LOOP_SECONDS } from "../js/dance.js";
import { createEffects } from "../js/effects.js";
import { chantAt } from "../js/battle-labels.js";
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
  for (const [length, trunks, forks, arcs] of [[4,1,0,0],[12,1,0,0],[13,1,2,0],[24,1,2,0],
    [25,2,2,2],[40,2,2,2],[41,4,3,4],[60,4,3,4]]) {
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
      effects.update(g,2,low,false);
      assert.equal(scene.children.length,0);
    }
  }
});
