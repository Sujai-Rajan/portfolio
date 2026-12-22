// Finding a tagged object in 6D. The picture is a render of a parcel on a bench, and
// everything after it is done for real: threshold, find the square, read the tag,
// recover the pose.
import * as THREE from '../vendor/three.module.min.js';
import { noise, clamp } from './stage.js';
import { surfaces, softBox } from './surfaces.js';

const N = 340; // working image, pixels
const F = 450; // focal length, pixels
const SIDE = 0.1; // tag side, metres
const CELLS = 6; // 4 x 4 bits inside a black border
const BITS = ['1011', '0010', '1100', '0111'];
const dark = (x, y) => x < 1 || y < 1 || x >= 5 || y >= 5 || BITS[(y | 0) - 1][(x | 0) - 1] === '0';

const rot = (yaw, pitch, roll) => {
  const [a, b, c] = [Math.cos(yaw), Math.cos(pitch), Math.cos(roll)];
  const [d, e, f] = [Math.sin(yaw), Math.sin(pitch), Math.sin(roll)];
  // pitch after yaw after roll
  return [a * c, -a * f, d, e * d * c + b * f, -e * d * f + b * c, -e * a, -b * d * c + e * f, b * d * f + e * c, b * a];
};
const project = (R, t, [x, y, z]) => {
  const X = R[0] * x + R[1] * y + R[2] * z + t[0];
  const Y = R[3] * x + R[4] * y + R[5] * z + t[1];
  const Z = R[6] * x + R[7] * y + R[8] * z + t[2];
  return [N / 2 + (F * X) / Z, N / 2 + (F * Y) / Z];
};

function homography(from, to) {
  const A = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i];
    const [u, v] = to[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    if (Math.abs(A[c][c]) < 1e-12) return null;
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
    }
  }
  return [...A.map((row, i) => row[8] / row[i]), 1];
}
const send = (h, x, y) => {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
};

function integral(src) {
  const w = N + 1;
  const s = new Float64Array(w * w);
  for (let y = 0; y < N; y++) {
    let row = 0;
    for (let x = 0; x < N; x++) {
      row += src[y * N + x];
      s[(y + 1) * w + x + 1] = s[y * w + x + 1] + row;
    }
  }
  return s;
}
function mean(s, x, y, r) {
  const w = N + 1;
  const x0 = Math.max(0, x - r);
  const y0 = Math.max(0, y - r);
  const x1 = Math.min(N, x + r + 1);
  const y1 = Math.min(N, y + r + 1);
  return (s[y1 * w + x1] - s[y0 * w + x1] - s[y1 * w + x0] + s[y0 * w + x0]) / ((x1 - x0) * (y1 - y0));
}
function blur(src, r) {
  if (r < 1) return src;
  const s = integral(src);
  const out = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) out[y * N + x] = mean(s, x, y, r);
  return out;
}

