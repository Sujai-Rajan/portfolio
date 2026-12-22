// A small data-matrix reader that really runs: warp, light, blur, threshold,
// find the corners, sample the grid. The visitor can try to break it.
import { CODES, codeBits } from './codes.js';
import { noise, clamp } from './stage.js';

const N = 220; // side of the working image, in pixels
const NAME = 'linker';
const MODULES = CODES[NAME].n;
const TRUTH = codeBits(NAME);
// This symbol carries 28 error-correction codewords, so any 14 damaged ones can be
// repaired. One wrong module spoils one codeword at most: 14 or fewer always reads.
const REPAIR = 14;

function homography(from, to) {
  // solve the 8 unknowns that send four points to four points
  const A = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i];
    const [u, v] = to[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    if (Math.abs(A[c][c]) < 1e-10) return null;
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
    }
  }
  return [...A.map((row, i) => row[8] / row[i]), 1];
}
const apply = (h, x, y) => {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
};

function integral(src) {
  const s = new Float64Array((N + 1) * (N + 1));
  for (let y = 0; y < N; y++) {
    let row = 0;
    for (let x = 0; x < N; x++) {
      row += src[y * N + x];
      s[(y + 1) * (N + 1) + x + 1] = s[y * (N + 1) + x + 1] + row;
    }
  }
  return s;
}
function boxMean(s, x, y, r) {
  const x0 = Math.max(0, x - r);
  const y0 = Math.max(0, y - r);
  const x1 = Math.min(N, x + r + 1);
  const y1 = Math.min(N, y + r + 1);
  const w = N + 1;
  return (s[y1 * w + x1] - s[y0 * w + x1] - s[y1 * w + x0] + s[y0 * w + x0]) / ((x1 - x0) * (y1 - y0));
}
function box(src, r) {
  if (r < 1) return src;
  const s = integral(src);
  const out = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) out[y * N + x] = boxMean(s, x, y, r);
  return out;
}

