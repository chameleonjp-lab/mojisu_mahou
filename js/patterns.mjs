// A footprint is in world metres. Angles turn from +z toward +x. Its delay
// includes the full warning and is measured from when the formation is shown.
const degrees = (n) => (n * Math.PI) / 180;
const bearing = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
function offset(p, angle, distance) {
  return {
    x: p.x + Math.sin(angle) * distance,
    z: p.z + Math.cos(angle) * distance,
  };
}
const circle = (p, r, delay) => ({
  shape: "circle",
  x: p.x,
  z: p.z,
  angle: 0,
  r,
  delay,
});
const ring = (p, inner, r, delay) => ({
  ...circle(p, r, delay),
  shape: "ring",
  inner,
});
const ray = (p, angle, r, width, delay) => ({
  shape: "line",
  x: p.x,
  z: p.z,
  angle,
  r,
  width,
  delay,
});
const stripe = (center, angle, length, width, delay) =>
  ray(offset(center, angle, -length / 2), angle, length, width, delay);
const fan = (p, angle, r, halfDegrees, delay) => ({
  shape: "fan",
  x: p.x,
  z: p.z,
  angle,
  r,
  half: degrees(halfDegrees),
  delay,
});

// Split the space into randomly rotated sectors so drops are scattered and
// still legible. Reflect off the rim if a proposed landing is off the roof.
function scattered(p, count, reach, random) {
  const rotation = random() * 2 * Math.PI;
  return Array.from({ length: count }, (_, i) => {
    const angle = rotation + ((i + random() * 0.55) * Math.PI * 2) / count;
    const distance = 2.5 + random() * reach;
    const site = offset(p, angle, distance);
    if (Math.hypot(site.x, site.z) <= 8.7) return site;
    const reflected = offset(p, angle, -distance);
    const scale = Math.min(1, 8.7 / Math.hypot(reflected.x, reflected.z));
    return { x: reflected.x * scale, z: reflected.z * scale };
  });
}

