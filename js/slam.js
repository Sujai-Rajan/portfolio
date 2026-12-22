// Drive a robot round a warehouse. Every scan is ray cast, the odometry drifts,
// and closing the loop spreads the correction back along the pose chain.
import { stage, clamp, wrap, noise } from './stage.js';

const BEAMS = 150;
const RANGE = 9;
const WORLD = { w: 24, h: 13 };

function rect(x, y, w, h) {
  return [[x, y, x + w, y], [x + w, y, x + w, y + h], [x + w, y + h, x, y + h], [x, y + h, x, y]];
}
const WALLS = [
  ...rect(0, 0, WORLD.w, WORLD.h),
  ...rect(4, 3, 5.6, 1.3), ...rect(12, 3, 7.4, 1.3),
  ...rect(4, 5.9, 5.6, 1.3), ...rect(12, 5.9, 7.4, 1.3),
  ...rect(4, 8.8, 5.6, 1.3), ...rect(12, 8.8, 7.4, 1.3),
  ...rect(21.6, 0, 1, 2), ...rect(0, 10.6, 1.5, 1.2), ...rect(22.4, 9.6, 1.6, 1.8),
];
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

export function slam(root) {
  const canvas = root.querySelector('canvas');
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
    const r = new Float32Array(BEAMS);
    for (let i = 0; i < BEAMS; i++) {
      const a = p.a + (i / BEAMS) * Math.PI * 2;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      let best = RANGE;
      for (const [x1, y1, x2, y2] of WALLS) {
        const ex = x2 - x1;
        const ey = y2 - y1;
        const den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((x1 - p.x) * ey - (y1 - p.y) * ex) / den;
        const u = ((x1 - p.x) * dy - (y1 - p.y) * dx) / den;
        if (t > 0 && u >= 0 && u <= 1 && t < best) best = t;
      }
      r[i] = best < RANGE ? best + noise() * 0.02 : RANGE;
    }
    return r;
  }

  const sx = (x) => ox + x * scale;
  const sy = (y) => oy + y * scale;

  function paintKey(g, key) {
    const p = key.pose;
    g.fillStyle = 'rgba(120,205,232,.045)';
    g.beginPath();
    for (let i = 0; i < BEAMS; i++) {
      const a = p.a + (i / BEAMS) * Math.PI * 2;
      const x = sx(p.x + Math.cos(a) * key.r[i]);
      const y = sy(p.y + Math.sin(a) * key.r[i]);
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.8)';
    const d = Math.max(1.6, scale * 0.085);
    for (let i = 0; i < BEAMS; i++) {
      if (key.r[i] >= RANGE) continue;
      const a = p.a + (i / BEAMS) * Math.PI * 2;
      g.fillRect(sx(p.x + Math.cos(a) * key.r[i]) - d / 2, sy(p.y + Math.sin(a) * key.r[i]) - d / 2, d, d);
    }
  }
  function repaint() {
    mg.clearRect(0, 0, map.width, map.height);
    keys.forEach((q) => paintKey(mg, q));
  }

  function blocked(x, y) {
    const m = 0.42;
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
    const pad = s.w < 560 ? 14 : 40;
    scale = Math.min((s.w - pad * 2) / WORLD.w, (s.h - pad * 2) / WORLD.h);
    ox = (s.w - WORLD.w * scale) / 2;
    oy = (s.h - WORLD.h * scale) / 2;
    const r = Math.min(window.devicePixelRatio || 1, 2);
    map.width = s.w * r;
    map.height = s.h * r;
    mg.setTransform(r, 0, 0, r, 0, 0);
    repaint();
  }

  function draw(g, dt, s) {
    if (dt) {
      step(dt / 2);
      step(dt / 2);
    }
    g.clearRect(0, 0, s.w, s.h);
    g.drawImage(map, 0, 0, s.w, s.h);
    if (keys.length) {
      g.strokeStyle = 'rgba(255,230,0,.75)';
      g.lineWidth = 2;
      g.lineJoin = 'round';
      g.beginPath();
      keys.forEach((q, i) => (i ? g.lineTo(sx(q.pose.x), sy(q.pose.y)) : g.moveTo(sx(q.pose.x), sy(q.pose.y))));
      g.lineTo(sx(est.x), sy(est.y));
      g.stroke();
      if (link) {
        const a = keys[link.i].pose;
        const b = keys[link.n].pose;
        g.strokeStyle = '#ff5a36';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(sx(a.x), sy(a.y));
        g.lineTo(sx(b.x), sy(b.y));
        g.stroke();
      }
    }
    // the live scan
    g.strokeStyle = 'rgba(255,230,0,.16)';
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i < scan.length; i += 3) {
      const a = est.a + (i / BEAMS) * Math.PI * 2;
      g.moveTo(sx(est.x), sy(est.y));
      g.lineTo(sx(est.x + Math.cos(a) * scan[i]), sy(est.y + Math.sin(a) * scan[i]));
    }
    g.stroke();
    if (goal && !auto) {
      g.strokeStyle = '#ffe600';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(sx(goal[0]), sy(goal[1]), 8, 0, 7);
      g.stroke();
    }
    g.save();
    g.translate(sx(est.x), sy(est.y));
    g.rotate(est.a);
    const r = Math.max(8, scale * 0.42);
    g.fillStyle = '#ffe600';
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.fill();
    g.fillStyle = '#07171f';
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
  return { step, get keys() { return keys; }, status };
}
