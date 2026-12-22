// Finds and reads one Data Matrix label in a grey photo. Classical vision only, no networks:
// find the label, line up the code's fixed border, sample it, and if that fails, undo the blur.
// Pictures are { w, h, px } with px in 0..255.
import { SIZE, border, decode } from './datamatrix.js';

export const RING = 2; // modules of white label kept around the code
export const CELLS = SIZE + RING * 2;
const SUB = 4; // samples per module, each way

const at = (p, x, y) => {
  x = Math.min(p.w - 1.001, Math.max(0, x));
  y = Math.min(p.h - 1.001, Math.max(0, y));
  const i = x | 0;
  const j = y | 0;
  const f = x - i;
  const g = y - j;
  const k = j * p.w + i;
  return (p.px[k] * (1 - f) + p.px[k + 1] * f) * (1 - g) + (p.px[k + p.w] * (1 - f) + p.px[k + p.w + 1] * f) * g;
};

function box(p, r) {
  const { w, h } = p;
  const a = new Float32Array(w * h);
  const b = new Float32Array(w * h);
  const n = 2 * r + 1;
  const pass = (src, dst, len, lines, step, stride) => {
    for (let l = 0; l < lines; l++) {
      const o = l * stride;
      let s = src[o] * (r + 1);
      for (let i = 0; i < r; i++) s += src[o + Math.min(len - 1, i) * step];
      for (let i = 0; i < len; i++) {
        s += src[o + Math.min(len - 1, i + r) * step];
        dst[o + i * step] = s / n;
        s -= src[o + Math.max(0, i - r) * step];
      }
    }
  };
  pass(p.px, a, w, h, 1, w);
  pass(a, b, h, w, w, 1);
  return { w, h, px: b };
}

// max filter then min filter: fills the dark modules in, so the label becomes one bright block
function close(p, r) {
  const { w, h } = p;
  const run = (src, len, lines, step, stride, pick) => {
    const dst = new Float32Array(w * h);
    for (let l = 0; l < lines; l++) {
      for (let i = 0; i < len; i++) {
        let v = src[l * stride + i * step];
        for (let k = Math.max(0, i - r); k <= Math.min(len - 1, i + r); k++) v = pick(v, src[l * stride + k * step]);
        dst[l * stride + i * step] = v;
      }
    }
    return dst;
  };
  let a = p.px;
  for (const pick of [Math.max, Math.min]) a = run(run(a, w, h, 1, w, pick), h, w, w, 1, pick);
  return { w, h, px: a };
}

