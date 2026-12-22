// Structure from motion on a made-up building. The cameras and points start out
// wrong and a real bundle adjustment, run here in the page, pulls them together.
import { stage, noise, calm } from './stage.js';

const F = 620; // focal length, pixels
const CAMS = 9;

function seeded(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function building() {
  const r = seeded(4242);
  const pts = [];
  const add = (x, y, z) => pts.push([x + (r() - 0.5) * 0.015, y + (r() - 0.5) * 0.015, z + (r() - 0.5) * 0.015]);
  const wall = (n, f) => {
    for (let i = 0; i < n; i++) add(...f(r(), r()));
  };
  // main block, with windows left empty
  const face = (n, f, bays) => {
    let k = 0;
    while (k < n) {
      const u = r();
      const v = r();
      const a = (u * bays) % 1;
      const b = (v * 3) % 1;
      if (a > 0.28 && a < 0.72 && b > 0.3 && b < 0.8 && r() < 0.93) continue;
      add(...f(u, v));
      k++;
    }
  };
  face(330, (u, v) => [-1.3 + u * 2, v * 1.5, 0.6], 5);
  face(170, (u, v) => [0.7, v * 1.5, 0.6 - u * 1.2], 3);
  // pitched roof
  wall(150, (u, v) => [-1.35 + u * 2.1, 1.5 + v * 0.55, 0.65 - v * 0.65]);
  wall(50, (u, v) => [0.72, 1.5 + v * 0.55 * u, 0.6 - 0.6 * v - (1 - v) * 0.1]);
  // tower
  face(150, (u, v) => [0.75 + u * 0.6, v * 2.4, 0.75], 1);
  face(110, (u, v) => [1.35, v * 2.4, 0.75 - u * 0.6], 1);
  wall(90, (u, v) => [1.05 + (u - 0.5) * 0.7 * (1 - v), 2.4 + v * 0.7, 0.45 + 0.35 * (1 - v)]);
  // ground and a tree
  wall(230, (u, v) => [-2.2 + u * 4.3, 0, 0.7 + v * 1.6]);
  wall(90, () => {
    const a = r() * 6.28;
    const b = Math.acos(2 * r() - 1);
    return [-1.75 + 0.34 * Math.sin(b) * Math.cos(a), 0.85 + 0.42 * Math.cos(b), 1.35 + 0.34 * Math.sin(b) * Math.sin(a)];
  });
  wall(18, (u) => [-1.75, u * 0.5, 1.35]);
  return pts;
}

// rotation from a small-angle vector
function rot(w) {
  const t = Math.hypot(...w);
  if (t < 1e-9) return [1, -w[2], w[1], w[2], 1, -w[0], -w[1], w[0], 1];
  const [x, y, z] = w.map((v) => v / t);
  const c = Math.cos(t);
  const s = Math.sin(t);
  const k = 1 - c;
  return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
}
const mul = (a, b) => {
  const o = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return o;
};
const into = (c, p) => {
  const x = p[0] - c.C[0];
  const y = p[1] - c.C[1];
  const z = p[2] - c.C[2];
  const R = c.R;
  return [R[0] * x + R[1] * y + R[2] * z, R[3] * x + R[4] * y + R[5] * z, R[6] * x + R[7] * y + R[8] * z];
};
function solveSym(A, b, n) {
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r * n + c]) > Math.abs(A[p * n + c])) p = r;
    if (p !== c) {
      for (let k = 0; k < n; k++) [A[c * n + k], A[p * n + k]] = [A[p * n + k], A[c * n + k]];
      [b[c], b[p]] = [b[p], b[c]];
    }
    const d = A[c * n + c] || 1e-12;
    for (let r = c + 1; r < n; r++) {
      const f = A[r * n + c] / d;
      if (!f) continue;
      for (let k = c; k < n; k++) A[r * n + k] -= f * A[c * n + k];
      b[r] -= f * b[c];
    }
  }
  for (let c = n - 1; c >= 0; c--) {
    for (let k = c + 1; k < n; k++) b[c] -= A[c * n + k] * b[k];
    b[c] /= A[c * n + c] || 1e-12;
  }
  return b;
}

