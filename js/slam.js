// Drive a robot round a warehouse. Every scan is ray cast, the odometry drifts,
// and closing the loop spreads the correction back along the pose chain.
import { stage, clamp, wrap, noise } from './stage.js';
import { createWarehouse } from './warehouse3d.js';

const BEAMS = 300;
const RANGE = 9;
const GRID = 20; // map cells per metre
const PAD = 3; // room round the edge for a map that has drifted
const WORLD = { w: 24, h: 13 };

function rect(x, y, w, h) {
  return [[x, y, x + w, y], [x + w, y, x + w, y + h], [x + w, y + h, x, y + h], [x, y + h, x, y]];
}
// Pallet racks: steel posts at every bay, and whatever stands on the floor level.
const RACKS = [];
for (const y of [3, 5.9, 8.8]) RACKS.push({ x: 4, y, w: 5.6, h: 1.3, bays: 4 }, { x: 12, y, w: 7.4, h: 1.3, bays: 5 });
const POSTS = [];
const LOADS = [];
{
  let n = 31;
  const r = () => (n = (n * 16807) % 2147483647) / 2147483647;
  for (const k of RACKS) {
    const bay = k.w / k.bays;
    for (let i = 0; i <= k.bays; i++) for (const y of [k.y, k.y + k.h - 0.1]) POSTS.push({ x: Math.min(k.x + i * bay, k.x + k.w - 0.1), y, w: 0.1, h: 0.1 });
    for (let level = 0; level < 3; level++) {
      for (let i = 0; i < k.bays; i++) {
        for (let side = 0; side < 2; side++) {
          if (r() < (level ? 0.16 : 0.1)) continue;
          const w = bay * (0.62 + r() * 0.18);
          const d = 0.5 + r() * 0.08;
          LOADS.push({ x: k.x + i * bay + 0.14 + r() * (bay - w - 0.2), y: k.y + 0.06 + side * 0.62 + r() * 0.04, w, h: d, level, tall: 0.5 + r() * 0.75 });
        }
      }
    }
  }
}
const CRATES = [{ x: 21.6, y: 0.1, w: 1, h: 1.9 }, { x: 0.1, y: 10.6, w: 1.4, h: 1.2 }, { x: 22.3, y: 9.6, w: 1.5, h: 1.8 }];
const PILLARS = [{ x: 10.55, y: 4.95, w: 0.4, h: 0.4 }, { x: 10.55, y: 7.85, w: 0.4, h: 0.4 }];
const SHAPES = [{ x: 0, y: 0, ...WORLD }, ...POSTS, ...LOADS.filter((l) => !l.level), ...CRATES, ...PILLARS]
  .map((q) => ({ ...q, walls: rect(q.x, q.y, q.w, q.h) }));
const WALLS = SHAPES.flatMap((q) => q.walls);
const LAP = [[10.8, 1.6], [20.6, 1.7], [21, 5.1], [20.7, 8], [21, 11.4], [10.8, 11.5], [2.4, 11.4], [2, 8], [2.2, 5], [2.2, 1.7]];

const compose = (p, d) => ({
  x: p.x + Math.cos(p.a) * d.x - Math.sin(p.a) * d.y,
  y: p.y + Math.sin(p.a) * d.x + Math.cos(p.a) * d.y,
  a: wrap(p.a + d.a),
});
const between = (p, q) => {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const c = Math.cos(p.a);
  const s = Math.sin(p.a);
  return { x: c * dx + s * dy, y: -s * dx + c * dy, a: wrap(q.a - p.a) };
};

