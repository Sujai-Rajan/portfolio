// A small furnished home made of boxes, cylinders and balls. The robot's sensors
// are ray cast against it, and it is also what the robot's camera picture shows.

export const ROOM = { x0: -7, x1: 7, z0: -4.6, z1: 4.6, h: 2.3 };

const solids = [];
export const things = []; // what the robot can name

function box(x, z, w, d, y0, y1, color, extra = {}) {
  solids.push({ kind: 'box', min: [x - w / 2, y0, z - d / 2], max: [x + w / 2, y1, z + d / 2], color, ...extra });
}
function rod(x, z, r, y0, y1, color, extra = {}) {
  solids.push({ kind: 'rod', x, z, r, y0, y1, color, ...extra });
}
function ball(x, y, z, r, color, extra = {}) {
  solids.push({ kind: 'ball', x, y, z, r, color, ...extra });
}
function thing(name, x, z, w, d, y0, y1) {
  things.push({ name, min: [x - w / 2, y0, z - d / 2], max: [x + w / 2, y1, z + d / 2], at: [x, (y0 + y1) / 2, z] });
}

const WALL = 0xe4ded2;
const WHITE = 0xe9e7e2;
const TEAL = 0x5d7468; // the sofa
const PINE = 0xb98a56;
const DARKWOOD = 0x6b4a33;
const STEEL = 0xc3c6c8;
const BLACK = 0x17181a;
const wall = (x, z, w, d, extra) => box(x, z, w, d, 0, ROOM.h, WALL, { wall: true, tex: 'plaster', ...extra });
// outer walls. The near one is left out of the drawing so you can see in.
wall(0, ROOM.z0 - 0.06, 14.24, 0.12);
wall(0, ROOM.z1 + 0.06, 14.24, 0.12, { cutaway: true });
wall(ROOM.x0 - 0.06, 0, 0.12, 9.2);
wall(ROOM.x1 + 0.06, 0, 0.12, 9.2);
// living room | kitchen, with a doorway
wall(0.6, -3.6, 0.12, 2);
wall(0.6, -0.35, 0.12, 1.9);
// kitchen | study, with a doorway
wall(1.5, 0.66, 1.9, 0.12);
wall(5.45, 0.66, 3.1, 0.12);
// skirting along the walls you can see
box(-3.2, ROOM.z0 + 0.008, 7.5, 0.016, 0, 0.09, WHITE);
box(ROOM.x0 + 0.008, 0, 0.016, 9.2, 0, 0.09, WHITE);
box(ROOM.x1 - 0.008, 0, 0.016, 9.2, 0, 0.09, WHITE);