const RAMP = [[60, 70, 255], [0, 190, 255], [0, 230, 140], [255, 230, 0], [255, 120, 20], [255, 50, 40]];
function height(y) {
  const t = Math.min(0.999, Math.max(0, y / 3)) * (RAMP.length - 1);
  const i = t | 0;
  const f = t - i;
  return RAMP[i].map((v, k) => Math.round(v + (RAMP[i + 1][k] - v) * f));
}

export function sfm(root) {
  const canvas = root.querySelector('canvas');
  const out = root.querySelector('[data-error]');
  const say = root.querySelector('[data-say]');
  const go = root.querySelector('[data-run]');
  const real = building();
  const tint = real.map((p) => `rgb(${height(p[1])})`);
  let cams;
  let pts;
  let obs;
  let startError = 0;
  let error = 0;
  let round = 0;
  let live = false;
  let wait = 0;
  // drawn copies ease toward the solved ones
  let shownPts;
  let shownCams;
  const view = { yaw: -0.5, pitch: 0.24, vy: 0.1 };

  function lookAt(C, T) {
    const f = T.map((v, i) => v - C[i]);
    const l = Math.hypot(...f);
    const z = f.map((v) => v / l);
    const rx = [-z[2], 0, z[0]];
    const m = Math.hypot(...rx);
    const x = rx.map((v) => v / m);
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    return { R: [...x, ...y, ...z], C: [...C] };
  }

  function rms() {
    let e = 0;
    let n = 0;
    obs.forEach((list, k) => {
      for (const [i, u, v] of list) {
        const q = into(cams[k], pts[i]);
        e += (F * q[0] / q[2] - u) ** 2 + (F * q[1] / q[2] - v) ** 2;
        n++;
      }
    });
    return Math.sqrt(e / n);
  }

  function reset() {
    const r = seeded(77);
    const g = () => (r() + r() + r() - 1.5) * 1.15;
    const truthCams = Array.from({ length: CAMS }, (_, k) => {
      const a = -0.75 + (k / (CAMS - 1)) * 1.75;
      return lookAt([Math.sin(a) * 4.7, 1.15 + 0.25 * Math.sin(k * 1.9), 0.4 + Math.cos(a) * 4.7], [0, 1.05, 0.3]);
    });
    obs = truthCams.map((c) => real.map((p, i) => {
      const q = into(c, p);
      return [i, (F * q[0]) / q[2] + noise() * 0.6, (F * q[1]) / q[2] + noise() * 0.6];
    }).filter(() => r() < 0.7));
    // the first two cameras are held, which fixes the frame and the scale
    cams = truthCams.map((c, k) => (k < 2 ? c : {
      R: mul(rot([g() * 0.03, g() * 0.03, g() * 0.03]), c.R),
      C: c.C.map((v) => v + g() * 0.22),
    }));
    pts = real.map((p) => p.map((v) => v + g() * 0.17));
    round = 0;
    lambda = 12; // cautious first steps, so the motion can be followed
    live = false;
    startError = error = rms();
    shownPts = pts.map((p) => [...p]);
    shownCams = cams.map((c) => ({ R: [...c.R], C: [...c.C] }));
    go.textContent = 'Run bundle adjustment';
    say.textContent = `${CAMS} cameras and ${real.length} points, all a little wrong.`;
    report();
  }

  // One Levenberg-Marquardt round, points eliminated first (Schur complement).
  let lambda = 0;
  function adjust() {
    const n = (CAMS - 2) * 6;
    const S = new Float64Array(n * n);
    const g = new Float64Array(n);
    const V = pts.map(() => new Float64Array(9));
    const e = pts.map(() => new Float64Array(3));
    const W = pts.map(() => []);
    obs.forEach((list, k) => {
      const c = cams[k];
      const R = c.R;
      const o = (k - 2) * 6;
      for (const [i, u, v] of list) {
        const [x, y, z] = into(c, pts[i]);
        const ru = u - (F * x) / z;
        const rv = v - (F * y) / z;
        const a = F / z;
        const du = [a, 0, (-a * x) / z];
        const dv = [0, a, (-a * y) / z];
        const Pu = [0, 1, 2].map((j) => du[0] * R[j] + du[2] * R[6 + j]);
        const Pv = [0, 1, 2].map((j) => dv[1] * R[3 + j] + dv[2] * R[6 + j]);
        for (let p = 0; p < 3; p++) {
          e[i][p] += Pu[p] * ru + Pv[p] * rv;
          for (let q = 0; q < 3; q++) V[i][p * 3 + q] += Pu[p] * Pu[q] + Pv[p] * Pv[q];
        }
        if (k < 2) continue;
        // left-multiplied rotation: d(q) = w x q, and the centre moves against the point
        const Cu = [du[2] * y, du[0] * z - du[2] * x, -du[0] * y, -Pu[0], -Pu[1], -Pu[2]];
        const Cv = [-dv[1] * z + dv[2] * y, -dv[2] * x, dv[1] * x, -Pv[0], -Pv[1], -Pv[2]];
        const w = new Float64Array(18);
        for (let p = 0; p < 6; p++) {
          g[o + p] += Cu[p] * ru + Cv[p] * rv;
          for (let q = 0; q < 6; q++) S[(o + p) * n + o + q] += Cu[p] * Cu[q] + Cv[p] * Cv[q];
          for (let q = 0; q < 3; q++) w[p * 3 + q] = Cu[p] * Pu[q] + Cv[p] * Pv[q];
        }
        W[i].push([o, w]);
      }
    });
    for (let i = 0; i < n; i++) S[i * n + i] *= 1 + lambda;
    const Vi = V.map((m) => {
      const [a, b, c, , d, f, , , h] = m;
      const A = a * (1 + lambda) + 1e-9;
      const D = d * (1 + lambda) + 1e-9;
      const H = h * (1 + lambda) + 1e-9;
      const det = A * (D * H - f * f) - b * (b * H - f * c) + c * (b * f - D * c);
      const k = 1 / det;
      return [(D * H - f * f) * k, (c * f - b * H) * k, (b * f - c * D) * k, 0, (A * H - c * c) * k, (b * c - A * f) * k, 0, 0, (A * D - b * b) * k];
    }).map((m) => [m[0], m[1], m[2], m[1], m[4], m[5], m[2], m[5], m[8]]);
    W.forEach((list, i) => {
      const inv = Vi[i];
      const Y = list.map(([o, w]) => {
        const y = new Float64Array(18);
        for (let p = 0; p < 6; p++) for (let q = 0; q < 3; q++) y[p * 3 + q] = w[p * 3] * inv[q] + w[p * 3 + 1] * inv[3 + q] + w[p * 3 + 2] * inv[6 + q];
        for (let p = 0; p < 6; p++) g[o + p] -= y[p * 3] * e[i][0] + y[p * 3 + 1] * e[i][1] + y[p * 3 + 2] * e[i][2];
        return y;
      });
      for (let a = 0; a < list.length; a++) {
        for (let b = 0; b < list.length; b++) {
          const wb = list[b][1];
          for (let p = 0; p < 6; p++) for (let q = 0; q < 6; q++) {
            S[(list[a][0] + p) * n + list[b][0] + q] -= Y[a][p * 3] * wb[q * 3] + Y[a][p * 3 + 1] * wb[q * 3 + 1] + Y[a][p * 3 + 2] * wb[q * 3 + 2];
          }
        }
      }
    });
    const d = solveSym(S, g, n);
    const oldCams = cams;
    const oldPts = pts;
    cams = cams.map((c, k) => {
      if (k < 2) return c;
      const o = (k - 2) * 6;
      return { R: mul(rot([d[o], d[o + 1], d[o + 2]]), c.R), C: c.C.map((v, j) => v + d[o + 3 + j]) };
    });
    pts = pts.map((p, i) => {
      const b = [...e[i]];
      for (const [o, w] of W[i]) for (let q = 0; q < 3; q++) for (let k = 0; k < 6; k++) b[q] -= w[k * 3 + q] * d[o + k];
      const m = Vi[i];
      return [0, 1, 2].map((j) => p[j] + m[j * 3] * b[0] + m[j * 3 + 1] * b[1] + m[j * 3 + 2] * b[2]);
    });
    const now = rms();
    if (now > error) {
      cams = oldCams;
      pts = oldPts;
      lambda *= 10;
      return false;
    }
    lambda /= 3;
    const gain = error - now;
    error = now;
    return gain > 0.01;
  }

  function report() {
    out.textContent = `${error.toFixed(1)} px`;
  }
  function advance() {
    round += 1;
    const more = adjust();
    report();
    say.textContent = `Round ${round}. Every camera and every point moves a little to agree with the photos.`;
    if ((!more && lambda < 1) || round > 24) {
      live = false;
      go.textContent = 'Shake it up again';
      say.textContent = `Settled after ${round} rounds. Error down ${Math.round((1 - error / startError) * 100)}% in this simulation.`;
    }
  }
  go.addEventListener('click', () => {
    if (live) return;
    if (round) {
      reset();
      return;
    }
    live = true;
    wait = 0;
    go.textContent = 'Adjusting';
  });

  let drag = null;
  canvas.addEventListener('pointerdown', (e) => {
    drag = [e.clientX, e.clientY];
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    view.yaw += (e.clientX - drag[0]) * 0.006;
    view.pitch = Math.min(1.2, Math.max(-0.05, view.pitch + (e.clientY - drag[1]) * 0.004));
    drag = [e.clientX, e.clientY];
    s.paint();
  });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => (drag = null));
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') view.yaw -= 0.12;
    else if (e.key === 'ArrowRight') view.yaw += 0.12;
    else return;
    e.preventDefault();
    s.paint();
  });

  function draw(g, dt, st) {
    if (live && dt) {
      wait -= dt;
      if (wait <= 0) {
        wait = 0.3;
        advance();
      }
    }
    if (!drag && dt && !calm.matches) view.yaw += dt * view.vy;
    const k = Math.min(1, dt * 7);
    shownPts.forEach((p, i) => {
      for (let j = 0; j < 3; j++) p[j] += (pts[i][j] - p[j]) * k;
    });
    shownCams.forEach((c, i) => {
      for (let j = 0; j < 9; j++) c.R[j] += (cams[i].R[j] - c.R[j]) * k;
      for (let j = 0; j < 3; j++) c.C[j] += (cams[i].C[j] - c.C[j]) * k;
    });

    g.clearRect(0, 0, st.w, st.h);
    const cy = Math.cos(view.yaw);
    const sy = Math.sin(view.yaw);
    const cp = Math.cos(view.pitch);
    const sp = Math.sin(view.pitch);
    const zoom = Math.min(st.w * 1.25, st.h * 1.95);
    const see = (p) => {
      const x = p[0];
      const y = p[1] - 1.05;
      const z = p[2] - 1.1;
      const x1 = cy * x + sy * z;
      const z1 = -sy * x + cy * z;
      const y2 = cp * y - sp * z1;
      const z2 = sp * y + cp * z1;
      const d = 9.2 - z2;
      return [st.w / 2 + (x1 / d) * zoom, st.h * 0.52 - (y2 / d) * zoom, d];
    };
    // cameras
    shownCams.forEach((c, i) => {
      const f = [[-0.2, -0.14], [0.2, -0.14], [0.2, 0.14], [-0.2, 0.14]].map(([u, v]) => {
        const w = [0, 1, 2].map((j) => c.C[j] + c.R[j] * u + c.R[3 + j] * v + c.R[6 + j] * 0.34);
        return see(w);
      });
      const o = see(c.C);
      g.strokeStyle = i < 2 ? '#ffffff' : '#ffe600';
      g.lineWidth = 1.6;
      g.beginPath();
      f.forEach((p, j) => (j ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.closePath();
      f.forEach((p) => {
        g.moveTo(o[0], o[1]);
        g.lineTo(p[0], p[1]);
      });
      g.stroke();
    });
    const size = Math.max(2, Math.min(3.6, st.w / 330));
    shownPts.forEach((p, i) => {
      const q = see(p);
      const r = (size * 9) / q[2];
      g.fillStyle = tint[i];
      g.fillRect(q[0] - r / 2, q[1] - r / 2, r, r);
    });
  }
  reset();
  const s = stage(canvas, { draw });
  return { adjust: advance, get error() { return error; }, get start() { return startError; }, view, s };
}
