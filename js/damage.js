// The same eleven kinds of damage as the stress test, at the same four strengths.
// classic and read: percent of 200 real photos read at that strength, by classical vision alone and by the full reader. December 2026.
export const DAMAGE = [
  { id: 'noise', name: 'Sensor noise', unit: ['σ 5', 'σ 10', 'σ 20', 'σ 35'], at: [5, 10, 20, 35], classic: [98, 98, 98, 94], read: [100, 100, 100, 100] },
  { id: 'dim', name: 'Dim light', unit: ['×0.6', '×0.4', '×0.25', '×0.15'], at: [0.6, 0.4, 0.25, 0.15], classic: [100, 90, 30, 0], read: [100, 100, 100, 100] },
  { id: 'flat', name: 'Low contrast', unit: ['×0.6', '×0.4', '×0.25', '×0.15'], at: [0.6, 0.4, 0.25, 0.15], classic: [98, 66, 0, 0], read: [100, 100, 100, 100] },
  { id: 'jpeg', name: 'Compression', unit: ['JPEG 50', 'JPEG 30', 'JPEG 15', 'JPEG 8'], at: [50, 30, 15, 8], classic: [98, 98, 98, 98], read: [100, 100, 100, 100] },
  { id: 'turn', name: 'Rotation', unit: ['15°', '45°', '90°', '135°'], at: [15, 45, 90, 135], classic: [100, 98, 98, 98], read: [100, 100, 100, 100] },
  { id: 'tilt', name: 'Camera tilt', unit: ['to 90%', 'to 80%', 'to 65%', 'to 50%'], at: [0.9, 0.8, 0.65, 0.5], classic: [100, 98, 98, 70], read: [100, 100, 100, 100] },
  { id: 'small', name: 'Low resolution', unit: ['75%', '50%', '35%', '25%'], at: [0.75, 0.5, 0.35, 0.25], classic: [98, 98, 70, 2], read: [100, 100, 100, 100] },
  { id: 'focus', name: 'Out of focus', unit: ['σ 1 px', 'σ 2 px', 'σ 3 px', 'σ 4 px'], at: [1, 2, 3, 4], classic: [98, 3, 0, 0], read: [100, 100, 100, 82] },
  { id: 'bright', name: 'Too bright', unit: ['×1.3', '×1.6', '×2', '×2.5'], at: [1.3, 1.6, 2, 2.5], classic: [88, 42, 21, 14], read: [100, 100, 94, 80] },
  { id: 'glare', name: 'Glare', unit: ['+60', '+120', '+180', '+255'], at: [60, 120, 180, 255], classic: [96, 38, 0, 0], read: [100, 99, 77, 2] },
  { id: 'motion', name: 'Motion blur', unit: ['5 px', '9 px', '15 px', '21 px'], at: [5, 9, 15, 21], classic: [97, 0, 0, 0], read: [100, 100, 84, 0] },
];

const sample = (p, x, y) => {
  x = Math.min(p.w - 1.001, Math.max(0, x));
  y = Math.min(p.h - 1.001, Math.max(0, y));
  const i = x | 0;
  const j = y | 0;
  const k = j * p.w + i;
  const f = x - i;
  const g = y - j;
  return (p.px[k] * (1 - f) + p.px[k + 1] * f) * (1 - g) + (p.px[k + p.w] * (1 - f) + p.px[k + p.w + 1] * f) * g;
};

const fold = (v, n) => { v = Math.abs(v); return v > n - 1 ? Math.max(0, 2 * (n - 1) - v) : v; }; // mirror past the edge

// The part as the camera sees it. scene.at is the middle of the label, scale is photo pixels per scene pixel.
export function shoot(scene, w, h, kind, amount) {
  const a = ((kind === 'turn' ? amount : 0) + 4) * (Math.PI / 180); // nobody puts a part down perfectly straight
  const lean = kind === 'tilt' ? 1 - amount : 0;
  const c = Math.cos(a) / scene.scale;
  const s = Math.sin(a) / scene.scale;
  const px = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    // the far edge shrinks towards the middle
    const z = 1 - (lean * (h - y)) / h;
    for (let x = 0; x < w; x++) {
      const u = (x - w / 2) / z;
      const v = ((y - h / 2) / z) * (1 + lean * 0.25);
      px[y * w + x] = sample(scene, fold(scene.at[0] + u * c + v * s, scene.w), fold(scene.at[1] + v * c - u * s, scene.h));
    }
  }
  return { w, h, px };
}

