import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Vector3 } from "../vendor/three.module.min.js";
import { mage, monster, animateFigure } from "../js/figures.js";
import { danceFigure, DANCE_TITLES, DANCE_LOOP_SECONDS } from "../js/dance.js";
import { chantAt } from "../js/battle-labels.js";
import { spell } from "../js/battle.mjs";

test("the last glyph gets its own half second before each phrase changes", () => {
  const book = spell([0, 1]);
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