// living room
box(-3.85, -2.75, 3, 2.3, 0, 0.012, 0xb9a98c, { tex: 'cloth', rug: true });
box(-3.9, -4.05, 2.3, 0.88, 0.1, 0.3, TEAL, { tex: 'cloth', round: 0.04 });
box(-4.36, -4, 0.9, 0.8, 0.3, 0.47, TEAL, { tex: 'cloth', round: 0.06 });
box(-3.44, -4, 0.9, 0.8, 0.3, 0.47, TEAL, { tex: 'cloth', round: 0.06 });
box(-4.36, -4.34, 0.9, 0.22, 0.42, 0.88, TEAL, { tex: 'cloth', round: 0.08 });
box(-3.44, -4.34, 0.9, 0.22, 0.42, 0.88, TEAL, { tex: 'cloth', round: 0.08 });
box(-4.94, -4.05, 0.24, 0.9, 0.1, 0.62, TEAL, { tex: 'cloth', round: 0.07 });
box(-2.86, -4.05, 0.24, 0.9, 0.1, 0.62, TEAL, { tex: 'cloth', round: 0.07 });
box(-4.6, -4.14, 0.42, 0.16, 0.47, 0.84, 0xd0803f, { tex: 'cloth', round: 0.07 });
box(-3.2, -4.14, 0.42, 0.16, 0.47, 0.84, 0xe6dcc6, { tex: 'cloth', round: 0.07 });
thing('sofa', -3.9, -4.05, 2.3, 0.95, 0.1, 0.9);
box(-3.9, -2.35, 1.2, 0.62, 0.36, 0.41, PINE, { tex: 'oak', round: 0.012 });
box(-3.9, -2.35, 1, 0.46, 0.14, 0.16, PINE, { tex: 'oak' });
for (const [x, z] of [[-4.43, -2.59], [-3.37, -2.59], [-4.43, -2.11], [-3.37, -2.11]]) rod(x, z, 0.026, 0, 0.36, DARKWOOD);
thing('table', -3.9, -2.35, 1.2, 0.62, 0, 0.44);
rod(-3.65, -2.3, 0.045, 0.41, 0.52, 0xe8e4da);
box(-4.2, -2.4, 0.3, 0.22, 0.41, 0.435, 0x8f3d2c);
box(-4.18, -2.41, 0.25, 0.18, 0.435, 0.455, 0xd9cfb8);
// a low cabinet with the TV over it
box(-6.72, -1.9, 0.42, 1.7, 0.08, 0.5, DARKWOOD, { tex: 'oak', round: 0.01 });
for (const z of [-2.33, -1.9, -1.47]) box(-6.505, z, 0.012, 0.012, 0.1, 0.48, 0x2c1e14);
box(-6.8, -1.9, 0.05, 1.35, 0.62, 1.38, BLACK, { gloss: true });
box(-6.72, -1.9, 0.1, 0.4, 0.5, 0.6, BLACK);
thing('TV', -6.8, -1.9, 0.08, 1.35, 0.6, 1.4);
rod(-6.35, -4.05, 0.19, 0, 0.36, 0xa9553a);
rod(-6.35, -4.05, 0.03, 0.34, 0.8, 0x5b4632);
ball(-6.35, 0.86, -4.05, 0.36, 0x4d7a3c, { leaf: true });
ball(-6.2, 1.16, -3.95, 0.28, 0x5c8c46, { leaf: true });
ball(-6.52, 1.2, -4.15, 0.24, 0x3f6b34, { leaf: true });
thing('plant', -6.36, -4.05, 0.72, 0.72, 0, 1.42);
rod(-1.35, -4.2, 0.15, 0, 0.025, BLACK);
rod(-1.35, -4.2, 0.014, 0.025, 1.4, BLACK);
rod(-1.35, -4.2, 0.19, 1.35, 1.62, 0xf6e3bd, { glow: true });
thing('lamp', -1.35, -4.2, 0.4, 0.4, 0, 1.63);
// pictures over the sofa, and a window
for (const [x, w, c] of [[-4.5, 0.62, 0xb96a3d], [-3.7, 0.62, 0x6f8468], [-2.9, 0.62, 0xd8b36a]]) {
  box(x, ROOM.z0 + 0.018, w, 0.036, 1.22, 1.98, 0x2a2623);
  box(x, ROOM.z0 + 0.038, w - 0.07, 0.006, 1.255, 1.945, 0xf0ece2);
  box(x, ROOM.z0 + 0.043, w - 0.24, 0.006, 1.36, 1.84, c, { art: true });
}
for (const z of [0.3]) {
  box(ROOM.x0 + 0.015, z, 0.03, 1.7, 0.85, 2.05, WHITE);
  box(ROOM.x0 + 0.032, z - 0.41, 0.006, 0.76, 0.9, 2, 0x3a4652, { pane: true });
  box(ROOM.x0 + 0.032, z + 0.41, 0.006, 0.76, 0.9, 2, 0x3a4652, { pane: true });
}
box(ROOM.x0 + 0.08, -0.72, 0.09, 0.34, 0.04, 2.15, 0xcfc4ad, { tex: 'cloth', round: 0.04 });
box(ROOM.x0 + 0.08, 1.24, 0.09, 0.2, 0.04, 2.15, 0xcfc4ad, { tex: 'cloth', round: 0.04 });