function gauss(p, sigma) {
  const r = Math.ceil(sigma * 3);
  const k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const t = k.reduce((s, v) => s + v, 0);
  return along(along(p, k.map((v) => v / t), 1, 0), k.map((v) => v / t), 0, 1);
}
function along(p, k, dx, dy) {
  const r = (k.length - 1) / 2;
  const px = new Float32Array(p.w * p.h);
  for (let y = 0; y < p.h; y++) {
    for (let x = 0; x < p.w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += k[i + r] * p.px[Math.min(p.h - 1, Math.max(0, y + i * dy)) * p.w + Math.min(p.w - 1, Math.max(0, x + i * dx))];
      px[y * p.w + x] = s;
    }
  }
  return { w: p.w, h: p.h, px };
}

const LUMA = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const COSINE = Array.from({ length: 64 }, (_, i) => Math.cos((((i % 8) * 2 + 1) * (i >> 3) * Math.PI) / 16) * (i >> 3 ? 0.5 : Math.SQRT1_2 / 2));
function jpeg(p, quality) {
  const s = quality < 50 ? 5000 / quality : 200 - 2 * quality;
  const q = LUMA.map((v) => Math.max(1, Math.floor((v * s + 50) / 100)));
  const px = Float32Array.from(p.px);
  const a = new Float64Array(64);
  const b = new Float64Array(64);
  const turn = (src, dst, back) => { // one direction, then transposed
    for (let r = 0; r < 8; r++) for (let u = 0; u < 8; u++) { let t = 0; for (let i = 0; i < 8; i++) t += src[r * 8 + i] * (back ? COSINE[i * 8 + u] : COSINE[u * 8 + i]); dst[u * 8 + r] = t; }
  };
  for (let y = 0; y + 8 <= p.h; y += 8) {
    for (let x = 0; x + 8 <= p.w; x += 8) {
      for (let i = 0; i < 64; i++) a[i] = px[(y + (i >> 3)) * p.w + x + (i & 7)] - 128;
      turn(a, b, false);
      turn(b, a, false);
      for (let i = 0; i < 64; i++) a[i] = Math.round(a[i] / q[i]) * q[i];
      turn(a, b, true);
      turn(b, a, true);
      for (let i = 0; i < 64; i++) px[(y + (i >> 3)) * p.w + x + (i & 7)] = a[i] + 128;
    }
  }
  return { w: p.w, h: p.h, px };
}

export function hurt(photo, kind, amount, random = Math.random) {
  let p = { ...photo, px: Float32Array.from(photo.px) };
  const each = (f) => { for (let i = 0; i < p.px.length; i++) p.px[i] = f(p.px[i], i); };
  const bell = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  if (kind === 'focus') p = gauss(p, amount);
  if (kind === 'motion') p = along(p, new Array(amount).fill(1 / amount), 1, 0);
  if (kind === 'dim' || kind === 'bright') each((v) => v * amount);
  if (kind === 'flat') { const m = p.px.reduce((s, v) => s + v, 0) / p.px.length; each((v) => m + (v - m) * amount); }
  if (kind === 'glare') each((v, i) => v + amount * Math.exp(-((((i % p.w) - p.w * 0.545) ** 2 + (((i / p.w) | 0) - p.h * 0.45) ** 2) / (2 * 36 * 36))));
  if (kind === 'small') {
    const w = Math.round(p.w * amount);
    const h = Math.round(p.h * amount);
    const s = { w, h, px: new Float32Array(w * h) };
    const n = 4;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let t = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) t += sample(p, ((x + (i + 0.5) / n) / w) * p.w - 0.5, ((y + (j + 0.5) / n) / h) * p.h - 0.5); s.px[y * w + x] = Math.round(t / (n * n)); }
    each((_, i) => sample(s, (((i % p.w) + 0.5) / p.w) * w - 0.5, ((((i / p.w) | 0) + 0.5) / p.h) * h - 0.5));
    p.small = s;
  }
  // every camera adds a little noise and rounds to whole numbers
  const sigma = kind === 'noise' ? amount : 1.2;
  if (kind !== 'small') each((v) => Math.min(255, Math.max(0, Math.round(v + bell() * sigma))));
  if (kind === 'jpeg') p = jpeg(p, amount);
  return p;
}