// Bright four-sided blocks of a sensible size, best first.
export function find(photo) {
  const small = { w: photo.w >> 1, h: photo.h >> 1 };
  small.px = new Float32Array(small.w * small.h);
  for (let y = 0; y < small.h; y++) {
    for (let x = 0; x < small.w; x++) {
      const k = y * 2 * photo.w + x * 2;
      small.px[y * small.w + x] = (photo.px[k] + photo.px[k + 1] + photo.px[k + photo.w] + photo.px[k + photo.w + 1]) / 4;
    }
  }
  const soft = box(small, 1);
  const full = close(soft, 6);
  const sorted = Float32Array.from(full.px).sort();
  const lo = sorted[(sorted.length * 0.02) | 0];
  const hi = sorted[(sorted.length * 0.997) | 0];
  const { w, h } = small;
  const out = [];
  const stack = new Int32Array(w * h);
  for (let level = 1; level < 12; level++) {
    const cut = lo + ((hi - lo) * level) / 12;
    const seen = new Uint8Array(w * h);
    for (let s = 0; s < w * h; s++) {
      if (seen[s] || full.px[s] < cut) continue;
      let top = 0;
      let n = 0;
      let edge = false;
      const first = [];
      stack[top++] = s;
      seen[s] = 1;
      const far = new Float64Array(16).fill(-1e9); // furthest point in 16 directions
      const pts = new Array(16);
      while (top) {
        const k = stack[--top];
        const x = k % w;
        const y = (k / w) | 0;
        n++;
        if (n < 9000) first.push(k);
        if (!x || !y || x === w - 1 || y === h - 1) edge = true;
        for (let d = 0; d < 16; d++) {
          const v = x * COS[d] + y * SIN[d];
          if (v > far[d]) { far[d] = v; pts[d] = [x, y]; }
        }
        if (x && !seen[k - 1] && full.px[k - 1] >= cut) { seen[k - 1] = 1; stack[top++] = k - 1; }
        if (x < w - 1 && !seen[k + 1] && full.px[k + 1] >= cut) { seen[k + 1] = 1; stack[top++] = k + 1; }
        if (y && !seen[k - w] && full.px[k - w] >= cut) { seen[k - w] = 1; stack[top++] = k - w; }
        if (y < h - 1 && !seen[k + w] && full.px[k + w] >= cut) { seen[k + w] = 1; stack[top++] = k + w; }
      }
      if (edge || n < 700 || n > 7000) continue;
      const q = quad(first, w);
      if (!q) continue;
      const area = Math.abs(shoelace(q));
      const fill = Math.min(area / n, n / area);
      const side = [0, 1, 2, 3].map((i) => Math.hypot(q[i][0] - q[(i + 1) % 4][0], q[i][1] - q[(i + 1) % 4][1]));
      const even = Math.min(...side) / Math.max(...side);
      if (fill < 0.8 || even < 0.45) continue;
      // a code has a lot going on inside the block
      let sum = 0;
      let sq = 0;
      for (const k of first) { sum += soft.px[k]; sq += soft.px[k] ** 2; }
      const busy = Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2)) / (hi - lo + 1);
      out.push({ quad: q.map(([x, y]) => [x * 2 + 0.5, y * 2 + 0.5]), score: fill * even * Math.min(1, busy * 5) });
    }
  }
  out.sort((a, b) => b.score - a.score);
  const kept = [];
  for (const c of out) if (kept.length < 3 && c.score > 0.12) kept.push(c.quad);
  return kept;
}
const COS = Array.from({ length: 16 }, (_, i) => Math.cos((i * Math.PI) / 8));
const SIN = Array.from({ length: 16 }, (_, i) => Math.sin((i * Math.PI) / 8));
const shoelace = (q) => q.reduce((s, [x, y], i) => s + x * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * y, 0) / 2;