export function reader(root) {
  const views = Object.fromEntries([...root.querySelectorAll('canvas')].map((c) => [c.dataset.view, c]));
  for (const c of Object.values(views)) c.width = c.height = N;
  const main = views.camera;
  const say = root.querySelector('[data-say]');
  const ctl = (n) => root.querySelector(`[name=${n}]`);
  const grain = Float32Array.from({ length: N * N }, noise);
  const lamp = { x: 0.8, y: 0.2 };
  let turn = 0.16;

  function photograph() {
    const tilt = +ctl('tilt').value / 100;
    const glare = +ctl('glare').value / 100;
    const soft = +ctl('blur').value;
    // the label, in 3D, turned and tipped away from the camera
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const t = tilt * 0.8;
    const place = ([x, y]) => {
      const u = x * c - y * s;
      const v = x * s + y * c;
      const z = 3.2 + v * Math.sin(t);
      return [N / 2 + (u / z) * N * 0.98, N / 2 + ((v * Math.cos(t)) / z) * N * 0.98];
    };
    const quad = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(place);
    const back = homography(quad, [[0, 0], [MODULES, 0], [MODULES, MODULES], [0, MODULES]]);
    let img = new Float32Array(N * N);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const [u, v] = apply(back, x + 0.5, y + 0.5);
        let k = 0.24; // board
        if (u > -2.6 && v > -2.6 && u < MODULES + 2.6 && v < MODULES + 2.6) {
          k = 0.86; // label
          if (u >= 0 && v >= 0 && u < MODULES && v < MODULES && TRUTH[v | 0][u | 0] === '1') k = 0.1;
        }
        const lit = 0.62 + 0.3 * (1 - Math.hypot(x / N - lamp.x, y / N - lamp.y));
        const d2 = (x / N - lamp.x) ** 2 + (y / N - lamp.y) ** 2;
        img[y * N + x] = k * lit + glare * 1.05 * Math.exp(-d2 / 0.035) + glare * 0.3 * Math.exp(-d2 / 0.2);
      }
    }
    for (let i = 0; i < 2; i++) img = box(img, soft);
    for (let i = 0; i < img.length; i++) img[i] = clamp(img[i] + grain[i] * 0.022, 0, 1);
    return img;
  }

  function threshold(img) {
    const bin = new Uint8Array(N * N);
    if (ctl('local').checked) {
      // compare each pixel with its own neighbourhood
      const s = integral(img);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) bin[y * N + x] = img[y * N + x] < boxMean(s, x, y, 13) - 0.045 ? 1 : 0;
      return bin;
    }
    // Otsu: one level for the whole picture
    const h = new Float64Array(256);
    for (const v of img) h[(v * 255) | 0]++;
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += i * h[i];
    let wb = 0;
    let sb = 0;
    let best = -1;
    let level = 127;
    for (let i = 0; i < 256; i++) {
      wb += h[i];
      if (!wb || wb === N * N) continue;
      sb += i * h[i];
      const between = wb * (N * N - wb) * (sb / wb - (sum - sb) / (N * N - wb)) ** 2;
      if (between > best) {
        best = between;
        level = i;
      }
    }
    for (let i = 0; i < bin.length; i++) bin[i] = img[i] * 255 <= level ? 1 : 0;
    return bin;
  }

  function findCorners(bin) {
    // close the gaps between modules, then take the blob nearest the middle
    const grow = (src, r, all) => {
      const s = integral(src);
      const out = new Uint8Array(N * N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const m = boxMean(s, x, y, r);
        out[y * N + x] = all ? (m > 0.999 ? 1 : 0) : m > 0 ? 1 : 0;
      }
      return out;
    };
    // drop specks first
    const s0 = integral(bin);
    const clean = new Uint8Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) clean[y * N + x] = bin[y * N + x] && boxMean(s0, x, y, 1) > 0.4 ? 1 : 0;
    const blob = grow(grow(clean, 4, false), 4, true);
    const seen = new Uint8Array(N * N);
    let best = null;
    for (let i = 0; i < blob.length; i++) {
      if (!blob[i] || seen[i]) continue;
      const q = [i];
      seen[i] = 1;
      let edge = false;
      for (let k = 0; k < q.length; k++) {
        const x = q[k] % N;
        const y = (q[k] / N) | 0;
        if (x < 2 || y < 2 || x > N - 3 || y > N - 3) edge = true;
        for (const j of [x > 0 ? q[k] - 1 : -1, x < N - 1 ? q[k] + 1 : -1, q[k] - N, q[k] + N]) {
          if (j >= 0 && j < blob.length && blob[j] && !seen[j]) {
            seen[j] = 1;
            q.push(j);
          }
        }
      }
      if (!edge && (!best || q.length > best.length)) best = q;
    }
    if (!best || best.length < 1500) return null;
    const pts = best.map((i) => [(i % N) + 0.5, ((i / N) | 0) + 0.5]);
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    const far = (f) => pts.reduce((a, p) => (f(p) > f(a) ? p : a));
    const a = far((p) => (p[0] - cx) ** 2 + (p[1] - cy) ** 2);
    const c = far((p) => (p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2);
    const side = (p) => (c[0] - a[0]) * (p[1] - a[1]) - (c[1] - a[1]) * (p[0] - a[0]);
    const b = far((p) => -side(p));
    const d = far(side);
    return refine(pts, [a, b, c, d]);
  }

  // The corner between the two dashed edges is blank, so the farthest points miss it.
  // Fit a line to the outermost points of each side and intersect the lines instead.
  function refine(pts, quad) {
    const lines = quad.map((p, i) => {
      const q = quad[(i + 1) % 4];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const ux = (q[0] - p[0]) / len;
      const uy = (q[1] - p[1]) / len;
      const bins = new Array(24).fill(null);
      for (const [x, y] of pts) {
        const t = ((x - p[0]) * ux + (y - p[1]) * uy) / len;
        const out = (x - p[0]) * uy - (y - p[1]) * ux;
        const k = Math.floor(((t - 0.1) / 0.8) * bins.length);
        if (k >= 0 && k < bins.length && out > -len * 0.3 && (!bins[k] || out > bins[k][1])) bins[k] = [t * len, out];
      }
      let use = bins.filter(Boolean);
      let m = 0;
      let c = 0;
      for (let round = 0; round < 6 && use.length > 3; round++) {
        const mt = use.reduce((s, v) => s + v[0], 0) / use.length;
        const mo = use.reduce((s, v) => s + v[1], 0) / use.length;
        m = use.reduce((s, v) => s + (v[0] - mt) * (v[1] - mo), 0) / (use.reduce((s, v) => s + (v[0] - mt) ** 2, 0) || 1);
        c = mo - m * mt;
        // drop the point that falls furthest inside the line
        const worst = use.reduce((w, v) => (v[1] - m * v[0] - c < w[1] - m * w[0] - c ? v : w));
        if (worst[1] - m * worst[0] - c > -0.9) break;
        use = use.filter((v) => v[1] - m * v[0] - c > -0.9);
      }
      c += 0.5; // pixel centres sit half a step inside the edge
      return { x: p[0] + uy * c, y: p[1] - ux * c, dx: ux + uy * m, dy: uy - ux * m };
    });
    return lines.map((l, i) => {
      const k = lines[(i + 3) % 4];
      const den = k.dx * l.dy - k.dy * l.dx;
      if (Math.abs(den) < 1e-6) return quad[i];
      const t = ((l.x - k.x) * l.dy - (l.y - k.y) * l.dx) / den;
      return [k.x + k.dx * t, k.y + k.dy * t];
    });
  }

  function sample(bin, quad) {
    const grid = [[0, 0], [MODULES, 0], [MODULES, MODULES], [0, MODULES]];
    let best = null;
    for (let r = 0; r < 4; r++) {
      const q = quad.map((_, i) => quad[(i + r) % 4]);
      const h = homography(grid, q);
      if (!h) continue;
      const bits = [];
      for (let y = 0; y < MODULES; y++) {
        const row = [];
        for (let x = 0; x < MODULES; x++) {
          let v = 0;
          for (const [ox, oy] of [[0.5, 0.5], [0.32, 0.5], [0.68, 0.5], [0.5, 0.32], [0.5, 0.68]]) {
            const [px, py] = apply(h, x + ox, y + oy);
            v += bin[clamp(py | 0, 0, N - 1) * N + clamp(px | 0, 0, N - 1)];
          }
          row.push(v >= 3 ? 1 : 0);
        }
        bits.push(row);
      }
      // the solid L sits on the left and along the bottom
      let l = 0;
      for (let i = 0; i < MODULES; i++) l += bits[i][0] + bits[MODULES - 1][i];
      if (!best || l > best.l) best = { l, bits, quad: q };
    }
    return best;
  }

  function show(canvas, f) {
    const g = canvas.getContext('2d');
    const im = g.createImageData(N, N);
    for (let i = 0; i < N * N; i++) {
      const v = f(i);
      im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v;
      im.data[i * 4 + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return g;
  }

  function run() {
    const img = photograph();
    const smooth = box(img, 1);
    const bin = threshold(smooth);
    const quad = findCorners(bin);
    const res = quad && sample(bin, quad);
    let wrong = MODULES * MODULES;
    const g = show(main, (i) => img[i] * 255);
    show(views.binary, (i) => (bin[i] ? 12 : 250));

    const gg = views.grid.getContext('2d');
    gg.fillStyle = '#fbfbf8';
    gg.fillRect(0, 0, N, N);
    if (res) {
      wrong = 0;
      const m = (N - 16) / MODULES;
      for (let y = 0; y < MODULES; y++) {
        for (let x = 0; x < MODULES; x++) {
          const on = res.bits[y][x];
          const bad = on !== +TRUTH[y][x];
          wrong += bad;
          if (!on && !bad) continue;
          gg.fillStyle = bad ? '#ff3d1f' : '#0a0d0e';
          gg.fillRect(8 + x * m, 8 + y * m, m + 0.4, m + 0.4);
        }
      }
    }
    const read = wrong <= REPAIR;
    if (quad) {
      g.strokeStyle = read ? '#ffe600' : '#ff5a36';
      g.lineWidth = 3;
      g.beginPath();
      (res ? res.quad : quad).forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
      g.closePath();
      g.stroke();
    }
    root.classList.toggle('read', read);
    const why = !quad ? 'It can\'t find the corners.' : `${wrong} of ${MODULES * MODULES} modules are wrong, and it can always repair ${REPAIR}.`;
    say.textContent = read
      ? `Read. ${wrong ? `${wrong} wrong module${wrong > 1 ? 's' : ''}, repaired by the code itself.` : 'Every module is right.'}`
      : `No read. ${why}`;
    return { read, wrong, quad };
  }

  let queued = false;
  const ask = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      run();
    });
  };
  root.addEventListener('input', ask);
  let drag = false;
  const move = (e) => {
    const b = main.getBoundingClientRect();
    lamp.x = clamp((e.clientX - b.left) / b.width, 0, 1);
    lamp.y = clamp((e.clientY - b.top) / b.height, 0, 1);
    ask();
  };
  main.addEventListener('pointerdown', (e) => {
    drag = true;
    main.setPointerCapture(e.pointerId);
    move(e);
  });
  main.addEventListener('pointermove', (e) => (drag || e.pointerType === 'mouse') && move(e));
  for (const n of ['pointerup', 'pointercancel']) main.addEventListener(n, () => (drag = false));
  run();
  return { run, lamp };
}