// The bench, in the tag's own frame: x right, y down the page, z into the parcel.
function bench(tex) {
  const M = N * 2;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(M, M, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1a18);
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x4a4843);
  for (const [x, y, z, w, h, d, k] of [[1, 1, -4, 3, 1.4, 0.1, 9], [-4, 0, -1, 0.1, 3, 2, 3]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k * 0.96, k * 0.9) }));
    m.position.set(x, y, z);
    room.add(m);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(room, 0.03).texture;
  scene.environmentIntensity = 0.6;
  const lamp = new THREE.SpotLight(0xfff0d8, 9, 4, 0.75, 0.6, 1.6);
  lamp.position.set(0.55, -0.6, -1.15);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.radius = 6;
  lamp.shadow.bias = -0.0006;
  lamp.shadow.camera.near = 0.3;
  scene.add(lamp, lamp.target);

  const add = (g, m, x, y, z) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    scene.add(o);
    return o;
  };
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.8, ...o });
  const oak = tex.oak.map.clone();
  oak.needsUpdate = true;
  oak.repeat.set(2.2, 2.2);
  const top = add(new THREE.PlaneGeometry(3, 3), std({ map: oak, roughness: 0.45, color: 0xc9b9a6 }), 0, 0.3, 0.12);
  top.rotation.x = Math.PI;
  const card = std({ map: tex.card.map });
  add(softBox(0.24, 0.19, 0.12, 0.003, 0.3), card, 0, 0.012, 0.0605);
  add(softBox(0.05, 0.191, 0.1205, 0.001), std({ color: 0xcdb27c, roughness: 0.35 }), 0.09, 0.012, 0.0602);
  const other = add(softBox(0.15, 0.12, 0.07, 0.003, 0.3), card, -0.27, 0.1, 0.085);
  other.rotation.z = 0.5;
  // a roll of tape, a marker and a mug, so there are other dark shapes to reject
  const roll = add(new THREE.TorusGeometry(0.036, 0.013, 16, 48), std({ color: 0xc9a56a, roughness: 0.4 }), 0.23, 0.08, 0.108);
  roll.scale.z = 1.5;
  const pen = add(new THREE.CapsuleGeometry(0.007, 0.11, 6, 16), std({ color: 0x1b1c1b, roughness: 0.35 }), 0.2, -0.09, 0.113);
  pen.rotation.z = 0.8;
  const cup = add(new THREE.CylinderGeometry(0.038, 0.033, 0.09, 40, 1, true), std({ color: 0xe9e6dd, roughness: 0.3, side: THREE.DoubleSide }), -0.21, -0.16, 0.075);
  cup.rotation.x = -Math.PI / 2;
  const tea = add(new THREE.CircleGeometry(0.036, 40), std({ color: 0x2b170b, roughness: 0.1 }), -0.21, -0.16, 0.05);
  tea.rotation.x = Math.PI;

  const art = document.createElement('canvas');
  art.width = art.height = 512;
  const g = art.getContext('2d');
  g.fillStyle = '#efede6';
  g.fillRect(0, 0, 512, 512);
  g.fillStyle = '#121312';
  for (let y = 0; y < CELLS; y++) for (let x = 0; x < CELLS; x++) if (dark(x + 0.5, y + 0.5)) g.fillRect((x + 1) * 64 - 0.5, (y + 1) * 64 - 0.5, 65, 65);
  const map = new THREE.CanvasTexture(art);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const side = (SIDE / CELLS) * (CELLS + 2);
  const label = add(new THREE.PlaneGeometry(side, side), std({ map, roughness: 0.6 }), 0, 0, 0);
  label.rotation.x = Math.PI;
  label.castShadow = false;

  const cam = new THREE.PerspectiveCamera((2 * Math.atan(N / 2 / F) * 180) / Math.PI, 1, 0.02, 6);
  cam.matrixAutoUpdate = false;
  const flip = new THREE.Matrix4().makeScale(1, -1, -1);
  const pose = new THREE.Matrix4();
  const out = document.createElement('canvas');
  out.width = out.height = M;
  const og = out.getContext('2d', { willReadFrequently: true });
  return (R, t) => {
    // object to camera, from picture axes (y down) to the renderer's (y up)
    pose.set(R[0], R[1], R[2], t[0], R[3], R[4], R[5], t[1], R[6], R[7], R[8], t[2], 0, 0, 0, 1).premultiply(flip);
    cam.matrix.copy(pose).invert();
    cam.matrixWorldNeedsUpdate = true;
    renderer.render(scene, cam);
    renderer.shadowMap.autoUpdate = false;
    og.drawImage(renderer.domElement, 0, 0);
    return og.getImageData(0, 0, M, M).data;
  };
}