// Four sides fitted to the outline of a block, clockwise from the side nearest the top left.
function quad(cells, w) {
  let mx = 0;
  let my = 0;
  for (const k of cells) { mx += k % w; my += (k / w) | 0; }
  mx /= cells.length;
  my /= cells.length;
  // outline as distance by angle
  const N = 120;
  const rim = new Float64Array(N);
  for (const k of cells) {
    const x = (k % w) - mx;
    const y = ((k / w) | 0) - my;
    const a = ((Math.atan2(y, x) / (2 * Math.PI) + 1) * N) % N | 0;
    rim[a] = Math.max(rim[a], Math.hypot(x, y));
  }
  const pts = [];
  for (let i = 0; i < N; i++) if (rim[i]) { const a = ((i + 0.5) * 2 * Math.PI) / N; pts.push([rim[i] * Math.cos(a), rim[i] * Math.sin(a)]); }
  if (pts.length < 90) return null;
  // the turn that makes the tightest box
  let best = null;
  for (let d = 0; d < 90; d += 1.5) {
    const c = Math.cos((d * Math.PI) / 180);
    const s = Math.sin((d * Math.PI) / 180);
    let a = 1e9; let b = -1e9; let e = 1e9; let f = -1e9;
    for (const [x, y] of pts) {
      const u = x * c + y * s;
      const v = y * c - x * s;
      if (u < a) a = u;
      if (u > b) b = u;
      if (v < e) e = v;
      if (v > f) f = v;
    }
    const area = (b - a) * (f - e);
    if (!best || area < best.area) best = { area, c, s, a, b, e, f };
  }
  // a straight line through the middle of each side, so a tilted label keeps its shape
  const { c, s, a, b, e, f } = best;
  const uv = pts.map(([x, y]) => [x * c + y * s, y * c - x * s]);
  const fit = (list) => { // v = m u + k
    const n = list.length;
    if (n < 4) return null;
    let su = 0; let sv = 0; let suu = 0; let suv = 0;
    for (const [u, v] of list) { su += u; sv += v; suu += u * u; suv += u * v; }
    const m = (n * suv - su * sv) / (n * suu - su * su || 1);
    return [m, (sv - m * su) / n];
  };
  const mu = (a + b) / 2; const mv = (e + f) / 2; const hu = (b - a) / 2; const hv = (f - e) / 2;
  const side = (test, swap) => fit(uv.filter(test).map(([u, v]) => (swap ? [v, u] : [u, v])));
  const mid = 0.62;
  const wide = (u, v) => Math.abs((u - mu) / hu) > Math.abs((v - mv) / hv);
  const T = side(([u, v]) => !wide(u, v) && v < mv && Math.abs(u - mu) < hu * mid);
  const B = side(([u, v]) => !wide(u, v) && v > mv && Math.abs(u - mu) < hu * mid);
  const L = side(([u, v]) => wide(u, v) && u < mu && Math.abs(v - mv) < hv * mid, true);
  const R = side(([u, v]) => wide(u, v) && u > mu && Math.abs(v - mv) < hv * mid, true);
  if (!T || !B || !L || !R) return null;
  const cross = ([m1, k1], [m2, k2]) => { const u = (m2 * k1 + k2) / (1 - m1 * m2); return [u, m1 * u + k1]; };
  return [cross(T, L), cross(T, R), cross(B, R), cross(B, L)].map(([u, v]) => [mx + u * c - v * s, my + u * s + v * c]);
}