// kitchen
box(3.4, -4.28, 3.6, 0.6, 0.1, 0.87, 0x6f7a6b);
box(3.4, -4.27, 3.64, 0.64, 0.87, 0.91, 0xd9d4ca, { tex: 'concrete', gloss: true });
box(3.4, -4.31, 3.56, 0.5, 0, 0.1, BLACK);
for (let i = 0; i < 5; i++) {
  const x = 1.96 + i * 0.72;
  box(x, -3.974, 0.69, 0.016, 0.12, 0.85, 0x7d8978, { round: 0.004 });
  box(x, -3.955, 0.26, 0.02, 0.76, 0.775, STEEL, { gloss: true });
}
box(3.4, -4.43, 3.6, 0.34, 1.45, 2.12, 0x6f7a6b);
for (let i = 0; i < 5; i++) box(1.96 + i * 0.72, -4.254, 0.69, 0.016, 1.47, 2.1, 0x7d8978, { round: 0.004 });
box(3.4, ROOM.z0 + 0.006, 3.6, 0.012, 0.91, 1.45, 0xe9e4d8, { gloss: true });
thing('counter', 3.4, -4.28, 3.6, 0.62, 0, 0.92);
rod(2.4, -4.25, 0.1, 0.91, 1.1, STEEL, { gloss: true });
rod(3.3, -4.42, 0.014, 0.91, 1.22, STEEL, { gloss: true });
box(3.3, -4.33, 0.024, 0.2, 1.2, 1.225, STEEL, { gloss: true });
box(4.5, -4.36, 0.3, 0.24, 0.91, 1.1, 0xa3432c, { round: 0.03, gloss: true });
box(6.55, -4.2, 0.8, 0.76, 0.03, 1.8, STEEL, { round: 0.015, gloss: true });
box(6.55, -3.815, 0.8, 0.012, 1.14, 1.15, 0x55585a);
box(6.24, -3.79, 0.024, 0.03, 1.22, 1.62, 0x8b8f91, { gloss: true });
box(6.24, -3.79, 0.024, 0.03, 0.66, 1.06, 0x8b8f91, { gloss: true });
thing('fridge', 6.55, -4.2, 0.8, 0.76, 0, 1.8);
box(4.1, -1.65, 1.7, 0.95, 0.71, 0.755, PINE, { tex: 'oak', round: 0.012 });
for (const [x, z] of [[3.35, -2.02], [4.85, -2.02], [3.35, -1.28], [4.85, -1.28]]) rod(x, z, 0.032, 0, 0.71, DARKWOOD);
thing('table', 4.1, -1.65, 1.7, 0.95, 0, 0.78);
rod(4.4, -1.72, 0.05, 0.755, 0.94, 0xf0ede6);
rod(3.8, -1.55, 0.14, 0.755, 0.83, 0xc9692f);
function chair(x, z, bx, bz) {
  box(x, z, 0.42, 0.42, 0.43, 0.47, 0xa8733f, { tex: 'oak', round: 0.012 });
  box(x + bx * 0.19, z + bz * 0.19, bx ? 0.026 : 0.42, bz ? 0.026 : 0.42, 0.72, 0.9, 0xa8733f, { tex: 'oak', round: 0.01 });
  for (const i of [-1, 1]) rod(x + bx * 0.19 + (bx ? 0 : i * 0.16), z + bz * 0.19 + (bz ? 0 : i * 0.16), 0.013, 0.47, 0.74, BLACK);
  for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) rod(x + i * 0.18, z + j * 0.18, 0.015, 0, 0.43, BLACK);
  thing('chair', x, z, 0.44, 0.44, 0, 0.92);
}
chair(3.6, -2.55, 0, -1);
chair(4.6, -2.55, 0, -1);
chair(3.65, -0.72, 0, 1);
chair(4.7, -0.78, 0, 1);

