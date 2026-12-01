// Print one reproducible comparison for each spell that can be assembled.
import { spell, phrases, adventure, nextWave, tick, referenceTime, types } from "../js/battle.mjs";
import { fixedRandom, steer } from "../tests/support/replay.mjs";

const books = new Map();
for (let mask = 1; mask < 2 ** phrases.length; mask++) {
  const ids = phrases.flatMap((_, i) => mask & (1 << i) ? [i] : []);
  if (ids.length > 6 || ids.reduce((n, i) => n + Array.from(phrases[i]).length, 0) > 60) continue;
  const book = spell(ids);
  books.set(book.length, book);
}
for (const [length, book] of [...books].sort(([a], [b]) => a - b)) {
  const g = adventure(book, fixedRandom(123));
  nextWave(g);
  let direction, recheck = true;
  while (g.phase === "fight" && g.battleMs < 3000000) {
    if (recheck || g.time % 250 === 0) direction = steer(g);
    const before = g.spawn;
    tick(g, ...direction);
    recheck = before !== g.spawn || g.events.some(e => e.kind === "warn");
    g.events.length = 0;
    if (g.phase === "between") { nextWave(g); recheck = true; }
  }
  const trial = g.phase === "won" ? (g.battleMs / 1000).toFixed(2) : 'W' + g.wave + ' 敗退';
  const hits = type => Math.ceil(types[type][0] / book.damage);
  console.log('| ' + [length, book.interval / 1000, book.damage, hits('M')+' / '+hits('Z'),
    (referenceTime(book) / 1000).toFixed(2), trial, g.damageTaken.contact + g.damageTaken.attack, g.score].join(' | ') + ' |');
}