// maps the unit square onto a quad (top left, top right, bottom right, bottom left)
export function square(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2; const dx2 = x3 - x2; const sx = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2; const dy2 = y3 - y2; const sy = y0 - y1 + y2 - y3;
  const d = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / d;
  const h = (dx1 * sy - sx * dy1) / d;
  const m = [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
  return (u, v) => { const z = m[6] * u + m[7] * v + 1; return [(m[0] * u + m[1] * v + m[2]) / z, (m[3] * u + m[4] * v + m[5]) / z]; };
}

// The border and the white around it are always the same, so they show where the code is.
const KNOWN = [];
for (let r = -1; r <= SIZE; r++) {
  for (let c = -1; c <= SIZE; c++) {
    const out = r < 0 || c < 0 || r === SIZE || c === SIZE;
    const v = out ? 0 : border(r, c);
    if (v >= 0) KNOWN.push([(c + 0.5) / SIZE, (r + 0.5) / SIZE, v ? -1 : 1]);
  }
}
{
  const m = KNOWN.reduce((s, k) => s + k[2], 0) / KNOWN.length;
  KNOWN.forEach((k) => { k[2] -= m; });
  const n = Math.sqrt(KNOWN.reduce((s, k) => s + k[2] ** 2, 0));
  KNOWN.forEach((k) => { k[2] /= n; });
}
function match(p, q) {
  const to = square(q);
  let s = 0; let sq = 0; let dot = 0;
  for (const [u, v, t] of KNOWN) {
    const [x, y] = to(u, v);
    const g = at(p, x, y);
    s += g;
    sq += g * g;
    dot += g * t;
  }
  return dot / Math.sqrt(sq - (s * s) / KNOWN.length + 4);
}

function align(soft, label) {
  const mid = (q) => [q.reduce((s, p) => s + p[0], 0) / 4, q.reduce((s, p) => s + p[1], 0) / 4];
  const [cx, cy] = mid(label);
  const turn = (q, dx, dy, k, a = 0) => {
    const c = Math.cos(a) * k;
    const s = Math.sin(a) * k;
    return q.map(([x, y]) => [cx + dx + (x - cx) * c - (y - cy) * s, cy + dy + (x - cx) * s + (y - cy) * c]);
  };
  const size = Math.sqrt(Math.abs(shoelace(label)));
  const tries = [];
  for (let r = 0; r < 4; r++) {
    const q = [0, 1, 2, 3].map((i) => label[(i + r) % 4]);
    let best = { s: -1 };
    for (const k of [0.6, 0.66, 0.705, 0.75, 0.82]) {
      for (const dx of [-0.07, -0.035, 0, 0.035, 0.07]) {
        for (const dy of [-0.07, -0.035, 0, 0.035, 0.07]) {
          const t = turn(q, dx * size, dy * size, k);
          const s = match(soft, t);
          if (s > best.s) best = { s, q: t };
        }
      }
    }
    tries.push(best);
  }
  tries.sort((a, b) => b.s - a.s);
  for (const t of tries.slice(0, 2)) {
    for (let step = size * 0.03; step > 0.12; step *= 0.6) {
      for (let again = 0; again < 3; again++) {
        let moved = false;
        const c = mid(t.q);
        const go = (q) => { const s = match(soft, q); if (s > t.s + 1e-6) { t.s = s; t.q = q; moved = true; return true; } return false; };
        for (const d of [-step, step]) {
          go(t.q.map(([x, y]) => [x + d, y]));
          go(t.q.map(([x, y]) => [x, y + d]));
          go(t.q.map(([x, y]) => [x + ((x - c[0]) * d) / size, y + ((y - c[1]) * d) / size]));
          go(t.q.map(([x, y]) => [x - ((y - c[1]) * d) / size, y + ((x - c[0]) * d) / size]));
          for (let i = 0; i < 4; i++) {
            go(t.q.map((p, j) => (i === j ? [p[0] + d, p[1]] : p)));
            go(t.q.map((p, j) => (i === j ? [p[0], p[1] + d] : p)));
          }
        }
        if (!moved) break;
      }
    }
  }
  return tries.slice(0, 2).sort((a, b) => b.s - a.s);
}

// the code pulled flat, with RING modules of label on every side
function flatten(p, q) {
  const n = CELLS * SUB;
  const to = square(q);
  const px = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const [x, y] = to(((i + 0.5) / SUB - RING) / SIZE, ((j + 0.5) / SUB - RING) / SIZE);
      px[j * n + i] = at(p, x, y);
    }
  }
  return { w: n, h: n, px };
}

const inside = (r, c) => r >= 0 && c >= 0 && r < SIZE && c < SIZE;
const cell = (r, c) => (r + RING) * CELLS + c + RING;

// Black or white for each module, judged against what is around it so uneven light matters less.
function threshold(v, reach) {
  const out = new Uint8Array(SIZE * SIZE);
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      let lo = 1e9;
      let hi = -1e9;
      for (let y = Math.max(-1, r - reach); y <= Math.min(SIZE, r + reach); y++) {
        for (let x = Math.max(-1, c - reach); x <= Math.min(SIZE, c + reach); x++) {
          const g = v[cell(y, x)];
          if (g < lo) lo = g;
          if (g > hi) hi = g;
        }
      }
      out[r * SIZE + c] = v[cell(r, c)] < (lo + hi) / 2 ? 1 : 0;
    }
  }
  return out;
}
function tryRead(v) {
  for (const reach of [12, 3, 2]) {
    const bits = threshold(v, reach);
    let ok = 0;
    let n = 0;
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const b = border(r, c);
        if (b >= 0) { n++; if (b === bits[r * SIZE + c]) ok++; }
      }
    }
    if (ok / n < 0.8) continue; // the border has to look like a border
    const got = decode(bits);
    if (got) return got;
  }
  return null;
}
function means(flat) {
  const v = new Float32Array(CELLS * CELLS);
  for (let r = 0; r < CELLS; r++) {
    for (let c = 0; c < CELLS; c++) {
      let s = 0;
      for (let y = 1; y < SUB - 1; y++) for (let x = 1; x < SUB - 1; x++) s += flat.px[(r * SUB + y) * flat.w + c * SUB + x];
      v[r * CELLS + c] = s / (SUB - 2) ** 2;
    }
  }
  return v;
}

