// Structure from motion on real photographs. Five photos of Villa del Balbianello
// from the GTSAM example data were matched and reconstructed ahead of time. Here the
// cameras and points are knocked out of place, and a real bundle adjustment, run in
// the page on the 2,026 real feature matches, puts them back.
import * as THREE from '../vendor/three.module.min.js';
import { calm } from './stage.js';

const HELD = 2; // the first two cameras stay put, which fixes the frame and the scale
const ORDER = [1, 2, 0, 3, 4];
const from = new URL('../assets/sfm/', import.meta.url);

function seeded(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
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

export async function sfm(root) {
  const canvas = root.querySelector('canvas');
  const out = root.querySelector('[data-error]');
  const say = root.querySelector('[data-say]');
  const go = root.querySelector('[data-run]');
  const strip = [...root.querySelectorAll('[data-photo]')];
  const [data, bin] = await Promise.all([
    fetch(new URL('scene.json', from)).then((r) => r.json()),
    fetch(new URL('cloud.bin', from)).then((r) => r.arrayBuffer()),
  ]);
  const F = data.f;
  const CAMS = ORDER.length;
  const goodCams = ORDER.map((k) => data.cams[k]);
  const obs = ORDER.map((k) => data.obs[k]);
  let cams;
  let pts;
  let startError = 0;
  let error = 0;
  let round = 0;
  let live = false;
  let wait = 0;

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
    const r = seeded(77 + round);
    const g = () => (r() + r() + r() - 1.5) * 1.15;
    cams = goodCams.map((c, k) => (k < HELD ? c : {
      R: mul(rot([g() * 0.05, g() * 0.06, g() * 0.05]), c.R),
      C: c.C.map((v) => v + g() * 0.42),
    }));
    pts = data.points.map((p) => p.map((v) => v + g() * 0.14));
    round = 0;
    lambda = 10; // cautious first steps, so the motion can be followed
    live = false;
    startError = error = rms();
    go.textContent = 'Run bundle adjustment';
    say.textContent = 'Three of the five cameras are in the wrong place, so the villa comes out in ghosts.';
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
      go.textContent = 'Knock it loose again';
      say.textContent = `Settled after ${round} rounds. The error left is ${error.toFixed(1)} px, from ${startError.toFixed(0)}.`;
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

  // --- the picture --------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setClearColor(0x0c0e0c, 1);
  const scene = new THREE.Scene();
  const eye = new THREE.PerspectiveCamera(40, 1, 0.1, 120);
  eye.up.set(0, -1, 0); // the photos' own axes: y points down
  const load = new THREE.TextureLoader();
  const mat = new THREE.ShaderMaterial({
    vertexColors: true,
    uniforms: { size: { value: 1 } },
    vertexShader: 'uniform float size; varying vec3 c; void main() { c = color; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_PointSize = clamp(size / -p.z, 1.4, 9.0); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying vec3 c; void main() { vec2 q = gl_PointCoord - 0.5; if (dot(q, q) > 0.25) discard; gl_FragColor = vec4(c, 1.0); }',
  });
  const starts = [];
  data.counts.reduce((o, n, i) => ((starts[i] = o), o + n * 9), 0);
  const rigs = ORDER.map((k, i) => {
    const n = data.counts[k];
    const raw = new DataView(bin, starts[k], n * 9);
    const p = new Float32Array(n * 3);
    const c = new Uint8Array(n * 3);
    for (let j = 0; j < n; j++) {
      for (let a = 0; a < 3; a++) {
        p[j * 3 + a] = raw.getInt16((a * n + j) * 2, true) * data.scale;
        c[j * 3 + a] = raw.getUint8(n * 6 + a * n + j);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.BufferAttribute(c, 3, true));
    const rig = new THREE.Group();
    rig.matrixAutoUpdate = false;
    const cloud = new THREE.Points(g, mat);
    cloud.frustumCulled = false;
    rig.add(cloud);
    // the photo itself, sitting on the camera that took it
    const d = 1.15;
    const w = (640 / F) * d;
    const h = (427 / F) * d;
    const map = load.load(new URL(`photo-${k + 1}.webp`, from), () => paint());
    map.colorSpace = THREE.NoColorSpace;
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { map: { value: map } },
      vertexShader: 'varying vec2 q; void main() { q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D map; varying vec2 q; void main() { gl_FragColor = vec4(texture2D(map, q).rgb, 1.0); }',
    }));
    photo.rotation.x = Math.PI;
    photo.position.z = d;
    const corner = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
    const v = [];
    corner.forEach(([x, y], j) => {
      const e = corner[(j + 1) % 4];
      v.push(0, 0, 0, x, y, d, x, y, d, e[0], e[1], d);
    });
    const lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: i < HELD ? 0xf3f6f3 : 0x4be37a }));
    lines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const body = new THREE.Group();
    body.add(photo, lines);
    rig.add(body);
    scene.add(rig);
    return { rig, body, k };
  });

  // drawn cameras ease toward the solved ones
  let shown = null;
  function place(k) {
    if (!shown) shown = cams.map((c) => ({ R: [...c.R], C: [...c.C] }));
    shown.forEach((c, i) => {
      for (let j = 0; j < 9; j++) c.R[j] += (cams[i].R[j] - c.R[j]) * k;
      for (let j = 0; j < 3; j++) c.C[j] += (cams[i].C[j] - c.C[j]) * k;
      const { R, C } = c;
      // camera to world: the rotation is the transpose
      rigs[i].rig.matrix.set(R[0], R[3], R[6], C[0], R[1], R[4], R[7], C[1], R[2], R[5], R[8], C[2], 0, 0, 0, 1);
      rigs[i].rig.matrixWorldNeedsUpdate = true;
    });
  }

  const PIVOT = new THREE.Vector3(5.2, 0.1, 9.2);
  const view = { yaw: -0.62, pitch: 0.2, far: 17.5, by: -1 };
  let clock = 0;
  const want = new THREE.PerspectiveCamera();
  want.up.set(0, -1, 0);
  function aim(k) {
    let fov = 40;
    if (view.by >= 0) {
      // look through one of the photos
      const c = shown[ORDER.indexOf(view.by)];
      want.position.set(...c.C);
      want.lookAt(c.C[0] + c.R[6], c.C[1] + c.R[7], c.C[2] + c.R[8]);
      fov = (2 * Math.atan(427 / 2 / F) * 180) / Math.PI;
      if (eye.aspect < 640 / 427) fov = (2 * Math.atan((640 / 2 / F) / eye.aspect) * 180) / Math.PI;
    } else {
      const y = view.yaw + (calm.matches ? 0 : Math.sin(clock * 0.16) * 0.3);
      const far = view.far * Math.max(1, 1.25 / eye.aspect);
      want.position.set(PIVOT.x + Math.sin(y) * Math.cos(view.pitch) * far, PIVOT.y - Math.sin(view.pitch) * far, PIVOT.z - Math.cos(y) * Math.cos(view.pitch) * far);
      want.lookAt(PIVOT);
    }
    eye.position.lerp(want.position, k);
    eye.quaternion.slerp(want.quaternion, k);
    eye.fov += (fov - eye.fov) * k;
    eye.updateProjectionMatrix();
    mat.uniforms.size.value = (canvas.height * 0.03) / Math.tan((eye.fov * Math.PI) / 360);
    rigs.forEach((r) => {
      r.body.visible = view.by < 0 || eye.position.distanceTo(want.position) > 1.5;
    });
  }
  function paint() {
    if (canvas.width > 1) renderer.render(scene, eye);
  }
  function fit() {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    eye.aspect = canvas.clientWidth / canvas.clientHeight;
    aim(1);
    paint();
  }
  function step(dt) {
    clock += dt;
    if (live) {
      wait -= dt;
      if (wait <= 0) {
        wait = 0.34;
        advance();
      }
    }
    place(Math.min(1, dt * 6));
    aim(Math.min(1, dt * (drag ? 14 : 4)));
  }

  let drag = null;
  const pick = (n) => {
    view.by = view.by === n ? -1 : n;
    strip.forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.photo === view.by)));
    if (calm.matches) {
      aim(1);
      paint();
    }
  };
  strip.forEach((b) => b.addEventListener('click', () => pick(+b.dataset.photo)));
  const turn = (x, y) => {
    if (view.by >= 0) pick(view.by);
    view.yaw = Math.max(-1.35, Math.min(0.85, view.yaw + x));
    view.pitch = Math.max(-0.02, Math.min(1.2, view.pitch + y));
    if (calm.matches) {
      aim(1);
      paint();
    }
  };
  canvas.addEventListener('pointerdown', (e) => {
    drag = [e.clientX, e.clientY];
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    turn((drag[0] - e.clientX) * 0.005, (e.clientY - drag[1]) * 0.004);
    drag = [e.clientX, e.clientY];
  });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => (drag = null));
  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') turn(-0.12, 0);
    else if (e.key === 'ArrowRight') turn(0.12, 0);
    else return;
    e.preventDefault();
  });

  reset();
  place(1);
  new ResizeObserver(fit).observe(canvas);
  fit();
  let on = false;
  let id = 0;
  let last = 0;
  const frame = (now) => {
    if (!on) return;
    step(Math.min((now - last) / 1000, 1 / 15));
    last = now;
    paint();
    id = requestAnimationFrame(frame);
  };
  const halt = () => {
    on = false;
    cancelAnimationFrame(id);
  };
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting === on) return;
    if (!e.isIntersecting) halt();
    else {
      on = true;
      last = performance.now();
      id = requestAnimationFrame(frame);
    }
  }).observe(canvas);
  return { adjust: advance, step, paint, halt, pick, view, get error() { return error; }, get start() { return startError; } };
}