export async function pose(root) {
  const photograph = bench(await surfaces('oak', 'card'));
  const [photo, mask] = [root.querySelector('[data-view=camera]'), root.querySelector('[data-view=binary]')];
  photo.width = photo.height = N * 2; // overlay drawn sharper than the picture
  mask.width = mask.height = N;
  const small = document.createElement('canvas');
  small.width = small.height = N;
  const say = root.querySelector('[data-say]');
  const angle = root.querySelector('[data-angle]');
  const range = root.querySelector('[data-range]');
  const ctl = (n) => root.querySelector(`[name=${n}]`);
  const grain = Float32Array.from({ length: N * N }, noise);
  const truth = { yaw: 0.55, pitch: -0.42, roll: 0.2 };

  const lens = Float32Array.from({ length: N * N }, (_, i) => {
    const d = ((i % N) / N - 0.68) ** 2 + (((i / N) | 0) / N - 0.32) ** 2;
    return 0.85 * Math.exp(-d / 0.02) + 0.5 * Math.exp(-d / 0.16);
  });
  function shoot() {
    const R = rot(truth.yaw, truth.pitch, truth.roll);
    const t = [0, 0.006, +ctl('distance').value / 100];
    const M = N * 2;
    const px = photograph(R, t);
    const glare = +ctl('glare').value / 100;
    const soft = +ctl('blur').value;
    // sensor pixels are the average of 2 x 2 rendered ones
    let rgb = [0, 1, 2].map((c) => {
      const o = new Float32Array(N * N);
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const i = (y * 2 * M + x * 2) * 4 + c;
          o[y * N + x] = (px[i] + px[i + 4] + px[i + M * 4] + px[i + M * 4 + 4]) / 1020;
        }
      }
      return o;
    });
    if (soft) rgb = rgb.map((o) => blur(blur(o, soft), soft));
    const img = new Float32Array(N * N);
    for (let i = 0; i < img.length; i++) {
      const g = glare * lens[i];
      const n = grain[i] * 0.014;
      for (let c = 0; c < 3; c++) rgb[c][i] = clamp(rgb[c][i] * (1 - g * 0.25) + g * [1, 0.97, 0.9][c] + n, 0, 1);
      img[i] = 0.3 * rgb[0][i] + 0.59 * rgb[1][i] + 0.11 * rgb[2][i];
    }
    return { img, rgb, R, t };
  }

  function threshold(img) {
    const s = integral(img);
    const bin = new Uint8Array(N * N);
    const local = ctl('local').checked;
    const level = mean(s, N / 2, N / 2, N) * 0.8;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const v = img[y * N + x];
        bin[y * N + x] = v < (local ? mean(s, x, y, 24) * 0.8 : level) ? 1 : 0;
      }
    }
    return bin;
  }

  // every dark blob is a candidate; the tag is the one whose four sides are
  // straight and whose bits match
  function blobs(bin) {
    const seen = new Uint8Array(N * N);
    const out = [];
    for (let i = 0; i < bin.length; i++) {
      if (!bin[i] || seen[i]) continue;
      const q = [i];
      seen[i] = 1;
      let edge = false;
      for (let k = 0; k < q.length; k++) {
        const x = q[k] % N;
        const y = (q[k] / N) | 0;
        if (!x || !y || x === N - 1 || y === N - 1) {
          edge = true;
          continue;
        }
        for (const j of [q[k] - 1, q[k] + 1, q[k] - N, q[k] + N]) {
          if (bin[j] && !seen[j]) {
            seen[j] = 1;
            q.push(j);
          }
        }
      }
      if (!edge && q.length > 250) out.push(q);
    }
    return out.sort((a, b) => b.length - a.length).slice(0, 5);
  }
  function corners(blob) {
    const pts = blob.map((i) => [(i % N) + 0.5, ((i / N) | 0) + 0.5]);
    const m = [0, 1].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length);
    const far = (f) => pts.reduce((a, p) => (f(p) > f(a) ? p : a));
    const a = far((p) => (p[0] - m[0]) ** 2 + (p[1] - m[1]) ** 2);
    const c = far((p) => (p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2);
    const side = (p) => (c[0] - a[0]) * (p[1] - a[1]) - (c[1] - a[1]) * (p[0] - a[0]);
    const quad = [a, far((p) => -side(p)), c, far(side)];
    // fit a line to the outermost points along each side, then intersect them
    const lines = quad.map((p, i) => {
      const q = quad[(i + 1) % 4];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (len < 12) return null;
      const ux = (q[0] - p[0]) / len;
      const uy = (q[1] - p[1]) / len;
      const bins = new Array(22).fill(null);
      for (const [x, y] of pts) {
        const t = ((x - p[0]) * ux + (y - p[1]) * uy) / len;
        const o = (x - p[0]) * uy - (y - p[1]) * ux;
        const k = Math.floor(((t - 0.1) / 0.8) * bins.length);
        if (k >= 0 && k < bins.length && (!bins[k] || o > bins[k][1])) bins[k] = [t * len, o];
      }
      const use = bins.filter(Boolean);
      if (use.length < 12) return null;
      const mt = use.reduce((s, v) => s + v[0], 0) / use.length;
      const mo = use.reduce((s, v) => s + v[1], 0) / use.length;
      const g = use.reduce((s, v) => s + (v[0] - mt) * (v[1] - mo), 0) / use.reduce((s, v) => s + (v[0] - mt) ** 2, 0);
      const c0 = mo - g * mt + 0.35;
      const bend = Math.sqrt(use.reduce((s, v) => s + (v[1] - g * v[0] - mo + g * mt) ** 2, 0) / use.length);
      return { x: p[0] + uy * c0, y: p[1] - ux * c0, dx: ux + uy * g, dy: uy - ux * g, bend };
    });
    if (lines.some((l) => !l || l.bend > 2.2)) return null;
    return lines.map((l, i) => {
      const k = lines[(i + 3) % 4];
      const den = k.dx * l.dy - k.dy * l.dx;
      const t = ((l.x - k.x) * l.dy - (l.y - k.y) * l.dx) / den;
      return [k.x + k.dx * t, k.y + k.dy * t];
    });
  }
  function readTag(bin, quad) {
    let best = null;
    const grid = [[0, 0], [CELLS, 0], [CELLS, CELLS], [0, CELLS]];
    for (let r = 0; r < 4; r++) {
      const q = quad.map((_, i) => quad[(i + r) % 4]);
      const h = homography(grid, q);
      if (!h) return null;
      let wrong = 0;
      for (let y = 0; y < CELLS; y++) {
        for (let x = 0; x < CELLS; x++) {
          const [u, v] = send(h, x + 0.5, y + 0.5);
          wrong += bin[clamp(v | 0, 0, N - 1) * N + clamp(u | 0, 0, N - 1)] !== +dark(x + 0.5, y + 0.5);
        }
      }
      if (!best || wrong < best.wrong) best = { wrong, quad: q };
    }
    return best.wrong <= 2 ? best : null;
  }
  function recover(quad) {
    // plane to image homography, with the camera taken out, gives two axes and the position
    const h = SIDE / 2;
    const H = homography([[-h, -h], [h, -h], [h, h], [-h, h]], quad.map(([u, v]) => [(u - N / 2) / F, (v - N / 2) / F]));
    if (!H) return null;
    const a = [H[0], H[3], H[6]];
    const b = [H[1], H[4], H[7]];
    const l = 2 / (Math.hypot(...a) + Math.hypot(...b));
    const unit = (v) => {
      const n = Math.hypot(...v);
      return v.map((k) => k / n);
    };
    const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    // share the leftover skew between the two axes
    const c = unit(a.map((v, i) => v + b[i]));
    const d0 = a.map((v, i) => v - b[i]);
    const dot = d0.reduce((s, v, i) => s + v * c[i], 0);
    const d = unit(d0.map((v, i) => v - dot * c[i]));
    const x = c.map((v, i) => (v + d[i]) * Math.SQRT1_2);
    const y = c.map((v, i) => (v - d[i]) * Math.SQRT1_2);
    const z = cross(x, y);
    return { R: [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], t: [H[2] * l, H[5] * l, H[8] * l] };
  }

  function run() {
    const { img, rgb, R, t } = shoot();
    const bin = threshold(blur(img, 1));
    const paint = (canvas, f) => {
      const g = canvas.getContext('2d');
      const im = g.createImageData(N, N);
      for (let i = 0; i < N * N; i++) {
        const v = f(i);
        im.data[i * 4] = v[0];
        im.data[i * 4 + 1] = v[1];
        im.data[i * 4 + 2] = v[2];
        im.data[i * 4 + 3] = 255;
      }
      g.putImageData(im, 0, 0);
    };
    paint(small, (i) => [rgb[0][i] * 255, rgb[1][i] * 255, rgb[2][i] * 255]);
    paint(mask, (i) => (bin[i] ? [75, 227, 122] : [14, 18, 15]));
    const g = photo.getContext('2d');
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.drawImage(small, 0, 0);

    let found = null;
    for (const b of blobs(bin)) {
      const q = corners(b);
      const r = q && readTag(bin, q);
      if (r) {
        found = recover(r.quad);
        break;
      }
    }
    root.classList.toggle('found', Boolean(found));
    if (!found) {
      angle.textContent = '--';
      range.textContent = '--';
      say.textContent = 'Lost it. The square or its pattern can\'t be made out any more.';
      return { found: false };
    }
    // a box standing on the tag, drawn with the recovered pose
    const h = SIDE / 2;
    const base = [[-h, -h, 0], [h, -h, 0], [h, h, 0], [-h, h, 0]].map((p) => project(found.R, found.t, p));
    const top = [[-h, -h, -SIDE], [h, -h, -SIDE], [h, h, -SIDE], [-h, h, -SIDE]].map((p) => project(found.R, found.t, p));
    const line = (p, color, w) => {
      g.strokeStyle = color;
      g.lineWidth = w;
      g.beginPath();
      p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
      g.closePath();
      g.stroke();
    };
    g.lineJoin = 'round';
    g.fillStyle = 'rgba(75,227,122,.16)';
    g.beginPath();
    top.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
    g.fill();
    line(base, '#f3f6f3', 2);
    line(top, '#f3f6f3', 2);
    base.forEach((p, i) => line([p, top[i]], '#f3f6f3', 2));
    const o = project(found.R, found.t, [0, 0, 0]);
    for (const [v, c] of [[[0.07, 0, 0], '#ff4d3a'], [[0, 0.07, 0], '#2fd657'], [[0, 0, -0.14], '#3d8bff']]) line([o, project(found.R, found.t, v)], c, 3.5);

    let tr = 0;
    for (let i = 0; i < 9; i++) tr += R[i] * found.R[i];
    const da = (Math.acos(clamp((tr - 1) / 2, -1, 1)) * 180) / Math.PI;
    const dr = Math.hypot(...found.t.map((v, i) => v - t[i])) * 1000;
    angle.textContent = `${da.toFixed(1)}°`;
    range.textContent = `${dr.toFixed(0)} mm`;
    say.textContent = 'Found it. The box is drawn from the pose it worked out.';
    return { found: true, da, dr };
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
  const turn = (x, y) => {
    truth.yaw = clamp(truth.yaw + x, -1.05, 1.05);
    truth.pitch = clamp(truth.pitch + y, -1.05, 1.05);
    // stay above the bench
    const up = Math.cos(truth.yaw) * Math.cos(truth.pitch);
    if (up < 0.36) truth.pitch *= Math.max(0, 1 - (0.36 - up) * 2);
    ask();
  };
  let drag = null;
  photo.addEventListener('pointerdown', (e) => {
    drag = [e.clientX, e.clientY];
    photo.setPointerCapture(e.pointerId);
  });
  photo.addEventListener('pointermove', (e) => {
    if (!drag) return;
    turn((e.clientX - drag[0]) * 0.007, -(e.clientY - drag[1]) * 0.007);
    drag = [e.clientX, e.clientY];
  });
  for (const n of ['pointerup', 'pointercancel']) photo.addEventListener(n, () => (drag = null));
  photo.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-0.08, 0], ArrowRight: [0.08, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key];
    if (!d) return;
    e.preventDefault();
    turn(...d);
  });
  run();
  return { run, truth };
}