// Kinds of blur to try, as weighted points in photo pixels.
const BLURS = [];
for (const s of [1, 1.8, 2.5, 3.2, 4]) {
  const pts = [];
  for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) pts.push([x * s * 0.8, y * s * 0.8, Math.exp(-(x * x + y * y) * 0.32)]);
  BLURS.push({ kind: 'blur', pts });
}
for (const len of [6, 9.5, 15, 21]) {
  for (const a of [0, 45, 90, 135]) {
    const n = Math.ceil(len / 1.2);
    const c = Math.cos((a * Math.PI) / 180);
    const s = Math.sin((a * Math.PI) / 180);
    BLURS.push({ kind: 'motion', pts: Array.from({ length: n }, (_, i) => { const d = ((i + 0.5) / n - 0.5) * len; return [d * c, d * s, 1]; }) });
  }
}

// Which module brightnesses, blurred this way, give the picture we got? Least squares over all of them.
function unblur(flat, q, blur) {
  const to = square(q);
  const e = 0.02;
  const [ax, ay] = to(0.5 - e, 0.5); const [bx, by] = to(0.5 + e, 0.5);
  const [cx, cy] = to(0.5, 0.5 - e); const [dx, dy] = to(0.5, 0.5 + e);
  const k = SIZE / (2 * e) / SIZE / SIZE; // photo pixels per module
  const m = [(bx - ax) * k, (dx - cx) * k, (by - ay) * k, (dy - cy) * k];
  const det = m[0] * m[3] - m[1] * m[2];
  const total = blur.pts.reduce((s, p) => s + p[2], 0);
  const pts = blur.pts.map(([x, y, w]) => [(m[3] * x - m[1] * y) / det, (m[0] * y - m[2] * x) / det, w / total]);
  // Every sample in a cell sees the same pattern of neighbours, so work that out once per sub-position.
  const N = CELLS;
  const views = [];
  for (let sy = 0; sy < SUB; sy++) {
    for (let sx = 0; sx < SUB; sx++) {
      const near = new Map();
      for (const [px, py, w] of pts) {
        for (const ox of [-0.25, 0.25]) {
          for (const oy of [-0.25, 0.25]) {
            const x = Math.floor((sx + 0.5) / SUB - px + ox * 0.5);
            const y = Math.floor((sy + 0.5) / SUB - py + oy * 0.5);
            const id = (y + 50) * 100 + x + 50;
            near.set(id, (near.get(id) || 0) + w / 4);
          }
        }
      }
      views.push([sx, sy, [...near].map(([id, w]) => [id % 100 - 50, Math.floor(id / 100) - 50, w])]);
    }
  }
  const M = N * N;
  const A = new Float64Array(M * M);
  const b = new Float64Array(M);
  const idx = new Int32Array(200);
  const wt = new Float64Array(200);
  const rows = [];
  for (let r = 1; r < N - 1; r++) {
    for (let c = 1; c < N - 1; c++) {
      for (const [sx, sy, near] of views) {
        let n = 0;
        for (const [x, y, w] of near) {
          idx[n] = Math.min(N - 1, Math.max(0, r + y)) * N + Math.min(N - 1, Math.max(0, c + x));
          wt[n++] = w;
        }
        const g = flat.px[(r * SUB + sy) * flat.w + c * SUB + sx];
        for (let i = 0; i < n; i++) {
          const o = idx[i] * M;
          for (let j = 0; j < n; j++) A[o + idx[j]] += wt[i] * wt[j];
          b[idx[i]] += wt[i] * g;
        }
      }
    }
  }
  // what is already known: white around the code, and the border itself
  const v0 = means(flat);
  let white = 0;
  let nw = 0;
  for (let i = -1; i <= SIZE; i++) for (const [r, c] of [[-1, i], [SIZE, i], [i, -1], [i, SIZE]]) { white += v0[cell(r, c)]; nw++; }
  white /= nw;
  let black = Math.min(...v0);
  let v = null;
  for (let pass = 0; pass < 3; pass++) {
    const L = Float64Array.from(A);
    const y = Float64Array.from(b);
    for (let r = -RING; r < SIZE + RING; r++) {
      for (let c = -RING; c < SIZE + RING; c++) {
        const i = cell(r, c);
        const known = inside(r, c) ? border(r, c) : 0;
        let want = (white + black) / 2;
        let pull = 0.02;
        if (known >= 0) { want = known ? black : white; pull = pass ? 0.5 : 0.1; } else if (v) {
          // lean towards plain black or white, as print is
          want = v[i] > want ? white : black;
          pull = 0.05;
        }
        L[i * M + i] += pull;
        y[i] += pull * want;
      }
    }
    v = solve(L, y, M, 5 * N + 5);
    let bs = 0; let bn = 0; let ws = 0; let wn = 0;
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) { const t = border(r, c); if (t === 1) { bs += v[cell(r, c)]; bn++; } else if (t === 0) { ws += v[cell(r, c)]; wn++; } }
    black = bs / bn;
    white = (white + ws / wn) / 2;
    rows.push(v);
  }
  return rows;
}
// Cholesky, using that far-apart modules never touch
function solve(A, b, n, band) {
  for (let j = 0; j < n; j++) {
    const from = Math.max(0, j - band);
    let d = A[j * n + j];
    for (let k = from; k < j; k++) d -= A[j * n + k] ** 2;
    d = Math.sqrt(Math.max(d, 1e-9));
    A[j * n + j] = d;
    for (let i = j + 1; i < Math.min(n, j + band + 1); i++) {
      let s = A[i * n + j];
      for (let k = Math.max(0, i - band); k < j; k++) s -= A[i * n + k] * A[j * n + k];
      A[i * n + j] = s / d;
    }
  }
  const x = Float64Array.from(b);
  for (let i = 0; i < n; i++) { for (let k = Math.max(0, i - band); k < i; k++) x[i] -= A[i * n + k] * x[k]; x[i] /= A[i * n + i]; }
  for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < Math.min(n, i + band + 1); k++) x[i] -= A[k * n + i] * x[k]; x[i] /= A[i * n + i]; }
  return x;
}

// { text, fixed, quad, flat, clean, how } or { text: null, ... } with whatever was found on the way
export function read(photo, { restore = true } = {}) {
  const soft = box(photo, 1);
  let best = null;
  for (const label of find(photo)) {
    for (const { s, q } of align(soft, label)) {
      const flat = flatten(photo, q);
      const v = means(flat);
      if (!best || s > best.s) best = { s, quad: q, flat, clean: null };
      const got = tryRead(v);
      if (got) return { ...got, quad: q, flat, clean: null, how: 'straight' };
    }
  }
  if (!best || best.s < 0.25) return { text: null, quad: null, flat: null, clean: null };
  if (restore) {
    for (const blur of BLURS) {
      const passes = unblur(best.flat, best.quad, blur);
      for (const v of passes) {
        const got = tryRead(v);
        if (got) return { ...got, quad: best.quad, flat: best.flat, clean: v, how: blur.kind };
      }
    }
  }
  return { text: null, quad: best.quad, flat: best.flat, clean: null };
}