// study and hall
box(5.7, 4.15, 1.6, 0.7, 0.71, 0.75, PINE, { tex: 'oak', round: 0.01 });
box(4.98, 4.15, 0.04, 0.62, 0, 0.71, BLACK);
box(6.42, 4.15, 0.04, 0.62, 0, 0.71, BLACK);
box(5.7, 4.3, 0.75, 0.035, 0.88, 1.31, BLACK, { gloss: true, round: 0.01 });
rod(5.7, 4.32, 0.02, 0.75, 0.9, STEEL);
box(5.7, 4.3, 0.24, 0.18, 0.75, 0.765, STEEL);
box(5.66, 4, 0.42, 0.13, 0.75, 0.77, 0xd8d5cf, { round: 0.006 });
thing('desk', 5.7, 4.15, 1.6, 0.7, 0, 0.77);
thing('monitor', 5.7, 4.3, 0.75, 0.06, 0.86, 1.32);
chair(5.6, 3.35, 0, -1);
for (let i = 0; i < 5; i++) box(-6.8, 2.3, 0.36, 1.7, 0.04 + i * 0.42, 0.07 + i * 0.42, 0x9a6d43, { tex: 'oak' });
box(-6.8, 1.44, 0.36, 0.035, 0, 1.8, 0x9a6d43, { tex: 'oak' });
box(-6.8, 3.16, 0.36, 0.035, 0, 1.8, 0x9a6d43, { tex: 'oak' });
box(-6.965, 2.3, 0.02, 1.7, 0, 1.8, 0x7a5434, { tex: 'oak' });
{
  // rows of books, with gaps
  let n = 5;
  const next = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const spines = [0x9c3f2b, 0xd9c9a4, 0x3d4a40, 0xc98a3a, 0x2f2c2a, 0x7a5a48, 0xe4dfd3, 0x5b6f5a];
  for (let row = 0; row < 4; row++) {
    for (let z = 1.5; z < 3.08;) {
      const w = 0.028 + next() * 0.04;
      if (next() < 0.1) z += 0.1 + next() * 0.16;
      if (z + w > 3.12) break;
      box(-6.8 - next() * 0.03, z + w / 2, 0.2, w * 0.94, 0.07 + row * 0.42, 0.27 + row * 0.42 + next() * 0.11, spines[(next() * 8) | 0]);
      z += w;
    }
  }
}
thing('bookshelf', -6.8, 2.3, 0.36, 1.76, 0, 1.8);
box(-2.6, 3.95, 0.55, 0.45, 0, 0.42, 0xffffff, { tex: 'card' });
box(-2.6, 3.95, 0.07, 0.454, 0, 0.423, 0xd9c08f);
box(-2.5, 3.98, 0.36, 0.32, 0.42, 0.7, 0xffffff, { tex: 'card' });
box(-2.5, 3.98, 0.06, 0.324, 0.42, 0.703, 0xd9c08f);
thing('boxes', -2.58, 3.95, 0.56, 0.46, 0, 0.7);
rod(1.5, 4.1, 0.19, 0, 0.4, 0xd9d5cb);
rod(1.5, 4.1, 0.025, 0.38, 0.8, 0x5b4632);
ball(1.5, 0.8, 4.1, 0.32, 0x5c8c46, { leaf: true });
ball(1.62, 1.08, 4.02, 0.22, 0x4d7a3c, { leaf: true });
thing('plant', 1.54, 4.08, 0.66, 0.66, 0, 1.3);

// ceiling lights, plus the floor lamp
export const LIGHTS = [
  { at: [-3.6, 2.2, -1.1], power: 1.15 },
  { at: [3.9, 2.2, -2.1], power: 1 },
  { at: [-2.6, 2.2, 2.6], power: 1 },
  { at: [4.4, 2.2, 2.7], power: 0.9 },
];

export { solids };

// Solids are kept in small groups with a bounding box, so a ray can skip most of them.
const groups = [];
{
  const bins = new Map();
  for (const s of solids) {
    if (s.kind !== 'box') Object.assign(s, s.kind === 'rod'
      ? { min: [s.x - s.r, s.y0, s.z - s.r], max: [s.x + s.r, s.y1, s.z + s.r] }
      : { min: [s.x - s.r, s.y - s.r, s.z - s.r], max: [s.x + s.r, s.y + s.r, s.z + s.r] });
    const wide = Math.max(s.max[0] - s.min[0], s.max[2] - s.min[2]) > 2.8;
    const key = wide ? `w${groups.length}${bins.size}` : `${Math.floor((s.min[0] + s.max[0]) / 3.2)},${Math.floor((s.min[2] + s.max[2]) / 3.2)}`;
    if (!bins.has(key)) bins.set(key, { min: [...s.min], max: [...s.max], list: [] });
    const g = bins.get(key);
    g.list.push(s);
    for (let i = 0; i < 3; i++) {
      g.min[i] = Math.min(g.min[i], s.min[i]);
      g.max[i] = Math.max(g.max[i], s.max[i]);
    }
  }
  groups.push(...bins.values());
}