export async function slam(root) {
  const canvas = root.querySelector('[data-map]');
  const real = await createWarehouse(root.querySelector('[data-real]'), { WORLD, RACKS, POSTS, LOADS, CRATES, PILLARS }).catch((err) => {
    console.warn('3D warehouse unavailable', err);
    root.querySelector('[data-real]').classList.add('still');
    return null;
  });
  const status = root.querySelector('[data-status]');
  const drift = root.querySelector('[data-drift]');
  const closeBox = root.querySelector('[name=closure]');
  const autoButton = root.querySelector('[data-auto]');
  const resetButton = root.querySelector('[data-reset]');

  let truth;
  let est;
  let keys;
  let travelled;
  let auto = true;
  let wp = 0;
  let speed = 0;
  let link = null;
  let anim = null;
  let lastClose = 0;
  let goal = null;
  const held = new Set();
  const map = document.createElement('canvas');
  map.width = (WORLD.w + PAD * 2) * GRID;
  map.height = (WORLD.h + PAD * 2) * GRID;
  const mg = map.getContext('2d');
  let scale = 20;
  let ox = 0;
  let oy = 0;
  let scan = [];

  function reset() {
    truth = { x: 2.2, y: 1.7, a: 0 };
    est = { ...truth };
    keys = [];
    travelled = 0;
    lastClose = 0;
    wp = 0;
    speed = 0;
    link = null;
    anim = null;
    goal = null;
    mg.clearRect(0, 0, map.width, map.height);
    status.textContent = 'Building the map';
  }

  function cast(p) {
    const r = new Float32Array(BEAMS).fill(RANGE);
    const hit = (i, [x1, y1, x2, y2]) => {
      const a = p.a + (i / BEAMS) * Math.PI * 2;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const ex = x2 - x1;
      const ey = y2 - y1;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) return;
      const t = ((x1 - p.x) * ey - (y1 - p.y) * ex) / den;
      const u = ((x1 - p.x) * dy - (y1 - p.y) * dx) / den;
      if (t > 0 && u >= 0 && u <= 1 && t < r[i]) r[i] = t;
    };
    for (const o of SHAPES) {
      const cx = o.x + o.w / 2 - p.x;
      const cy = o.y + o.h / 2 - p.y;
      const d = Math.hypot(cx, cy);
      const size = Math.hypot(o.w, o.h) / 2;
      if (d - size > RANGE) continue;
      // only the beams that point at this shape
      let from = 0;
      let n = BEAMS;
      if (d > size * 1.01) {
        const half = Math.asin(size / d);
        const mid = Math.atan2(cy, cx) - p.a;
        from = Math.floor(((mid - half) / (Math.PI * 2)) * BEAMS);
        n = Math.ceil((half / Math.PI) * BEAMS) + 2;
      }
      for (let k = 0; k < n; k++) for (const w of o.walls) hit((((from + k) % BEAMS) + BEAMS) % BEAMS, w);
    }
    for (let i = 0; i < BEAMS; i++) if (r[i] < RANGE) r[i] += noise() * 0.018;
    return r;
  }

  const sx = (x) => ox + x * scale;
  const sy = (y) => oy + y * scale;

  // The map is an occupancy grid, 5 cm to a cell, the way a SLAM package stores it.
  function paintKey(g, key) {
    const p = key.pose;
    g.fillStyle = 'rgba(122,130,124,.13)';
    g.beginPath();
    for (let i = 0; i < BEAMS; i++) {
      const a = p.a + (i / BEAMS) * Math.PI * 2;
      const x = (p.x + Math.cos(a) * key.r[i] + PAD) * GRID;
      const y = (p.y + Math.sin(a) * key.r[i] + PAD) * GRID;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.fill();
    g.fillStyle = 'rgba(240,246,240,.62)';
    for (let i = 0; i < BEAMS; i++) {
      if (key.r[i] >= RANGE) continue;
      const a = p.a + (i / BEAMS) * Math.PI * 2;
      g.fillRect(Math.floor((p.x + Math.cos(a) * key.r[i] + PAD) * GRID), Math.floor((p.y + Math.sin(a) * key.r[i] + PAD) * GRID), 1.4, 1.4);
    }
  }
  function repaint() {
    mg.clearRect(0, 0, map.width, map.height);
    keys.forEach((q) => paintKey(mg, q));
  }

  function blocked(x, y) {
    const m = 0.42;
    for (const k of RACKS) if (x > k.x - m && x < k.x + k.w + m && y > k.y - m && y < k.y + k.h + m) return true;
    for (const [x1, y1, x2, y2] of WALLS) {
      const nx = clamp(x, Math.min(x1, x2), Math.max(x1, x2));
      const ny = clamp(y, Math.min(y1, y2), Math.max(y1, y2));
      if (Math.hypot(nx - x, ny - y) < m) return true;
    }
    return false;
  }

  function close(i) {
    // where the last pose should be, measured against the first visit
    const n = keys.length - 1;
    const should = compose(keys[i].pose, between(keys[i].truth, keys[n].truth));
    const da = wrap(should.a - keys[n].pose.a);
    const from = keys.map((q) => ({ ...q.pose }));
    const to = from.map((p) => ({ ...p }));
    const steps = n - i;
    for (let j = i + 1; j <= n; j++) {
      const d = between(from[j - 1], from[j]);
      d.a += da / steps;
      to[j] = compose(to[j - 1], d);
    }
    const rx = should.x - to[n].x;
    const ry = should.y - to[n].y;
    for (let j = i + 1; j <= n; j++) {
      const t = (j - i) / steps;
      to[j].x += rx * t;
      to[j].y += ry * t;
    }
    const moved = Math.hypot(should.x - from[n].x, should.y - from[n].y);
    link = { i, n };
    anim = { t: 0, from, to, tail: between(from[n], est) };
    lastClose = travelled;
    status.textContent = `Loop closed. Pulled the map in by ${moved.toFixed(1)} m and ${Math.abs(da * 57.3).toFixed(0)}°`;
  }

  function step(dt) {
    if (anim) {
      anim.t = Math.min(1, anim.t + dt / 1.3);
      const e = 1 - (1 - anim.t) ** 3;
      keys.forEach((q, j) => {
        const f = anim.from[j];
        const t = anim.to[j];
        q.pose = { x: f.x + (t.x - f.x) * e, y: f.y + (t.y - f.y) * e, a: f.a + wrap(t.a - f.a) * e };
      });
      est = compose(keys[keys.length - 1].pose, anim.tail);
      repaint();
      if (anim.t >= 1) anim = null;
      readDrift();
      return;
    }
    let v = 0;
    let w = 0;
    if (auto) {
      const [tx, ty] = LAP[wp];
      if (Math.hypot(tx - truth.x, ty - truth.y) < 0.7) wp = (wp + 1) % LAP.length;
      const turn = wrap(Math.atan2(ty - truth.y, tx - truth.x) - truth.a);
      w = clamp(turn * 3, -2.2, 2.2);
      v = 3.1 * clamp(1.1 - Math.abs(turn), 0.12, 1);
    } else if (goal) {
      const turn = wrap(Math.atan2(goal[1] - est.y, goal[0] - est.x) - est.a);
      const d = Math.hypot(goal[0] - est.x, goal[1] - est.y);
      if (d > 0.4) {
        w = clamp(turn * 3.4, -2.6, 2.6);
        v = 3 * clamp(1.1 - Math.abs(turn), 0, 1) * clamp(d, 0, 1);
      }
    }
    if (held.has('ArrowUp')) v = 3;
    if (held.has('ArrowDown')) v = -1.6;
    if (held.has('ArrowLeft')) w = -2;
    if (held.has('ArrowRight')) w = 2;
    speed += (v - speed) * Math.min(1, dt * 6);

    const before = { ...truth };
    truth.a = wrap(truth.a + w * dt);
    const nx = truth.x + Math.cos(truth.a) * speed * dt;
    const ny = truth.y + Math.sin(truth.a) * speed * dt;
    if (!blocked(nx, truth.y)) truth.x = nx;
    if (!blocked(truth.x, ny)) truth.y = ny;

    // odometry: the same motion, with a yaw bias and a wheel that reads long
    const d = between(before, truth);
    const ds = Math.hypot(d.x, d.y);
    travelled += ds;
    d.a += ds * 0.0052 + noise() * 0.0006;
    d.x *= 1.012;
    est = compose(est, d);
    scan = cast(truth);

    const l = keys[keys.length - 1];
    if (!l || Math.hypot(l.truth.x - truth.x, l.truth.y - truth.y) > 0.55 || Math.abs(wrap(l.truth.a - truth.a)) > 0.35) {
      const key = { pose: { ...est }, truth: { ...truth }, r: scan, s: travelled };
      keys.push(key);
      paintKey(mg, key);
      if (keys.length > 260) {
        // stop growing: drop every other old pose
        keys = keys.filter((_, i) => i < 2 || i > 160 || i % 2);
        link = null;
        repaint();
      }
      if (closeBox.checked && travelled - lastClose > 22) {
        const i = keys.findIndex((q) => travelled - q.s > 22 && Math.hypot(q.truth.x - truth.x, q.truth.y - truth.y) < 1);
        if (i >= 0) close(i);
      }
    }
    readDrift();
  }

  function readDrift() {
    const should = compose(keys[0].pose, between(keys[0].truth, truth));
    drift.textContent = `${Math.hypot(should.x - est.x, should.y - est.y).toFixed(1)} m`;
  }

  function takeOver() {
    if (!auto) return;
    auto = false;
    autoButton.textContent = 'Drive itself';
    status.textContent = 'You are driving. Go round a block and come back to where you started.';
  }
  autoButton.addEventListener('click', () => {
    if (auto) {
      takeOver();
      canvas.focus({ preventScroll: true });
      return;
    }
    auto = true;
    goal = null;
    autoButton.textContent = 'Let me drive';
    // head for the closest waypoint it can go on from
    let best = 1e9;
    LAP.forEach(([x, y], i) => {
      const q = Math.hypot(x - truth.x, y - truth.y);
      if (q < best) {
        best = q;
        wp = i;
      }
    });
    status.textContent = 'Building the map';
  });
  resetButton.addEventListener('click', reset);
  canvas.addEventListener('keydown', (e) => {
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    takeOver();
    goal = null;
    held.add(e.key);
  });
  canvas.addEventListener('keyup', (e) => held.delete(e.key));
  canvas.addEventListener('blur', () => held.clear());
  const toMap = (e) => {
    const b = canvas.getBoundingClientRect();
    return [(e.clientX - b.left - ox) / scale, (e.clientY - b.top - oy) / scale];
  };
  let drag = false;
  canvas.addEventListener('pointerdown', (e) => {
    drag = e.pointerType !== 'touch';
    takeOver();
    goal = toMap(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag) goal = toMap(e);
  });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => (drag = false));

  function fit(s) {
    const pad = s.w < 560 ? 12 : 26;
    scale = Math.min((s.w - pad * 2) / WORLD.w, (s.h - pad * 2) / WORLD.h);
    ox = (s.w - WORLD.w * scale) / 2;
    oy = (s.h - WORLD.h * scale) / 2;
  }

  function draw(g, dt, s) {
    if (dt) {
      step(dt / 2);
      step(dt / 2);
    }
    g.clearRect(0, 0, s.w, s.h);
    g.imageSmoothingEnabled = false;
    g.drawImage(map, sx(-PAD), sy(-PAD), (WORLD.w + PAD * 2) * scale, (WORLD.h + PAD * 2) * scale);
    if (dt && real) real.follow(truth, scan, dt);
    if (keys.length) {
      g.strokeStyle = 'rgba(255,138,61,.8)';
      g.lineWidth = 2;
      g.lineJoin = 'round';
      g.beginPath();
      keys.forEach((q, i) => (i ? g.lineTo(sx(q.pose.x), sy(q.pose.y)) : g.moveTo(sx(q.pose.x), sy(q.pose.y))));
      g.lineTo(sx(est.x), sy(est.y));
      g.stroke();
      if (link) {
        const a = keys[link.i].pose;
        const b = keys[link.n].pose;
        g.strokeStyle = '#4be37a';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(sx(a.x), sy(a.y));
        g.lineTo(sx(b.x), sy(b.y));
        g.stroke();
      }
    }
    // the live scan
    g.fillStyle = '#4be37a';
    const dot = Math.max(1.6, scale * 0.08);
    for (let i = 0; i < scan.length; i++) {
      if (scan[i] >= RANGE) continue;
      const a = est.a + (i / BEAMS) * Math.PI * 2;
      g.fillRect(sx(est.x + Math.cos(a) * scan[i]) - dot / 2, sy(est.y + Math.sin(a) * scan[i]) - dot / 2, dot, dot);
    }
    if (goal && !auto) {
      g.strokeStyle = '#ff8a3d';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(sx(goal[0]), sy(goal[1]), 8, 0, 7);
      g.stroke();
    }
    g.save();
    g.translate(sx(est.x), sy(est.y));
    g.rotate(est.a);
    const r = Math.max(6, scale * 0.42);
    g.fillStyle = '#ff8a3d';
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.fill();
    g.fillStyle = '#050806';
    g.beginPath();
    g.moveTo(r * 0.75, 0);
    g.lineTo(-r * 0.35, -r * 0.5);
    g.lineTo(-r * 0.35, r * 0.5);
    g.fill();
    g.restore();
  }

  reset();
  // open part way round the first lap
  for (let i = 0; i < 420; i++) step(1 / 60);
  stage(canvas, { draw, resize: fit });
  return { step, real, look: () => real?.follow(truth, scan, 0.05), get keys() { return keys; }, status };
}
