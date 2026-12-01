import { types, touches } from "../../js/battle.mjs";

export function fixedRandom(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

// A player following the rim can turn when an enemy arrives or a floor mark
// appears. Try walking directions using only the enemies and tells visible
// now. The simulation below still advances exclusively through tick().
export function steer(g) {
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