// Nearest hit along a unit ray. Returns the distance, and leaves the solid in cast.hit.
export function cast(ox, oy, oz, dx, dy, dz, far) {
  let best = far;
  let who = null;
  if (dy < 0) {
    const t = -oy / dy;
    if (t < best) {
      best = t;
      who = cast.floor;
    }
  }
  for (const g of groups) {
    let lo = 0;
    let hi = best;
    let p = (g.min[0] - ox) / dx;
    let q = (g.max[0] - ox) / dx;
    lo = Math.max(lo, Math.min(p, q));
    hi = Math.min(hi, Math.max(p, q));
    if (lo > hi) continue;
    p = (g.min[1] - oy) / dy;
    q = (g.max[1] - oy) / dy;
    lo = Math.max(lo, Math.min(p, q));
    hi = Math.min(hi, Math.max(p, q));
    if (lo > hi) continue;
    p = (g.min[2] - oz) / dz;
    q = (g.max[2] - oz) / dz;
    lo = Math.max(lo, Math.min(p, q));
    hi = Math.min(hi, Math.max(p, q));
    if (lo > hi) continue;
    for (const s of g.list) {
      if (s.kind === 'box') {
        let a = 0;
        let b = best;
        let t1 = (s.min[0] - ox) / dx;
        let t2 = (s.max[0] - ox) / dx;
        a = Math.max(a, Math.min(t1, t2));
        b = Math.min(b, Math.max(t1, t2));
        if (a > b) continue;
        t1 = (s.min[1] - oy) / dy;
        t2 = (s.max[1] - oy) / dy;
        a = Math.max(a, Math.min(t1, t2));
        b = Math.min(b, Math.max(t1, t2));
        if (a > b) continue;
        t1 = (s.min[2] - oz) / dz;
        t2 = (s.max[2] - oz) / dz;
        a = Math.max(a, Math.min(t1, t2));
        b = Math.min(b, Math.max(t1, t2));
        if (a > b || a <= 1e-4) continue;
        best = a;
        who = s;
      } else if (s.kind === 'ball') {
        const x = ox - s.x;
        const y = oy - s.y;
        const z = oz - s.z;
        const h = x * dx + y * dy + z * dz;
        const q = h * h - (x * x + y * y + z * z - s.r * s.r);
        if (q < 0) continue;
        const t = -h - Math.sqrt(q);
        if (t > 1e-4 && t < best) {
          best = t;
          who = s;
        }
      } else {
        const x = ox - s.x;
        const z = oz - s.z;
        const A = dx * dx + dz * dz;
        const B = x * dx + z * dz;
        const q = B * B - A * (x * x + z * z - s.r * s.r);
        if (q >= 0 && A > 1e-9) {
          const t = (-B - Math.sqrt(q)) / A;
          const y = oy + dy * t;
          if (t > 1e-4 && t < best && y >= s.y0 && y <= s.y1) {
            best = t;
            who = s;
            continue;
          }
        }
        // the flat top
        if (dy < 0) {
          const t = (s.y1 - oy) / dy;
          if (t > 1e-4 && t < best && (x + dx * t) ** 2 + (z + dz * t) ** 2 < s.r * s.r) {
            best = t;
            who = s;
          }
        }
      }
    }
  }
  cast.hit = who;
  return best;
}
cast.floor = { kind: 'floor' };
cast.hit = null;

