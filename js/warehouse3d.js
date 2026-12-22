// The warehouse the mapping robot is really in, seen from behind the robot.
// World x runs along the aisles, y across them. In the scene that is x and z.
import * as THREE from '../vendor/three.module.min.js';
import { surfaces, softBox } from './surfaces.js';

export async function createWarehouse(canvas, { WORLD, RACKS, POSTS, LOADS, CRATES, PILLARS }) {
  const tex = await surfaces('concrete', 'card', 'plaster', 'oak');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const haze = new THREE.Color(0x141715);
  scene.background = haze;
  scene.fog = new THREE.Fog(haze, 7, 24);
  scene.add(new THREE.HemisphereLight(0xf2efe6, 0x4b4740, 0.85));

  // light bays along the roof, and what they reflect in
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x2a2b29);
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8.6, 7.8) });
  for (const z of [-3, 0, 3]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(9, 0.1, 0.4), glow);
    m.position.set(0, 4, z);
    room.add(m);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(room, 0.02).texture;
  scene.environmentIntensity = 0.75;
  pm.dispose();
  const sun = new THREE.DirectionalLight(0xfff0da, 1.5);
  sun.position.set(WORLD.w / 2 - 3, 14, WORLD.h / 2 - 2.5);
  sun.target.position.set(WORLD.w / 2, 0, WORLD.h / 2);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 8, bottom: -8, near: 1, far: 20 });
  sun.shadow.mapSize.set(2048, 1536);
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.75, ...o });
  const tiled = (t, u, v) => {
    const m = t.map.clone();
    m.needsUpdate = true;
    m.repeat.set(u / t.size, v / t.size);
    return m;
  };
  const put = (g, m, x, y, z, solid = true) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = solid;
    o.receiveShadow = true;
    scene.add(o);
    return o;
  };
  const floor = put(new THREE.PlaneGeometry(WORLD.w, WORLD.h), std({ map: tiled(tex.concrete, WORLD.w, WORLD.h), color: 0xd8d6cf, roughness: 0.38, metalness: 0.05 }), WORLD.w / 2, 0, WORLD.h / 2, false);
  floor.rotation.x = -Math.PI / 2;
  // worn aisle markings
  const paint = std({ color: 0xd9a92b, roughness: 0.6, transparent: true, opacity: 0.8 });
  const line = (x, z, w, d) => {
    const o = put(new THREE.PlaneGeometry(w, d), paint, x + w / 2, 0.004, z + d / 2, false);
    o.rotation.x = -Math.PI / 2;
  };
  for (const k of RACKS) {
    line(k.x - 0.25, k.y - 0.25, k.w + 0.5, 0.07);
    line(k.x - 0.25, k.y + k.h + 0.18, k.w + 0.5, 0.07);
  }
  // walls and roof
  const H = 5.2;
  const ribs = document.createElement('canvas');
  ribs.width = 64;
  ribs.height = 8;
  const rg = ribs.getContext('2d');
  const grad = rg.createLinearGradient(0, 0, 64, 0);
  [[0, '#8d918c'], [0.3, '#c9ccc6'], [0.5, '#b3b7b1'], [0.62, '#767a75'], [1, '#8d918c']].forEach(([t, c]) => grad.addColorStop(t, c));
  rg.fillStyle = grad;
  rg.fillRect(0, 0, 64, 8);
  const cladding = (w) => {
    const t = new THREE.CanvasTexture(ribs);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.set(w / 0.3, 1);
    return std({ map: t, roughness: 0.6 });
  };
  for (const [w, x, z, a] of [[WORLD.w, WORLD.w / 2, 0, 0], [WORLD.w, WORLD.w / 2, WORLD.h, Math.PI], [WORLD.h, 0, WORLD.h / 2, Math.PI / 2], [WORLD.h, WORLD.w, WORLD.h / 2, -Math.PI / 2]]) {
    const o = put(new THREE.PlaneGeometry(w, H), cladding(w), x, H / 2, z, false);
    o.rotation.y = a;
    const kerb = put(new THREE.PlaneGeometry(w, 1), std({ map: tiled(tex.plaster, w, 1), color: 0x8d938c }), x + Math.sin(a) * 0.01, 0.5, z + Math.cos(a) * 0.01, false);
    kerb.rotation.y = a;
  }
  const roof = put(new THREE.PlaneGeometry(WORLD.w, WORLD.h), std({ color: 0x3a3e3b, roughness: 1 }), WORLD.w / 2, H, WORLD.h / 2, false);
  roof.rotation.x = Math.PI / 2;
  for (let z = 1.5; z < WORLD.h; z += 2.55) for (let x = 2.6; x < WORLD.w; x += 4.7) put(new THREE.BoxGeometry(1.5, 0.05, 0.16), glow, x, H - 0.4, z, false);

  // many of one thing: posts, beams, pallets, cartons
  const many = (geo, mat, list, solid = true) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    list.forEach((q, i) => {
      o.position.set(q.p[0], q.p[1], q.p[2]);
      o.scale.set(q.s[0], q.s[1], q.s[2]);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (q.c) m.setColorAt(i, c.set(q.c).multiplyScalar(q.k || 1));
    });
    m.castShadow = solid;
    m.receiveShadow = true;
    m.frustumCulled = false;
    scene.add(m);
  };
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const LEVEL = 1.62;
  const TOP = 4.1;
  many(cube, std({ color: 0x39503f, roughness: 0.45, metalness: 0.3 }), POSTS.map((q) => ({ p: [q.x + 0.05, TOP / 2, q.y + 0.05], s: [0.09, TOP, 0.07] })));
  const beams = [];
  const braces = [];
  for (const k of RACKS) {
    for (const l of [1, 2]) for (const y of [k.y + 0.03, k.y + k.h - 0.03]) beams.push({ p: [k.x + k.w / 2, l * LEVEL - 0.06, y], s: [k.w, 0.11, 0.05] });
    for (let i = 0; i <= k.bays; i++) for (let h = 0.4; h < TOP; h += 0.8) braces.push({ p: [Math.min(k.x + (i * k.w) / k.bays, k.x + k.w - 0.1) + 0.05, h, k.y + k.h / 2], s: [0.03, 0.03, k.h - 0.1] });
  }
  many(cube, std({ color: 0xd9782a, roughness: 0.5, metalness: 0.2 }), beams);
  many(cube, std({ color: 0x39503f, roughness: 0.5 }), braces);
  const boards = [];
  const cartons = [];
  const tapes = [];
  const labels = [];
  let n = 5;
  const r = () => (n = (n * 16807) % 2147483647) / 2147483647;
  for (const q of [...LOADS, ...CRATES.map((c) => ({ ...c, level: 0, tall: 1.2, big: true }))]) {
    const base = q.level * LEVEL;
    for (let i = 0; i < 3; i++) boards.push({ p: [q.x + q.w / 2, base + 0.07, q.y + q.h * (0.1 + i * 0.4)], s: [q.w, 0.09, 0.09], c: 0xb08a5c, k: 0.8 + r() * 0.3 });
    for (let i = 0; i < 6; i++) boards.push({ p: [q.x + q.w * (0.08 + i * 0.168), base + 0.125, q.y + q.h / 2], s: [q.w * 0.12, 0.022, q.h], c: 0xb08a5c, k: 0.8 + r() * 0.35 });
    // cartons, stacked in a grid that differs from load to load
    const nx = q.w > 0.95 ? 3 : 2;
    const nz = Math.max(1, Math.round(q.h / 0.6));
    const ny = r() < 0.4 ? 1 : 2;
    const h = (q.tall - 0.14) / ny;
    const wrapped = r() < 0.22;
    for (let y = 0; y < ny; y++) {
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++) {
          if (y === ny - 1 && !wrapped && r() < 0.12) continue;
          const w = q.w / nx;
          const d = q.h / nz;
          const p = [q.x + w * (i + 0.5), base + 0.14 + h * (y + 0.5), q.y + d * (j + 0.5)];
          cartons.push({ p, s: [w * 0.965, h * 0.985, d * 0.965], c: wrapped ? 0xdfe3df : 0xffffff, k: 0.72 + r() * 0.4 });
          tapes.push({ p: [p[0], p[1] + 0.001, p[2]], s: [0.05, h * 0.99, d * 0.972], c: 0xd6bd8a });
          if (r() < 0.6) for (const s of [-1, 1]) labels.push({ p: [p[0] + w * 0.24, p[1] + h * 0.12, p[2] + s * d * 0.4835], s: [Math.min(0.13, w * 0.35), 0.09, 0.004], c: 0xf1f0ea });
        }
      }
    }
  }
  many(cube, std({ map: tex.oak.map }), boards);
  many(softBox(1, 1, 1, 0.012, 0.9), std({ map: tex.card.map }), cartons);
  many(cube, std({ roughness: 0.4 }), tapes, false);
  many(cube, std({}), labels, false);
  for (const q of PILLARS) {
    put(new THREE.BoxGeometry(q.w, H, q.h), std({ map: tiled(tex.concrete, 1, 5), color: 0xffffff }), q.x + q.w / 2, H / 2, q.y + q.h / 2);
    put(new THREE.BoxGeometry(q.w + 0.03, 1.1, q.h + 0.03), std({ color: 0xc9971f }), q.x + q.w / 2, 0.55, q.y + q.h / 2);
  }
  sun.shadow.autoUpdate = false;
  sun.shadow.needsUpdate = true;

  // the robot
  const bot = new THREE.Group(); // faces +x
  const part = (g, m, x, y, z) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    bot.add(o);
    return o;
  };
  const shell = std({ color: 0xe7e8e4, roughness: 0.35 });
  const black = std({ color: 0x191b1a, roughness: 0.4 });
  part(softBox(0.72, 0.2, 0.52, 0.07), shell, 0, 0.21, 0);
  part(softBox(0.7, 0.05, 0.5, 0.02), black, 0, 0.33, 0);
  part(softBox(0.76, 0.05, 0.54, 0.02), black, 0, 0.11, 0);
  const strip = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 1.7, 0.5) });
  part(new THREE.BoxGeometry(0.012, 0.024, 0.34), strip, 0.362, 0.24, 0);
  part(new THREE.BoxGeometry(0.012, 0.024, 0.34), strip, -0.362, 0.24, 0);
  for (const s of [-1, 1]) {
    part(new THREE.BoxGeometry(0.46, 0.014, 0.01), strip, 0, 0.26, s * 0.262);
    const w = part(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 28), black, 0, 0.1, s * 0.27);
    w.rotation.x = Math.PI / 2;
  }
  part(new THREE.CylinderGeometry(0.075, 0.08, 0.05, 32), black, 0.18, 0.38, 0);
  part(new THREE.CylinderGeometry(0.068, 0.068, 0.05, 32), std({ color: 0x0b0d0c, roughness: 0.08 }), 0.18, 0.43, 0);
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.1), new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: 'varying vec2 q; void main() { q = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 q; void main() { vec2 e = max(abs(q) - vec2(0.42, 0.34), 0.0); gl_FragColor = vec4(0.0, 0.0, 0.0, 0.72 * smoothstep(0.5, 0.0, length(e))); }',
  }));
  shade.rotation.x = -Math.PI / 2;
  shade.position.y = 0.008;
  bot.add(shade);
  scene.add(bot);

  // where the laser lands
  const hits = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: new THREE.Color(0.25, 2.2, 0.6), size: 0.05, fog: true }));
  hits.frustumCulled = false;
  scene.add(hits);

  const cam = new THREE.PerspectiveCamera(52, 1, 0.1, 40);
  const past = []; // the camera follows the robot's own track, so it never cuts a corner
  const at = new THREE.Vector3();
  const eye = new THREE.Vector3();
  let ready = false;
  let ratio = Math.min(window.devicePixelRatio || 1, 2);
  function fit() {
    if (!canvas.clientWidth) return;
    renderer.setPixelRatio(ratio);
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    cam.aspect = canvas.clientWidth / canvas.clientHeight;
    cam.fov = cam.aspect < 1 ? 62 : 50;
    cam.updateProjectionMatrix();
    if (ready) renderer.render(scene, cam);
  }
  new ResizeObserver(fit).observe(canvas);
  let slow = 0;
  let last = 0;
  return {
    follow(p, scan, dt) {
      const l = past[past.length - 1];
      if (l && Math.hypot(l[0] - p.x, l[1] - p.y) > 1.5) {
        past.length = 0;
        ready = false;
      }
      if (!l || Math.hypot(l[0] - p.x, l[1] - p.y) > 0.08) past.push([p.x, p.y]);
      if (past.length > 60) past.shift();
      bot.position.set(p.x, 0, p.y);
      bot.rotation.y = -p.a;
      let q = null;
      let run = 0;
      for (let i = past.length - 1; i > 0 && run < 2.5; i--) {
        run += Math.hypot(past[i][0] - past[i - 1][0], past[i][1] - past[i - 1][1]);
        q = past[i - 1];
      }
      if (!q || run < 1.2) q = [p.x - Math.cos(p.a) * 1.6, p.y - Math.sin(p.a) * 1.6];
      eye.set(Math.min(WORLD.w - 0.3, Math.max(0.3, q[0])), 1.75, Math.min(WORLD.h - 0.3, Math.max(0.3, q[1])));
      at.set(p.x + Math.cos(p.a) * 0.9, 0.45, p.y + Math.sin(p.a) * 0.9);
      if (!ready) {
        cam.position.copy(eye);
        cam.userData.at = at.clone();
        ready = true;
      }
      cam.position.lerp(eye, Math.min(1, dt * 3.2));
      cam.userData.at.lerp(at, Math.min(1, dt * 4));
      cam.lookAt(cam.userData.at);
      const v = [];
      for (let i = 0; i < scan.length; i++) {
        if (scan[i] > 8.9) continue;
        const a = p.a + (i / scan.length) * Math.PI * 2;
        v.push(p.x + Math.cos(a) * (scan[i] - 0.02), 0.43, p.y + Math.sin(a) * (scan[i] - 0.02));
      }
      hits.geometry.dispose();
      hits.geometry = new THREE.BufferGeometry();
      hits.geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      renderer.render(scene, cam);
      const now = performance.now();
      slow = now - last > 36 && now - last < 400 ? slow + 1 : Math.max(0, slow - 0.5);
      last = now;
      if (slow > 40 && ratio > 1) {
        slow = 0;
        ratio = 1;
        fit();
      }
    },
  };
}