const patterns = {
  "ink-peck": ["quick", (e, p) => [circle(p, 1.05, 900)]],
  "ember-lane": ["beam", (e, p, angle) => [ray(e, angle, 8, 0.7, 1050)]],
  "stone-cleave": ["sweep", (e, p, angle) => [fan(e, angle, 4.5, 22.5, 1200)]],
  "dusk-orb": ["fall", (e, p) => [circle(p, 1.45, 1100)]],

  // The keepers use their bells to send a thrust, a broad swing, two growing
  // ripples, crossed strokes, then a chord that drops in three places.
  "bell-lance": ["quick", (e, p, angle) => [ray(e, angle, 9, 0.48, 740)]],
  "bronze-sweep": ["sweep", (e, p, angle) => [fan(e, angle, 5.7, 58, 1360)]],
  "echo-rings": [
    "pulse",
    (e) => [ring(e, 1.3, 2.65, 940), ring(e, 3.1, 4.65, 1580)],
  ],
  "cross-chime": [
    "beam",
    (e, p, angle) => [
      stripe(p, angle + Math.PI / 4, 10, 0.5, 1080),
      stripe(p, angle - Math.PI / 4, 10, 0.5, 1080),
    ],
  ],
  "falling-bells": [
    "fall",
    (e, p, angle, random) =>
      [p, ...scattered(p, 2, 2.2, random)].map((site, i) =>
        circle(site, 1.4, 1540 + 320 * i),
      ),
  ],

  // The priests take turns. Each figure changes either the safe space or
  // when that space moves, while all of its impacts are visible up front.
  "night-needle": [
    "quick",
    (e, p, angle) => [
      ray(e, angle, 11, 0.45, 680),
      ray(
        offset(p, angle + Math.PI / 2, 3.3),
        angle - Math.PI / 2,
        6.6,
        0.45,
        1080,
      ),
    ],
  ],
  "eclipse-halo": [
    "pulse",
    (e, p) => [ring(p, 3.8, 5.25, 960), ring(p, 1.35, 2.75, 1580)],
  ],
  "comet-rain": [
    "fall",
    (e, p, angle, random) => {
      const sites = scattered(p, 4, 3.4, random);
      return [
        circle(p, 1.3, 1200),
        ...sites.map((site, i) => circle(site, 1.4, i % 2 ? 1810 : 1200)),
      ];
    },
  ],
  "slow-moon": ["fall", (e, p) => [circle(p, 3.2, 2380)]],
  "split-fan": [
    "sweep",
    (e, p, angle) =>
      [-36, 36].map((turn) => fan(e, angle + degrees(turn), 8, 24, 1140)),
  ],
  "star-lattice": [
    "beam",
    (e, p, angle) =>
      [-2.8, 0, 2.8].map((lane) =>
        stripe(offset(p, angle + Math.PI / 2, lane), angle, 13, 0.44, 1250),
      ),
  ],
  "orbit-seals": [
    "orbit",
    (e, p, angle) =>
      Array.from({ length: 5 }, (_, i) =>
        circle(
          offset(p, angle + (i * Math.PI * 2) / 5, 2.65),
          1.25,
          900 + i * 230,
        ),
      ),
  ],
  "spiral-rays": [
    "sweep",
    (e, p, angle) =>
      [-40, 0, 40].map((turn, i) =>
        fan(e, angle + degrees(turn), 8.2, 17, 880 + i * 360),
      ),
  ],
  "tidal-gate": [
    "beam",
    (e, p, angle) =>
      [-2.4, 0, 2.4].map((lane, i) =>
        stripe(
          offset(p, angle, lane),
          angle + Math.PI / 2,
          14,
          0.82,
          970 + i * 370,
        ),
      ),
  ],
  totality: [
    "eclipse",
    (e, p) => [circle(p, 1.85, 970), ring(p, 2.7, 5.4, 1960)],
  ],
};
export const normalPatterns = {
  P: "ink-peck",
  F: "ember-lane",
  S: "stone-cleave",
  B: "dusk-orb",
};
export const bossPatterns = {
  M: [
    "bell-lance",
    "bronze-sweep",
    "echo-rings",
    "cross-chime",
    "falling-bells",
  ],
  Z: [
    "night-needle",
    "eclipse-halo",
    "comet-rain",
    "slow-moon",
    "split-fan",
    "star-lattice",
    "orbit-seals",
    "spiral-rays",
    "tidal-gate",
    "totality",
  ],
};
export function planAttack(pattern, e, p, now, random) {
  const [style, make] = patterns[pattern];
  return make(e, p, bearing(e, p), random).map(({ delay, ...zone }, index) => ({
    ...zone,
    key: `${e.id}/${now}/${index}`,
    id: e.id,
    type: e.type,
    pattern,
    style,
    hit: now + delay,
    duration: delay,
  }));
}

const playerRadius = 0.3;
export function touches(w, p) {
  const dx = p.x - w.x,
    dz = p.z - w.z;
  const d = Math.hypot(dx, dz);
  if (d > w.r + playerRadius && w.shape !== "line") return false;
  if (w.shape === "circle") return true;
  if (w.shape === "ring") return d >= w.inner - playerRadius;
  const along = dx * Math.sin(w.angle) + dz * Math.cos(w.angle);
  const side = Math.abs(dx * Math.cos(w.angle) - dz * Math.sin(w.angle));
  if (w.shape === "line") {
    return (
      Math.hypot(
        Math.max(0, -along, along - w.r),
        Math.max(0, side - (w.width ?? 0.7)),
      ) <= playerRadius
    );
  }
  if (along >= 0 && side <= along * Math.tan(w.half)) return true;
  const edge = Math.min(
    w.r,
    Math.max(0, along * Math.cos(w.half) + side * Math.sin(w.half)),
  );
  return (
    Math.hypot(
      along - edge * Math.cos(w.half),
      side - edge * Math.sin(w.half),
    ) <= playerRadius
  );
}
