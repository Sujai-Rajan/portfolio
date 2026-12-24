// The damage bench: pick a kind of damage, and a reader running in the page tries to read what is left.
import { calm } from './stage.js';
import { SIZE, encode } from './datamatrix.js';
import { DAMAGE, shoot, hurt } from './damage.js';
import { read, CELLS, RING } from './reader.js';

const W = 440;
const H = 340;
const LABEL = 168; // width of the sticker in part.webp, 17 modules
const AT = [600, 374.5];
const TOUR = [['focus', 1], ['dim', 3], ['turn', 1], ['noise', 3], ['focus', 2], ['tilt', 3], ['small', 3], ['motion', 2]];

const load = (src) => new Promise((ok, no) => {
  const i = new Image();
  i.onload = () => ok(i);
  i.onerror = no;
  i.src = src;
});
const serial = () => String(Math.floor(1e9 + Math.random() * 9e9));

export async function recovery(root) {
  const $ = (q) => root.querySelector(q);
  const view = $('[data-photo]');
  const g = view.getContext('2d');
  view.width = W * 2;
  view.height = H * 2;
  const tiles = ['flat', 'clean', 'code'].map((n) => $(`[data-${n}]`).getContext('2d'));
  const say = $('[data-say]');
  const digits = $('[data-digits]');
  const real = $('[data-real]');
  const field = $('input[name=serial]');
  const fix = $('input[name=restore]');
  const cells = [...root.querySelectorAll('td button')];

  const img = await load(new URL('../assets/work/part.webp', import.meta.url));
  const flat = document.createElement('canvas');
  flat.width = img.width;
  flat.height = img.height;
  const f = flat.getContext('2d', { willReadFrequently: true });

  let text = serial();
  let kind = 'none';
  let level = 0;
  let photo = null;
  let job = 0;

  const grey = (d) => Float32Array.from({ length: d.length / 4 }, (_, i) => d[i * 4]);
  function print() { // the code, printed on the sticker
    const m = encode(text);
    const k = LABEL / 17;
    f.drawImage(img, 0, 0);
    f.fillStyle = 'rgb(20 20 20 / .9)';
    const x0 = AT[0] - (SIZE / 2) * k;
    const y0 = AT[1] - (SIZE / 2) * k;
    m.forEach((on, i) => on && f.fillRect(x0 + (i % SIZE) * k, y0 + Math.floor(i / SIZE) * k, k + 0.15, k + 0.15));
    return { w: img.width, h: img.height, px: grey(f.getImageData(0, 0, img.width, img.height).data), at: AT, scale: (6 * 17) / LABEL };
  }
  let scene = print();

  const scratch = document.createElement('canvas');
  function picture(ctx, p, w, h, smooth = true) {
    scratch.width = p.w;
    scratch.height = p.h;
    const s = scratch.getContext('2d');
    const d = s.createImageData(p.w, p.h);
    p.px.forEach((v, i) => { d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = 255; });
    s.putImageData(d, 0, 0);
    ctx.imageSmoothingEnabled = smooth;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(scratch, 0, 0, w, h);
  }
  const span = (px, k = 255) => { // stretch to full black and white, so dark crops can be seen
    let lo = 1e9;
    let hi = -1e9;
    for (const v of px) { if (v < lo) lo = v; if (v > hi) hi = v; }
    return Float32Array.from(px, (v) => ((v - lo) / (hi - lo || 1)) * k);
  };
  const blank = (ctx) => { ctx.fillStyle = '#0a0d0b'; ctx.fillRect(0, 0, 160, 160); };

  function outline(q, got) {
    g.strokeStyle = got ? '#4be37a' : '#ff8a3d';
    g.lineWidth = 5;
    g.lineJoin = 'round';
    g.beginPath();
    const c = [0, 1].map((k) => q.reduce((s, p) => s + p[k], 0) / 4);
    q.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo']((c[0] + (x - c[0]) * 1.16) * 2, (c[1] + (y - c[1]) * 1.16) * 2));
    g.closePath();
    g.stroke();
    // the answer, next to what it was read from
    const word = got || 'No read';
    g.font = '650 34px Archivo, sans-serif';
    const w = g.measureText(word).width + 36;
    const top = Math.min(...q.map((p) => p[1]));
    const x = Math.min(W * 2 - w - 12, Math.max(12, c[0] * 2 - w / 2));
    const y = Math.max(12, (c[1] + (top - c[1]) * 1.16) * 2 - 76);
    g.fillStyle = 'rgb(5 8 6 / .82)';
    g.beginPath();
    g.roundRect(x, y, w, 54, 27);
    g.fill();
    g.fillStyle = g.strokeStyle;
    g.fillText(word, x + 18, y + 39);
  }

  function result(got, ms) {
    picture(g, photo.small || photo, W * 2, H * 2, !photo.small);
    if (got.quad) outline(got.quad, got.text);
    const [a, b, c] = tiles;
    tiles.forEach(blank);
    if (got.flat) picture(a, { ...got.flat, px: span(got.flat.px) }, 160, 160);
    if (got.clean) picture(b, { w: CELLS, h: CELLS, px: span(got.clean) }, 160, 160, false);
    else if (got.flat && got.text) picture(b, { ...got.flat, px: span(got.flat.px) }, 160, 160);
    if (got.text) {
      const k = 160 / CELLS;
      c.fillStyle = '#f3f6f3';
      c.fillRect(0, 0, 160, 160);
      c.fillStyle = '#050806';
      encode(got.text).forEach((on, i) => on && c.fillRect(((i % SIZE) + RING) * k, (Math.floor(i / SIZE) + RING) * k, k + 0.3, k + 0.3));
    }
    digits.textContent = got.text || 'No read';
    digits.classList.toggle('miss', !got.text);
    const took = `${Math.max(1, Math.round(ms))} ms`;
    if (!got.text) say.textContent = got.quad ? 'It found the code but could not read it, so it returns nothing. It never guesses.' : 'It could not find the code, so it returns nothing. It never guesses.';
    else if (got.how === 'straight') say.textContent = got.fixed ? `Read in ${took}. The code's own error correction repaired ${got.fixed} of its 12 bytes.` : `Read in ${took}, straight from the photo.`;
    else say.textContent = `Read in ${took}, after undoing the ${got.how === 'motion' ? 'motion blur' : 'blur'}.`;
  }

  function run() {
    const d = DAMAGE.find((x) => x.id === kind);
    const amount = d ? d.at[level] : 0;
    photo = hurt(shoot(scene, W, H, kind, amount), kind, amount);
    picture(g, photo.small || photo, W * 2, H * 2, !photo.small);
    cells.forEach((b) => b.setAttribute('aria-pressed', b.dataset.kind === kind && +b.dataset.level === level));
    real.textContent = d
      ? `${d.name}, ${d.unit[level]}. On 200 real photos at this strength, classical vision alone read ${d.classic[level]}% and the full engine ${d.read[level]}%.`
      : 'No damage. The full engine read all 200 real photos.';
    clearTimeout(job);
    job = setTimeout(() => { // after the damaged photo has been painted
      const t = performance.now();
      const got = read(photo, { restore: fix.checked });
      result(got, performance.now() - t);
    }, 60);
  }

  // It works through a few kinds of damage by itself until someone takes over.
  let touring = !calm.matches;
  let seen = false;
  let step = 0;
  setInterval(() => {
    if (!touring || !seen || document.hidden) return;
    [kind, level] = TOUR[step++ % TOUR.length];
    run();
  }, 3000);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; }, { threshold: 0.35 }).observe(view);
  const mine = () => {
    touring = false;
    say.setAttribute('aria-live', 'polite');
  };

  cells.forEach((b) => b.addEventListener('click', () => {
    mine();
    const again = kind === b.dataset.kind && level === +b.dataset.level;
    kind = again ? 'none' : b.dataset.kind;
    level = again ? 0 : +b.dataset.level;
    run();
  }));
  // one stop for the Tab key, arrows move between the cells
  const turn = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 };
  root.querySelector('tbody').addEventListener('keydown', (e) => {
    const next = cells[cells.indexOf(e.target) + turn[e.key]];
    if (!(e.key in turn)) return;
    e.preventDefault();
    if (next) next.focus();
  });
  root.querySelector('tbody').addEventListener('focusin', (e) => {
    cells.forEach((b) => { b.tabIndex = b === e.target ? 0 : -1; });
  });
  $('[data-none]').addEventListener('click', () => { mine(); kind = 'none'; level = 0; run(); });
  fix.addEventListener('change', () => { mine(); run(); });
  field.value = text;
  field.addEventListener('focus', mine);
  field.addEventListener('input', () => {
    field.value = field.value.replace(/\D/g, '').slice(0, 10);
    if (field.value.length < 10) return;
    text = field.value;
    scene = print();
    run();
  });
  field.addEventListener('blur', () => { field.value = text; });
  run();
  return { set(k, l) { mine(); kind = k; level = l; run(); }, get text() { return digits.textContent; }, get truth() { return text; } };
}