// --- route planning: A* on a grid, then cut the corners that can be cut ---
const CELL = 0.14;
const NX = Math.ceil((ROOM.x1 - ROOM.x0) / CELL);
const NZ = Math.ceil((ROOM.z1 - ROOM.z0) / CELL);
const BODY = 0.3;
const blocked = new Uint8Array(NX * NZ);
const footprint = (s) => (s.kind === 'box'
  ? [s.min[0], s.max[0], s.min[2], s.max[2]]
  : [s.x - s.r, s.x + s.r, s.z - s.r, s.z + s.r]);
for (let j = 0; j < NZ; j++) {
  for (let i = 0; i < NX; i++) {
    const x = ROOM.x0 + (i + 0.5) * CELL;
    const z = ROOM.z0 + (j + 0.5) * CELL;
    let bad = x < ROOM.x0 + BODY || x > ROOM.x1 - BODY || z < ROOM.z0 + BODY || z > ROOM.z1 - BODY;
    for (const s of solids) {
      if (bad) break;
      if (s.rug) continue;
      if ((s.kind === 'box' ? s.min[1] : s.kind === 'ball' ? s.y - s.r : s.y0) > 1.4) continue;
      const [x0, x1, z0, z1] = footprint(s);
      bad = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)) < BODY;
    }
    // keep out from under tables
    for (const t of things) if (!bad && t.name === 'table') bad = x > t.min[0] - BODY && x < t.max[0] + BODY && z > t.min[2] - BODY && z < t.max[2] + BODY;
    blocked[j * NX + i] = bad ? 1 : 0;
  }
}
const cellOf = (x, z) => [
  Math.min(NX - 1, Math.max(0, Math.floor((x - ROOM.x0) / CELL))),
  Math.min(NZ - 1, Math.max(0, Math.floor((z - ROOM.z0) / CELL))),
];
const middle = (k) => [ROOM.x0 + ((k % NX) + 0.5) * CELL, ROOM.z0 + (Math.floor(k / NX) + 0.5) * CELL];

export function nearestFree(x, z) {
  const [ci, cj] = cellOf(x, z);
  let best = -1;
  let bd = 1e9;
  for (let k = 0; k < blocked.length; k++) {
    if (blocked[k]) continue;
    const d = ((k % NX) - ci) ** 2 + (Math.floor(k / NX) - cj) ** 2;
    if (d < bd) {
      bd = d;
      best = k;
    }
  }
  return best;
}
function clear(a, b) {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.ceil(d / (CELL * 0.4));
  for (let i = 0; i <= n; i++) {
    const [p, q] = cellOf(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n);
    if (blocked[q * NX + p]) return false;
  }
  return true;
}
export function plan(from, to) {
  const start = nearestFree(...from);
  const goal = nearestFree(...to);
  const g = new Float32Array(NX * NZ).fill(Infinity);
  const f = new Float32Array(NX * NZ).fill(Infinity);
  const came = new Int32Array(NX * NZ).fill(-1);
  const h = (k) => Math.hypot((k % NX) - (goal % NX), Math.floor(k / NX) - Math.floor(goal / NX));
  const open = new Set([start]);
  g[start] = 0;
  f[start] = h(start);
  while (open.size) {
    let k = -1;
    for (const o of open) if (k < 0 || f[o] < f[k]) k = o;
    if (k === goal) break;
    open.delete(k);
    const i = k % NX;
    const j = Math.floor(k / NX);
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const a = i + di;
        const b = j + dj;
        if (a < 0 || b < 0 || a >= NX || b >= NZ) continue;
        const m = b * NX + a;
        if (blocked[m] || blocked[j * NX + a] || blocked[b * NX + i]) continue;
        const c = g[k] + Math.hypot(di, dj);
        if (c < g[m]) {
          g[m] = c;
          f[m] = c + h(m);
          came[m] = k;
          open.add(m);
        }
      }
    }
  }
  const raw = [];
  for (let k = goal; k >= 0; k = came[k]) raw.unshift(middle(k));
  const out = [raw[0]];
  let i = 0;
  while (i < raw.length - 1) {
    let j = raw.length - 1;
    while (j > i + 1 && !clear(raw[i], raw[j])) j--;
    out.push(raw[j]);
    i = j;
  }
  return out;
}
