// The opening scene. A mobile manipulator drives through a dark home. Nothing is
// drawn until its sensors have hit it: a 2D LiDAR at the base and a depth camera on
// the head, both ray cast. The small picture is a render from the head camera.
import * as THREE from '../vendor/three.module.min.js';
import { ROOM, LIGHTS, solids, things, cast, plan } from './world.js';
import { surfaces, softBox, foliage } from './surfaces.js';

const MAX = 380000;
const VOX = 0.03; // one point per voxel keeps the map tidy
const FAR = 5.2;
const HEAD = 1.3;
const FOV = { h: 1.1, v: 0.86 };
const TOUR = [[-2.2, 1.6], [-5.4, -2.9], [-1.2, -2.6], [2.1, -0.6], [2.2, -2.8], [5.8, -3], [5.6, -0.4], [2.9, 1.7], [5.8, 2.1], [3.1, 2.8], [-0.8, 2.9], [-5.2, 0.6]];

export async function createHome({ canvas, hero, feed, still = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  const NIGHT = new THREE.Color(0x050806);
  const tex = await surfaces('oak', 'cloth', 'plaster', 'concrete', 'card');
  const map = new THREE.Scene();
  const real = new THREE.Scene();

  // --- the map ------------------------------------------------------------
  const pos = new Float32Array(MAX * 3);
  const col = new Float32Array(MAX * 3);
  const born = new Float32Array(MAX);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('born', new THREE.BufferAttribute(born, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setDrawRange(0, 0);
  // A new point glows the green of a night-vision picture, then settles to the
  // colour the camera saw there.
  const dots = new THREE.ShaderMaterial({
    uniforms: { now: { value: 0 }, size: { value: 1 }, most: { value: 12 } },
    vertexShader: `
      attribute vec3 color; attribute float born;
      uniform float now; uniform float size; uniform float most;
      varying vec3 tint; varying float glow; varying float near;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        glow = exp(-max(now - born, 0.0) * 1.7);
        near = smoothstep(2.2, 4.2, -p.z);
        tint = color;
        gl_PointSize = clamp(size / -p.z, 1.0, most);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 tint; varying float glow; varying float near;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        if (dot(q, q) > 0.25 || near < 0.02) discard;
        float lum = dot(tint, vec3(0.3, 0.6, 0.1));
        vec3 green = vec3(0.07, 0.75, 0.2) * (0.25 + 2.2 * lum);
        gl_FragColor = vec4(mix(tint, green, glow) * near, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const cloud = new THREE.Points(geo, dots);
  cloud.frustumCulled = false;
  map.add(cloud);

  const vx = Math.ceil((ROOM.x1 - ROOM.x0 + 0.4) / VOX);
  const vy = Math.ceil(2.6 / VOX);
  const vz = Math.ceil((ROOM.z1 - ROOM.z0 + 0.4) / VOX);
  const taken = new Uint8Array(vx * vy * vz);
  let count = 0;
  let clock = 0;
  const paint = new Map(); // solid -> its base colour, linear
  const rgb = [1, 1, 1];
  const base = new THREE.Color();
  for (const w of solids) paint.set(w, base.set(w.color).toArray());

  // How bright a surface point is: the ceiling lights, with real shadow rays, a
  // little light from everywhere, and corners that hold less of it.
  function lightAt(x, y, z, n) {
    let sum = 0.2 + 0.07 * n[1];
    for (const l of LIGHTS) {
      const dx = l.at[0] - x;
      const dy = l.at[1] - y;
      const dz = l.at[2] - z;
      const d = Math.hypot(dx, dy, dz);
      const c = (dx * n[0] + dy * n[1] + dz * n[2]) / d;
      if (c <= 0 || d > 6.5) continue;
      const e = 0.012;
      cast(x + n[0] * e, y + n[1] * e, z + n[2] * e, dx / d + 1e-7, dy / d + 1e-7, dz / d + 1e-7, d - 0.05);
      if (!cast.hit) sum += (l.power * 2.1 * c) / (1 + d * d * 0.42);
    }
    const wall = Math.min(x - ROOM.x0, ROOM.x1 - x, z - ROOM.z0, ROOM.z1 - z);
    return sum * (0.72 + 0.28 * Math.min(1, (Math.abs(n[1]) > 0.5 ? wall : y) / 0.4 + 0.15));
  }
  const nrm = [0, 1, 0];
  function addPoint(x, y, z, what) {
    if (count >= MAX || what.cutaway) return;
    if (what.leaf) {
      // foliage is not a hard shell, a ray goes some way in
      const k = 1 - Math.random() ** 2 * 0.55;
      x = what.x + (x - what.x) * k;
      y = what.y + (y - what.y) * k;
      z = what.z + (z - what.z) * k;
    }
    const i = Math.floor((x - ROOM.x0 + 0.2) / VOX);
    const j = Math.floor((y + 0.1) / VOX);
    const k = Math.floor((z - ROOM.z0 + 0.2) / VOX);
    if (i < 0 || j < 0 || k < 0 || i >= vx || j >= vy || k >= vz) return;
    const v = (k * vy + j) * vx + i;
    if (taken[v]) return;
    taken[v] = 1;

    let cr = 1;
    let cg = 1;
    let cb = 1;
    if (what === cast.floor) {
      nrm[0] = 0;
      nrm[1] = 1;
      nrm[2] = 0;
      tex.oak.pick(x, z, rgb);
    } else {
      [cr, cg, cb] = paint.get(what);
      if (what.kind === 'box') {
        let far = 1e9;
        const p = [x, y, z];
        for (let a = 0; a < 3; a++) {
          for (const side of [-1, 1]) {
            const d = Math.abs(p[a] - (side < 0 ? what.min[a] : what.max[a]));
            if (d < far) {
              far = d;
              nrm[0] = nrm[1] = nrm[2] = 0;
              nrm[a] = side;
            }
          }
        }
      } else {
        const l = Math.hypot(x - what.x, what.leaf || what.kind === 'ball' ? y - what.y : 0, z - what.z) || 1;
        nrm[0] = (x - what.x) / l;
        nrm[1] = what.kind === 'ball' ? (y - what.y) / l : 0;
        nrm[2] = (z - what.z) / l;
        if (what.kind === 'rod' && y > what.y1 - 0.004) {
          nrm[0] = nrm[2] = 0;
          nrm[1] = 1;
        }
      }
      if (what.tex) {
        const [w, h, d] = [0, 1, 2].map((a) => what.max[a] - what.min[a]);
        if (nrm[1]) tex[what.tex].pick(w >= d ? x : z, w >= d ? z : x, rgb);
        else if (nrm[0]) tex[what.tex].pick(h > d ? y : z, h > d ? z : y, rgb);
        else tex[what.tex].pick(h > w ? y : x, h > w ? x : y, rgb);
      } else rgb[0] = rgb[1] = rgb[2] = 1;
      if (what.leaf) {
        const g = 0.45 + Math.random() * 1.1;
        rgb[0] = rgb[1] = rgb[2] = g;
      }
    }
    const e = what.glow ? 1.6 : lightAt(x, y, z, nrm);
    pos[count * 3] = x;
    pos[count * 3 + 1] = y;
    pos[count * 3 + 2] = z;
    // the light is a warm white
    col[count * 3] = Math.min(1, cr * rgb[0] * e * 1.06);
    col[count * 3 + 1] = Math.min(1, cg * rgb[1] * e * 0.98);
    col[count * 3 + 2] = Math.min(1, cb * rgb[2] * e * 0.86);
    born[count] = clock;
    count++;
  }
  let sent = 0;
  function upload() {
    if (count === sent) return;
    for (const n of ['position', 'color', 'born']) {
      const a = geo.attributes[n];
      a.clearUpdateRanges();
      a.addUpdateRange(sent * a.itemSize, (count - sent) * a.itemSize);
      a.needsUpdate = true;
    }
    sent = count;
    geo.setDrawRange(0, count);
  }
  function wipe() {
    taken.fill(0);
    count = 0;
    sent = 0;
    geo.setDrawRange(0, 0);
  }

  // --- the home as the camera sees it ---------------------------------------
  {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    real.background = new THREE.Color(0x0c0d0e);
    // soft light from the room itself, for reflections
    const box = new THREE.Scene();
    box.background = new THREE.Color(0x6e675c);
    for (const [x, y, z, w, h, d, k] of [[0, 3, 0, 3, 0.1, 3, 7], [-5, 1, 0, 0.1, 2, 2, 2.4], [0, -3, 0, 12, 0.1, 12, 0.25]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k * 0.95, k * 0.86) }));
      m.position.set(x, y, z);
      box.add(m);
    }
    const pm = new THREE.PMREMGenerator(renderer);
    real.environment = pm.fromScene(box, 0.04).texture;
    real.environmentIntensity = 0.55;
    pm.dispose();
    for (const l of LIGHTS) {
      const p = new THREE.PointLight(0xffe2bd, l.power * 7.5, 9, 1.7);
      p.position.set(...l.at);
      p.castShadow = true;
      p.shadow.mapSize.set(1024, 1024);
      p.shadow.radius = 5;
      p.shadow.bias = -0.002;
      p.shadow.normalBias = 0.02;
      p.shadow.camera.near = 0.1;
      real.add(p);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.7, 2.3) }));
      disc.position.set(l.at[0], ROOM.h - 0.02, l.at[2]);
      real.add(disc);
    }
    const mats = new Map();
    const matFor = (s) => {
      const k = [s.color, s.tex, s.gloss, s.glow, s.pane].join();
      if (!mats.has(k)) {
        const m = new THREE.MeshStandardMaterial({ color: s.color, roughness: s.gloss ? 0.22 : s.tex === 'oak' ? 0.5 : 0.82, map: s.tex ? tex[s.tex].map : null });
        if (s.tex === 'cloth') Object.assign(m, { bumpMap: m.map, bumpScale: 0.8, roughness: 1 });
        if (s.color === 0xc3c6c8) Object.assign(m, { metalness: 0.75, roughness: 0.32 });
        if (s.glow) m.emissive = new THREE.Color(1.5, 1.15, 0.7);
        if (s.pane) Object.assign(m, { roughness: 0.06, color: new THREE.Color(0x0d1216) });
        mats.set(k, m);
      }
      return mats.get(k);
    };
    const flat = new THREE.PlaneGeometry(14, 9.2);
    const uv = flat.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * 14 - 7) / tex.oak.size, (uv.getY(i) * -9.2 + 4.6) / tex.oak.size);
    const floor = new THREE.Mesh(flat, new THREE.MeshStandardMaterial({ map: tex.oak.map, roughness: 0.42 }));
    floor.rotation.x = -Math.PI / 2;
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(14, 9.2), new THREE.MeshStandardMaterial({ color: 0xe9e5dc, roughness: 1, emissive: 0x3a352d }));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = ROOM.h;
    real.add(floor, ceiling);
    for (const s of solids) {
      if (s.leaf) continue;
      let m;
      if (s.kind === 'box') {
        const c = [0, 1, 2].map((i) => (s.min[i] + s.max[i]) / 2);
        const d = [0, 1, 2].map((i) => s.max[i] - s.min[i]);
        m = new THREE.Mesh(softBox(...d, s.wall ? 0.001 : s.round || 0.003, s.tex ? tex[s.tex].size : 1, c), matFor(s));
        m.position.set(...c);
      } else {
        m = new THREE.Mesh(new THREE.CylinderGeometry(s.r, s.r, s.y1 - s.y0, 28), matFor(s));
        m.position.set(s.x, (s.y0 + s.y1) / 2, s.z);
      }
      m.castShadow = !s.glow;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      real.add(m);
    }
    const leaves = foliage(solids.filter((s) => s.leaf));
    leaves.castShadow = true;
    leaves.receiveShadow = true;
    real.add(leaves);
    floor.receiveShadow = true;
    // nothing in the house moves, so its shadows are drawn once
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
  }

  // --- the robot -------------------------------------------------------------
  {
    // white strips for the shells to reflect
    const room = new THREE.Scene();
    room.background = new THREE.Color(0x232423);
    const strip = (x, y, z, w, h, d, k) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k) }));
      m.position.set(x, y, z);
      room.add(m);
    };
    strip(0, 6, 2, 8, 0.2, 1.5, 9);
    strip(-7, 2, 1, 0.2, 5, 1.6, 6);
    strip(7, 3, -2, 0.2, 4, 1, 4);
    const pm = new THREE.PMREMGenerator(renderer);
    map.environment = pm.fromScene(room, 0.03).texture;
    pm.dispose();
    const key = new THREE.DirectionalLight(0xffffff, 1.7);
    key.position.set(-4, 7, 5);
    map.add(key);
  }
  const shell = new THREE.MeshPhysicalMaterial({ color: 0xf1f3f3, roughness: 0.36, clearcoat: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a2024, roughness: 0.45, metalness: 0.4 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x05080a, roughness: 0.08, clearcoat: 1 });
  const lit = new THREE.MeshBasicMaterial({ color: 0x4be37a });
  const put = (parent, g, m, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  const cyl = (r, h, r2 = r) => new THREE.CylinderGeometry(r2, r, h, 40);
  const bot = new THREE.Group(); // faces +z
  map.add(bot);
  put(bot, cyl(0.235, 0.12, 0.225), shell, 0, 0.13, 0);
  put(bot, cyl(0.24, 0.03), dark, 0, 0.06, 0);
  put(bot, cyl(0.21, 0.02), dark, 0, 0.2, 0);
  const strip = put(bot, new THREE.TorusGeometry(0.236, 0.007, 8, 60), lit, 0, 0.1, 0);
  strip.rotation.x = Math.PI / 2;
  const wheels = [-1, 1].map((s) => {
    const w = put(bot, cyl(0.085, 0.045), dark, s * 0.225, 0.085, 0);
    w.rotation.z = Math.PI / 2;
    return w;
  });
  // the LiDAR
  put(bot, cyl(0.062, 0.03), dark, 0, 0.225, 0.11);
  const puck = put(bot, cyl(0.055, 0.045), glass, 0, 0.262, 0.11);
  // mast, arm, gripper
  put(bot, cyl(0.034, 1.08), shell, 0, 0.75, -0.06);
  put(bot, cyl(0.05, 0.05), dark, 0, 0.235, -0.06);
  const arm = new THREE.Group();
  arm.position.set(0, 0.7, -0.06);
  bot.add(arm);
  put(arm, new THREE.BoxGeometry(0.13, 0.13, 0.13), dark, 0, 0, 0);
  for (const [i, [r, l, x]] of [[0.036, 0.26, 0.15], [0.028, 0.24, 0.3], [0.021, 0.2, 0.42]].entries()) {
    const a = put(arm, cyl(r, l), i === 1 ? dark : shell, 0, 0, x);
    a.rotation.x = Math.PI / 2;
  }
  put(arm, new THREE.SphereGeometry(0.036, 24, 16), dark, 0, 0, 0.53);
  for (const s of [-1, 1]) {
    const f = put(arm, new THREE.CapsuleGeometry(0.009, 0.1, 6, 12), shell, s * 0.035, 0, 0.6);
    f.rotation.x = Math.PI / 2;
    f.rotation.z = s * -0.22;
  }
  // head
  const neck = new THREE.Group();
  neck.position.set(0, HEAD, -0.06);
  bot.add(neck);
  put(neck, cyl(0.045, 0.05), dark, 0, -0.03, 0);
  const head = new THREE.Group();
  neck.add(head);
  const skull = put(head, new THREE.CapsuleGeometry(0.062, 0.12, 12, 28), shell, 0, 0.06, 0);
  skull.rotation.z = Math.PI / 2;
  const face = put(head, new THREE.CapsuleGeometry(0.04, 0.115, 10, 24), glass, 0, 0.06, 0.034);
  face.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) {
    const e = put(head, cyl(0.014, 0.006), lit, s * 0.045, 0.06, 0.073);
    e.rotation.x = Math.PI / 2;
  }
  const eye = new THREE.PerspectiveCamera(50, 4 / 3, 0.12, 30);
  eye.position.set(0, 0.06, 0.08);
  eye.rotation.y = Math.PI;
  head.add(eye);

  // the shade under its base
  const shade = put(bot, new THREE.CircleGeometry(0.42, 40), new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: 'varying vec2 q; void main() { q = uv - 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 q; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 0.8 * smoothstep(0.5, 0.22, length(q))); }',
  }), 0, 0.035, 0);
  shade.rotation.x = -Math.PI / 2;

  // view cone, laser ring, route
  const cone = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({
    color: 0x4be37a, transparent: true, opacity: 0.035, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  {
    const L = 2.6;
    const a = Math.tan(FOV.h / 2) * L;
    const b = Math.tan(FOV.v / 2) * L;
    const p = [[0, 0, 0], [-a, -b, L], [a, -b, L], [a, b, L], [-a, b, L]];
    const v = [];
    for (const [i, j] of [[1, 2], [2, 3], [3, 4], [4, 1]]) v.push(...p[0], ...p[i], ...p[j]);
    cone.geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    cone.position.set(0, 0.06, 0.08);
    head.add(cone);
  }
  const BEAMS = 360;
  const ring = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x4be37a, transparent: true, opacity: 0.55 }));
  ring.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BEAMS * 6), 3));
  ring.frustumCulled = false;
  map.add(ring);
  const way = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  way.frustumCulled = false;
  map.add(way);
  const pin = new THREE.Mesh(new THREE.RingGeometry(0.13, 0.17, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
  pin.rotation.x = -Math.PI / 2;
  pin.position.y = 0.02;
  map.add(pin);

  // --- driving ----------------------------------------------------------------
  const me = { x: -1.2, z: 0.4, a: -2.2, v: 0, w: 0, pan: 0, tilt: 0.28 };
  let route = [];
  let leg = 0;
  let stop = 0;
  let mine = false; // a visitor chose this goal
  let rest = 0;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  function go(x, z) {
    route = plan([me.x, me.z], [x, z]);
    leg = 1;
    const end = route[route.length - 1];
    pin.position.x = end[0];
    pin.position.z = end[1];
    drawRoute();
  }
  function drawRoute() {
    const pts = [[me.x, me.z], ...route.slice(leg)];
    way.visible = pts.length > 1;
    pin.visible = way.visible;
    if (!way.visible) return;
    const v = [];
    // dashes along the floor
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const l = Math.hypot(bx - ax, bz - az);
      if (l < 0.02) continue;
      const ux = (bx - ax) / l;
      const uz = (bz - az) / l;
      for (let s = i ? 0 : 0.32; s < l; s += 0.24) {
        const e = Math.min(l, s + 0.13);
        const w = 0.016;
        const c = [[ax + ux * s - uz * w, az + uz * s + ux * w], [ax + ux * s + uz * w, az + uz * s - ux * w], [ax + ux * e + uz * w, az + uz * e - ux * w], [ax + ux * e - uz * w, az + uz * e + ux * w]];
        for (const k of [0, 2, 1, 0, 3, 2]) v.push(c[k][0], 0.02, c[k][1]);
      }
    }
    way.geometry.dispose();
    way.geometry = new THREE.BufferGeometry();
    way.geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  }

  let look = null; // ground point the visitor is pointing at
  let lookAt = -1e9;
  function drive(dt) {
    if (leg < route.length) {
      const [tx, tz] = route[leg];
      const d = Math.hypot(tx - me.x, tz - me.z);
      const last = leg === route.length - 1;
      if (d < (last ? 0.05 : 0.16)) {
        leg++;
        if (leg >= route.length) {
          rest = mine ? 3.2 : 0.9;
          mine = false;
        }
      }
      const turn = wrap(Math.atan2(tx - me.x, tz - me.z) - me.a);
      const w = Math.max(-2.4, Math.min(2.4, turn * 4));
      const v = 0.95 * Math.max(0, 1 - Math.abs(turn) * 1.6) * (last ? Math.min(1, d * 2.4 + 0.08) : 1);
      me.w += (w - me.w) * Math.min(1, dt * 9);
      me.v += (v - me.v) * Math.min(1, dt * 5);
    } else {
      me.v += -me.v * Math.min(1, dt * 7);
      me.w += -me.w * Math.min(1, dt * 7);
      rest -= dt;
      if (rest < 0) {
        stop = (stop + 1) % TOUR.length;
        go(...TOUR[stop]);
      }
    }
    me.a = wrap(me.a + me.w * dt);
    me.x += Math.sin(me.a) * me.v * dt;
    me.z += Math.cos(me.a) * me.v * dt;

    // the head follows the pointer, or sweeps when nobody is pointing
    let pan = Math.sin(clock * 0.9) * 0.85;
    let tilt = 0.42 + Math.sin(clock * 0.53) * 0.36;
    if (look && clock - lookAt < 3.5) {
      pan = Math.max(-2.4, Math.min(2.4, wrap(Math.atan2(look.x - me.x, look.z - me.z) - me.a)));
      tilt = Math.max(-0.1, Math.min(0.95, Math.atan2(HEAD - 0.35, Math.hypot(look.x - me.x, look.z - me.z))));
    }
    me.pan += (pan - me.pan) * Math.min(1, dt * 6);
    me.tilt += (tilt - me.tilt) * Math.min(1, dt * 6);

    bot.position.set(me.x, 0, me.z);
    bot.rotation.y = me.a;
    neck.rotation.y = me.pan;
    head.rotation.x = me.tilt;
    wheels[0].rotation.x += ((me.v + me.w * 0.22) / 0.085) * dt;
    wheels[1].rotation.x += ((me.v - me.w * 0.22) / 0.085) * dt;
    puck.rotation.y += dt * 20;
  }

  // --- sensing ------------------------------------------------------------------
  function scan(rays) {
    // depth camera
    const yaw = me.a + me.pan;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const ct = Math.cos(me.tilt);
    const st = Math.sin(me.tilt);
    const ox = me.x - Math.sin(me.a) * 0.06;
    const oz = me.z - Math.cos(me.a) * 0.06;
    const oy = HEAD + 0.06;
    const a = Math.tan(FOV.h / 2);
    const b = Math.tan(FOV.v / 2);
    for (let i = 0; i < rays; i++) {
      const u = (Math.random() * 2 - 1) * a;
      const v = (Math.random() * 2 - 1) * b;
      const n = 1 / Math.hypot(u, v, 1);
      // camera frame: x right, y up, z forward, tilted down then turned
      const y1 = (v * ct - st) * n;
      const z1 = (v * st + ct) * n;
      const x1 = u * n;
      const dx = x1 * cy + z1 * sy;
      const dz = -x1 * sy + z1 * cy;
      const t = cast(ox, oy, oz, dx, y1, dz, FAR);
      if (!cast.hit) continue;
      const e = t + (Math.random() - 0.5) * 0.006 * t;
      addPoint(ox + dx * e, Math.max(0, oy + y1 * e), oz + dz * e, cast.hit);
    }
    // LiDAR, one flat ring just above the base
    const p = ring.geometry.attributes.position;
    const reach = [];
    for (let i = 0; i < BEAMS; i++) {
      const q = (i / BEAMS) * Math.PI * 2;
      const dx = Math.sin(q);
      const dz = Math.cos(q);
      const t = cast(me.x, 0.262, me.z, dx + 1e-9, 1e-6, dz + 1e-9, 7);
      reach.push([me.x + dx * t, me.z + dz * t, t, cast.hit]);
      if (cast.hit) addPoint(me.x + dx * t, 0.262, me.z + dz * t, cast.hit);
    }
    // join neighbours that landed on the same surface, leave gaps where it jumps
    reach.forEach((h, i) => {
      const n = reach[(i + 1) % BEAMS];
      const ok = h[3] && n[3] && Math.hypot(h[0] - n[0], h[1] - n[1]) < 0.12 + h[2] * 0.09;
      p.setXYZ(i * 2, h[0], 0.262, h[1]);
      p.setXYZ(i * 2 + 1, ok ? n[0] : h[0], 0.262, ok ? n[1] : h[1]);
    });
    p.needsUpdate = true;
  }

  // --- views ----------------------------------------------------------------------
  const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 80);
  const aim = new THREE.Vector3(me.x * 0.6, 0.6, me.z * 0.5);
  let W = 1;
  let H = 1;
  let ratio = Math.min(window.devicePixelRatio || 1, 1.75);
  let narrow = false;
  let orbit = 0;
  let dist = 11;
  let plan2 = 20; // height that fits the whole home
  let lift = 0;
  let rise = 0;
  function resize() {
    W = hero.clientWidth;
    H = hero.clientHeight;
    narrow = W < 860;
    renderer.setPixelRatio(ratio);
    renderer.setSize(W, H, false);
    cam.aspect = W / H;
    dist = narrow ? 9.6 : 9.4;
    const half = Math.tan((cam.fov * Math.PI) / 360);
    plan2 = narrow ? 7.7 / (half * cam.aspect) : Math.max(7.6 / (half * cam.aspect), 7.7 / half);
    cam.updateProjectionMatrix();
    dots.uniforms.size.value = (H * ratio * 0.021) / half;
    dots.uniforms.most.value = 7 * ratio;
  }
  function watch(dt) {
    const k = Math.min(1, dt * 0.9);
    aim.x += (me.x * (narrow ? 1 : 0.8) - aim.x) * k;
    aim.z += (me.z * (narrow ? 1 : 0.7) - aim.z) * k;
    // scrolling lifts the camera until the whole home reads as a floor plan
    rise += (lift - rise) * Math.min(1, dt * 7);
    const up = rise * rise * (3 - 2 * rise);
    orbit = (Math.sin(clock * 0.07) * 0.32 - 0.12) * (1 - up);
    const tall = 0.69 + (Math.PI / 2 - 0.69 - 0.002) * up;
    const d = dist + (plan2 - dist) * up;
    const x = aim.x * (1 - up);
    const z = aim.z * (1 - up) + 0.35 * up;
    cam.position.set(x + Math.sin(orbit) * Math.cos(tall) * d, 0.5 + Math.sin(tall) * d, z + Math.cos(orbit) * Math.cos(tall) * d);
    cam.lookAt(x, 0.5, z);
    const keep = 1 - up;
    if (narrow) cam.setViewOffset(W, H, 0, H * (0.17 - 0.09 * up), W, H);
    else cam.setViewOffset(W, H, -W * 0.19 * keep, H * (0.035 * up - 0.02), W, H);
    // the cone and laser would hide the plan from above
    cone.visible = up < 0.3;
    ring.material.opacity = 0.55 * (1 - up * 0.5);
  }

  const v3 = new THREE.Vector3();
  const spots = Array.from({ length: 4 }, () => {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    g.append(r, t);
    feed.marks.append(g);
    return { g, r, t };
  });
  function name(fw, fh) {
    // which known things are in view, and not hidden behind something else
    const o = eye.getWorldPosition(new THREE.Vector3());
    const list = [];
    for (const it of things) {
      const d = [it.at[0] - o.x, it.at[1] - o.y, it.at[2] - o.z];
      const l = Math.hypot(...d);
      if (l > FAR + 0.6 || l < 0.5) continue;
      let x0 = 1e9;
      let x1 = -1e9;
      let y0 = 1e9;
      let y1 = -1e9;
      let ahead = true;
      for (let i = 0; i < 8; i++) {
        v3.set(i & 1 ? it.max[0] : it.min[0], i & 2 ? it.max[1] : it.min[1], i & 4 ? it.max[2] : it.min[2]).applyMatrix4(eye.matrixWorldInverse);
        if (v3.z > -0.15) {
          ahead = false;
          break;
        }
        v3.applyMatrix4(eye.projectionMatrix);
        x0 = Math.min(x0, v3.x);
        x1 = Math.max(x1, v3.x);
        y0 = Math.min(y0, v3.y);
        y1 = Math.max(y1, v3.y);
      }
      if (!ahead) continue;
      const cx = (x0 + x1) / 2;
      const cyy = (y0 + y1) / 2;
      if (Math.abs(cx) > 0.92 || Math.abs(cyy) > 0.92) continue;
      const t = cast(o.x, o.y, o.z, d[0] / l + 1e-7, d[1] / l + 1e-7, d[2] / l + 1e-7, l);
      const size = Math.hypot(it.max[0] - it.min[0], it.max[1] - it.min[1], it.max[2] - it.min[2]);
      if (l - t > size * 0.6) continue;
      const near = Math.hypot(d[0], d[2]);
      list.push({ it, near, x: Math.max(1, (Math.max(x0, -1) + 1) * 0.5 * fw), y: Math.max(1, (1 - Math.min(y1, 1)) * 0.5 * fh), r: Math.min(fw - 1, (Math.min(x1, 1) + 1) * 0.5 * fw), b: Math.min(fh - 1, (1 - Math.max(y0, -1)) * 0.5 * fh) });
    }
    list.sort((a, b) => a.near - b.near);
    feed.marks.setAttribute('viewBox', `0 0 ${fw} ${fh}`);
    spots.forEach((s, i) => {
      const f = list[i];
      s.g.style.display = f ? '' : 'none';
      if (!f) return;
      s.r.setAttribute('x', f.x);
      s.r.setAttribute('y', f.y);
      s.r.setAttribute('width', Math.max(0, f.r - f.x));
      s.r.setAttribute('height', Math.max(0, f.b - f.y));
      s.t.setAttribute('x', Math.min(f.x + 4, fw - 84));
      s.t.setAttribute('y', Math.max(14, f.y > 18 ? f.y - 5 : f.y + 14));
      s.t.textContent = `${f.it.name} ${f.near.toFixed(1)} m`;
    });
  }

  const small = feed.canvas.getContext('2d', { alpha: false });
  function drawFeed() {
    const w = feed.frame.clientWidth;
    const h = feed.frame.clientHeight;
    if (w < 10 || hero.classList.contains('gone')) return;
    const k = Math.min(window.devicePixelRatio || 1, 2) * 1.0;
    const pw = Math.round(w * k);
    const ph = Math.round(h * k);
    if (feed.canvas.width !== pw || feed.canvas.height !== ph) {
      feed.canvas.width = pw;
      feed.canvas.height = ph;
    }
    const vw = pw / ratio;
    const vh = ph / ratio;
    renderer.setViewport(0, 0, vw, vh);
    renderer.setScissor(0, 0, vw, vh);
    renderer.setScissorTest(true);
    eye.aspect = w / h;
    eye.updateProjectionMatrix();
    bot.updateMatrixWorld(true);
    eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
    renderer.clear();
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.render(real, eye);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setScissorTest(false);
    small.drawImage(canvas, 0, canvas.height - ph, pw, ph, 0, 0, pw, ph);
    name(w, h);
  }
  function draw() {
    drawFeed();
    renderer.setViewport(0, 0, W, H);
    renderer.setClearColor(NIGHT, 1);
    renderer.clear();
    dots.uniforms.now.value = clock;
    renderer.render(map, cam);
  }

  // --- pointer -----------------------------------------------------------------------
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  function floorPoint(e) {
    const b = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    cam.updateMatrixWorld();
    ray.setFromCamera(ndc, cam);
    if (!ray.ray.intersectPlane(ground, hit)) return null;
    return hit.x > ROOM.x0 && hit.x < ROOM.x1 && hit.z > ROOM.z0 && hit.z < ROOM.z1 ? hit.clone() : null;
  }
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    look = floorPoint(e);
    lookAt = clock;
    canvas.style.cursor = look ? 'crosshair' : '';
  });
  canvas.addEventListener('click', (e) => {
    const p = floorPoint(e);
    if (!p) return;
    look = p;
    lookAt = clock;
    mine = true;
    go(p.x, p.z);
    if (still) settle(4);
  });

  // --- loop ------------------------------------------------------------------------------
  function step(dt, rays) {
    clock += dt;
    drive(dt);
    scan(rays);
  }
  // keep adding rays until the time is used up
  function sense(ms) {
    const t0 = performance.now();
    let n = 0;
    do {
      scan(400);
      n++;
    } while (performance.now() - t0 < ms && n < 12);
  }
  let running = false;
  let handle = 0;
  let last = 0;
  let slow = 0;
  let budget = 6; // milliseconds a frame may spend on sensing
  let frames = 0;
  function frame(now) {
    if (!running) return;
    const raw = (now - last) / 1000;
    last = now;
    const dt = Math.min(raw, 1 / 20);
    // while the camera climbs, the robot's day runs faster
    const runs = lift > 0.02 ? 4 : 1;
    for (let i = 0; i < runs; i++) {
      clock += dt;
      drive(dt);
      sense(budget / runs + 0.5);
    }
    upload();
    if (frames++ % 6 === 0) drawRoute();
    watch(dt);
    draw();
    // do less if the machine can't keep up
    slow = raw > 0.034 && raw < 0.4 ? slow + 1 : Math.max(0, slow - 0.5);
    if (slow > 40) {
      slow = 0;
      if (ratio > 1) {
        ratio = 1;
        resize();
      } else budget = Math.max(1.5, budget / 2);
    }
    handle = requestAnimationFrame(frame);
  }
  function start() {
    if (running || still) return;
    running = true;
    last = performance.now();
    handle = requestAnimationFrame(frame);
  }
  function halt() {
    running = false;
    cancelAnimationFrame(handle);
  }
  // run the clock by hand: still mode, and tests
  function settle(seconds, perStep = 3500) {
    for (let t = 0; t < seconds; t += 1 / 20) step(1 / 20, perStep);
    show();
  }
  // the same in short slices, so the page keeps scrolling while the first map is drawn
  async function headStart(seconds, perStep) {
    let from = performance.now();
    for (let t = 0; t < seconds; t += 1 / 20) {
      step(1 / 20, perStep);
      if (performance.now() - from > 12) {
        await new Promise((next) => setTimeout(next));
        from = performance.now();
      }
    }
    show();
  }
  function show() {
    upload();
    drawRoute();
    for (let i = 0; i < 80; i++) watch(1 / 20);
    draw();
  }

  resize();
  go(...TOUR[0]);
  // open with part of the home already mapped
  await headStart(still ? 60 : 10, 3000);
  new ResizeObserver(() => {
    resize();
    if (!running) draw();
  }).observe(hero);
  let seen = true;
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    seen && !document.hidden ? start() : halt();
  }).observe(hero);
  document.addEventListener('visibilitychange', () => (seen && !document.hidden ? start() : halt()));

  const climb = (t) => {
    lift = Math.min(1, Math.max(0, (t - 0.08) / 0.72));
    if (!running) {
      rise = lift;
      watch(0);
      draw();
    }
  };
  return { climb, settle, stop: halt, start, wipe, go, me, get count() { return count; } };
}
