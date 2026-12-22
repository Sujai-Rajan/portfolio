// The opening scene: a 6-DOF arm hung from a beam over a bench of circuit boards.
// The arm solves its own inverse kinematics every frame, and the small picture is
// a second render taken from the camera on the end of the arm.
import * as THREE from '../vendor/three.module.min.js';
import { CODES, codeBits } from './codes.js';

const BLUE = 0x1d9fcb;
const INK = 0x07171f;
const LEMON = 0xffe600;

const BOARDS = [
  { id: 'inspection', title: 'Inspection cell', x: -1.28, z: -0.42 },
  { id: 'epoxy', title: 'Epoxy cell', x: 0, z: -0.42 },
  { id: 'outdoor', title: 'Outdoor robot', x: 1.28, z: -0.42 },
  { id: 'linker', title: 'Barcode cells', x: -1.28, z: 0.68 },
  { id: 'slam', title: 'LiDAR SLAM', x: 0, z: 0.68 },
  { id: 'sfm', title: '3D reconstruction', x: 1.28, z: 0.68 },
];
const BOARD_W = 1.06;
const BOARD_D = 0.84;
const CODE_SIZE = 0.27;

// Arm geometry, in scene units.
const BASE = new THREE.Vector3(0, 3.3, -1.25);
const SHOULDER_Y = 2.82;
const L1 = 1.42;
const L2 = 1.36;
const TOOL = 0.42;
const HOVER = 0.98;

function rng(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function roundRect(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

// Solder mask, traces, silkscreen and the real data-matrix label for one board.
function boardTexture(board, index) {
  const W = 1024;
  const H = Math.round((W * BOARD_D) / BOARD_W);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const rand = rng(91 + index * 37);
  g.fillStyle = '#0b5a3c';
  g.fillRect(0, 0, W, H);

  g.lineWidth = 5;
  g.lineJoin = 'round';
  for (let i = 0; i < 46; i++) {
    g.strokeStyle = i % 3 ? '#0f6f4b' : '#127a53';
    let x = rand() * W;
    let y = rand() * H;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      const d = 40 + rand() * 170;
      const a = (Math.floor(rand() * 8) * Math.PI) / 4;
      x += Math.cos(a) * d;
      y += Math.sin(a) * d;
      g.lineTo(x, y);
    }
    g.stroke();
    g.fillStyle = '#d9b45b';
    g.beginPath();
    g.arc(x, y, 7, 0, 7);
    g.fill();
    g.fillStyle = '#0b3a28';
    g.beginPath();
    g.arc(x, y, 3, 0, 7);
    g.fill();
  }

  // mounting holes
  for (const [x, y] of [[44, 44], [W - 44, 44], [44, H - 44], [W - 44, H - 44]]) {
    g.fillStyle = '#e2c06a';
    g.beginPath();
    g.arc(x, y, 26, 0, 7);
    g.fill();
    g.fillStyle = '#10262c';
    g.beginPath();
    g.arc(x, y, 15, 0, 7);
    g.fill();
  }

  // gold edge fingers
  g.fillStyle = '#e2c06a';
  for (let i = 0; i < 20; i++) g.fillRect(300 + i * 22, 0, 13, 44);

  // title, in silkscreen white
  g.fillStyle = '#f2f7f4';
  g.font = '800 74px Archivo, Arial, sans-serif';
  g.textBaseline = 'alphabetic';
  g.fillText(board.title, 92, H - 62, W - 184);

  // label with the code
  const px = (CODE_SIZE / BOARD_W) * W;
  const lx = W * 0.5 - px / 2;
  const ly = H * 0.44 - px / 2;
  g.fillStyle = '#fbfbf8';
  g.fillRect(lx - 26, ly - 26, px + 52, px + 52);
  const bits = codeBits(board.id);
  const n = CODES[board.id].n;
  const m = px / n;
  g.fillStyle = '#0a0d0e';
  bits.forEach((row, y) => {
    for (let x = 0; x < n; x++) {
      if (row[x] === '1') g.fillRect(lx + x * m, ly + y * m, m + 0.6, m + 0.6);
    }
  });

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function createBench({ canvas, hero, feed, onRead, onOpen, still = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.autoClear = false;

  const scene = new THREE.Scene();
  const bg = new THREE.Color(BLUE);

  // --- light -------------------------------------------------------------
  // A small studio of white strips gives the shells something to reflect.
  {
    const room = new THREE.Scene();
    room.background = new THREE.Color(0x4f7f93);
    const strip = (x, y, z, w, h, d, k) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k) }),
      );
      m.position.set(x, y, z);
      room.add(m);
    };
    strip(0, 6, 0, 9, 0.2, 1.2, 9);
    strip(0, 6, 4, 9, 0.2, 0.8, 5);
    strip(-7, 2, 2, 0.2, 5, 2, 4);
    strip(7, 2, -1, 0.2, 5, 1.4, 5);
    strip(0, -4, 0, 20, 0.2, 20, 0.25);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(room, 0.03).texture;
    scene.environmentIntensity = 0.62;
    pm.dispose();
  }
  const sun = new THREE.DirectionalLight(0xffffff, 2.5);
  sun.position.set(-3.2, 7, 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 16 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 5;
  scene.add(sun);

  // --- materials ---------------------------------------------------------
  const std = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const shell = new THREE.MeshPhysicalMaterial({ color: 0xf4f6f5, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.25 });
  const dark = std(0x14191c, 0.46, 0.25);
  const steel = std(0xaab4b8, 0.28, 0.9);
  const rubber = std(0x0c1012, 0.8);
  const lemon = std(LEMON, 0.5);
  const lit = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });

  const add = (parent, geo, mat, x = 0, y = 0, z = 0, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // --- bench -------------------------------------------------------------
  // The mat is only a shadow catcher, so it melts into the page colour.
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ color: 0x04384e, opacity: 0.5 }));
  mat.rotation.x = -Math.PI / 2;
  mat.receiveShadow = true;
  scene.add(mat);

  const boardMeshes = [];
  BOARDS.forEach((b, i) => {
    const grp = new THREE.Group();
    grp.position.set(b.x, 0, b.z);
    scene.add(grp);
    const plate = new THREE.ExtrudeGeometry(roundRect(BOARD_W + 0.12, BOARD_D + 0.12, 0.06), {
      depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2,
    });
    plate.rotateX(-Math.PI / 2);
    add(grp, plate, dark, 0, 0.01, 0);
    const pcb = new THREE.ExtrudeGeometry(roundRect(BOARD_W, BOARD_D, 0.04), { depth: 0.035, bevelEnabled: false });
    pcb.rotateX(-Math.PI / 2);
    add(grp, pcb, std(0x0a4a32, 0.5), 0, 0.072, 0);
    const top = add(grp, new THREE.PlaneGeometry(BOARD_W, BOARD_D), new THREE.MeshStandardMaterial({
      map: boardTexture(b, i), roughness: 0.42, metalness: 0.05,
    }), 0, 0.1085, 0, false);
    top.rotation.x = -Math.PI / 2;
    top.userData.board = i;
    boardMeshes.push(top);

    // parts, kept clear of the label and the title
    const rand = rng(11 + i * 53);
    const y0 = 0.108;
    const chip = (x, z, w, d, h) => {
      add(grp, new THREE.BoxGeometry(w, h, d), rubber, x, y0 + h / 2 + 0.006, z);
      const pins = Math.floor(d / 0.028);
      for (let p = 0; p < pins; p++) {
        add(grp, new THREE.BoxGeometry(w + 0.05, 0.012, 0.012), steel, x, y0 + 0.008, z - d / 2 + (p + 0.5) * (d / pins), false);
      }
    };
    chip(-0.35, -0.02 - rand() * 0.06, 0.17, 0.17, 0.035);
    chip(0.36, 0.02 + rand() * 0.05, 0.13, 0.2, 0.03);
    // connector
    const cx = i % 2 ? -0.33 : 0.33;
    add(grp, new THREE.BoxGeometry(0.24, 0.09, 0.09), std(0xf1efe6, 0.55), cx, y0 + 0.045, -0.31);
    for (let p = 0; p < 6; p++) add(grp, new THREE.BoxGeometry(0.012, 0.03, 0.012), steel, cx - 0.09 + p * 0.036, y0 + 0.1, -0.31, false);
    // capacitors
    for (let p = 0; p < 3; p++) {
      const x = -cx + (p - 1) * 0.1;
      add(grp, new THREE.CylinderGeometry(0.036, 0.036, 0.1, 20), steel, x, y0 + 0.05, -0.3);
      add(grp, new THREE.CylinderGeometry(0.037, 0.037, 0.075, 20), std(0x17242c, 0.5), x, y0 + 0.038, -0.3);
    }
    for (let p = 0; p < 16; p++) {
      const x = (rand() - 0.5) * 0.92;
      const z = rand() < 0.5 ? 0.18 + rand() * 0.05 : -0.2 + rand() * 0.05;
      if (Math.abs(x) < 0.2) continue;
      add(grp, new THREE.BoxGeometry(0.036, 0.016, 0.02), p % 2 ? std(0xc9a878, 0.6) : rubber, x, y0 + 0.008, z, false);
    }
  });

  // --- beam, light bars, stack light, stop button -------------------------
  const beam = new THREE.Group();
  scene.add(beam);
  add(beam, new THREE.BoxGeometry(26, 0.26, 0.26), dark, 0, 3.52, BASE.z);
  add(beam, new THREE.BoxGeometry(26, 0.03, 0.05), rubber, 0, 3.52, BASE.z + 0.14, false);
  for (const s of [-1, 1]) {
    add(beam, new THREE.BoxGeometry(2.5, 0.07, 0.1), dark, s * 1.85, 3.36, BASE.z + 0.02);
    add(beam, new THREE.BoxGeometry(2.4, 0.03, 0.08), lit, s * 1.85, 3.315, BASE.z + 0.02, false);
  }

  beam.traverse((m) => { m.castShadow = false; });

  const stack = new THREE.Group();
  stack.position.set(2.75, 0, -1.2);
  scene.add(stack);
  add(stack, new THREE.CylinderGeometry(0.13, 0.15, 0.06, 32), dark, 0, 0.03, 0);
  add(stack, new THREE.CylinderGeometry(0.03, 0.03, 0.7, 16), steel, 0, 0.4, 0);
  const lamps = [0x23c26b, 0xffa514, 0xe5281e].map((c, i) => {
    const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.25, emissive: c, emissiveIntensity: 0.05 });
    add(stack, new THREE.CylinderGeometry(0.095, 0.095, 0.17, 32), m, 0, 0.83 + i * 0.185, 0);
    add(stack, new THREE.CylinderGeometry(0.1, 0.1, 0.014, 32), dark, 0, 0.922 + i * 0.185, 0);
    return m;
  });

  const stop = new THREE.Group();
  stop.position.set(2.5, 0, 0.95);
  stop.rotation.y = -0.35;
  scene.add(stop);
  add(stop, new THREE.BoxGeometry(0.34, 0.2, 0.34), lemon, 0, 0.1, 0);
  add(stop, new THREE.CylinderGeometry(0.075, 0.075, 0.06, 32), dark, 0, 0.23, 0);
  const stopCap = add(stop, new THREE.CylinderGeometry(0.125, 0.11, 0.07, 40), std(0xe2231a, 0.35), 0, 0.29, 0);
  stopCap.userData.stop = true;

  // --- arm ----------------------------------------------------------------
  const arm = new THREE.Group();
  scene.add(arm);
  const cyl = (r, h, mat2) => [new THREE.CylinderGeometry(r, r, h, 48), mat2];
  add(arm, ...cyl(0.24, 0.1, dark), BASE.x, 3.34, BASE.z);
  const yaw = new THREE.Group();
  yaw.position.set(BASE.x, SHOULDER_Y, BASE.z);
  arm.add(yaw);
  add(yaw, ...cyl(0.185, 0.36, shell), 0, 0.28, 0);
  add(yaw, ...cyl(0.19, 0.03, lemon), 0, 0.12, 0);

  // A joint: a shell drum on its side with a dark cap at each end.
  const joint = (parent, r, w, x = 0) => {
    const j = new THREE.Group();
    j.rotation.z = Math.PI / 2;
    j.position.x = x;
    parent.add(j);
    add(j, new THREE.CylinderGeometry(r, r, w, 48), shell);
    for (const s of [-1, 1]) {
      add(j, new THREE.CylinderGeometry(r * 0.9, r * 0.98, 0.04, 48), dark, 0, s * (w / 2 + 0.018), 0);
      add(j, new THREE.CylinderGeometry(r * 0.34, r * 0.34, 0.02, 24), steel, 0, s * (w / 2 + 0.042), 0, false);
    }
    return j;
  };
  const tube = (parent, r, len, x) => {
    const t = add(parent, new THREE.CapsuleGeometry(r, len - 0.2, 10, 32), shell, x, -len / 2, 0);
    add(parent, new THREE.CylinderGeometry(r + 0.004, r + 0.004, 0.05, 40), dark, x, -len * 0.28, 0);
    return t;
  };
  joint(yaw, 0.18, 0.34);
  const upper = new THREE.Group();
  yaw.add(upper);
  joint(upper, 0.175, 0.2, 0.27);
  tube(upper, 0.12, L1, 0.27);
  const elbow = new THREE.Group();
  elbow.position.y = -L1;
  upper.add(elbow);
  joint(elbow, 0.155, 0.46, 0.14);
  tube(elbow, 0.098, L2, 0.02);
  const wrist = new THREE.Group();
  wrist.position.y = -L2;
  elbow.add(wrist);
  joint(wrist, 0.115, 0.3, 0.02);
  const tool = new THREE.Group();
  wrist.add(tool);
  add(tool, ...cyl(0.085, 0.16, shell), 0, -0.13, 0);
  add(tool, ...cyl(0.09, 0.02, lemon), 0, -0.2, 0);
  add(tool, new THREE.BoxGeometry(0.2, 0.15, 0.2), dark, 0, -0.29, 0);
  add(tool, ...cyl(0.062, 0.07, rubber), 0, -0.4, 0);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const ring = add(tool, new THREE.TorusGeometry(0.125, 0.018, 12, 48), ringMat, 0, -0.375, 0, false);
  ring.rotation.x = Math.PI / 2;
  const spot = new THREE.SpotLight(0xffffff, 5, 2.4, 0.5, 0.6, 1.2);
  spot.position.set(0, -0.36, 0);
  tool.add(spot, spot.target);
  spot.target.position.set(0, -1.5, 0);
  const eye = new THREE.PerspectiveCamera(34, 4 / 3, 0.03, 8);
  eye.position.set(0, -0.44, 0);
  eye.rotation.x = -Math.PI / 2;
  tool.add(eye);

  // the slack cable along the arm
  const cableMat = std(0xf0f2f1, 0.6);
  const cable = new THREE.Mesh(new THREE.BufferGeometry(), cableMat);
  cable.castShadow = true;
  scene.add(cable);
  const tmp = Array.from({ length: 6 }, () => new THREE.Vector3());
  function layCable() {
    arm.updateMatrixWorld(true);
    const p = tmp;
    yaw.localToWorld(p[0].set(-0.12, 0.45, -0.12));
    upper.localToWorld(p[1].set(0.06, -0.35, -0.22));
    upper.localToWorld(p[2].set(0.02, -L1 + 0.25, -0.26));
    elbow.localToWorld(p[3].set(-0.2, -0.3, -0.2));
    elbow.localToWorld(p[4].set(-0.2, -L2 + 0.35, -0.12));
    tool.localToWorld(p[5].set(0, -0.26, -0.1));
    cable.geometry.dispose();
    cable.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 40, 0.021, 7);
  }

  // Closed-form IK. The tool always looks straight down.
  const pose = { x: 0, z: 0.2, y: HOVER, vx: 0, vz: 0, vy: 0 };
  function solve(x, y, z) {
    const dx = x - BASE.x;
    const dz = z - BASE.z;
    const r = Math.max(0.12, Math.hypot(dx, dz));
    const v = SHOULDER_Y - (y + TOOL);
    const D = Math.min(Math.hypot(r, v), L1 + L2 - 0.01);
    const beta = Math.atan2(r, v);
    const a = Math.acos((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D));
    const t1 = beta + a;
    const t2 = Math.atan2(r - L1 * Math.sin(t1), v - L1 * Math.cos(t1));
    const q = Math.atan2(dx, dz);
    yaw.rotation.y = q;
    upper.rotation.x = -t1;
    elbow.rotation.x = t1 - t2;
    wrist.rotation.x = t2;
    tool.rotation.y = -q;
  }

  // --- view ---------------------------------------------------------------
  const cam = new THREE.PerspectiveCamera(27, 1, 0.1, 60);
  let W = 1;
  let H = 1;
  let ratio = Math.min(window.devicePixelRatio || 1, 1.75);
  let narrow = false;
  const look = new THREE.Vector3(0, 1.62, -0.1);
  const sway = { x: 0, y: 0 };
  function resize() {
    W = hero.clientWidth;
    H = hero.clientHeight;
    narrow = W < 860;
    renderer.setPixelRatio(ratio);
    renderer.setSize(W, H, false);
    cam.aspect = W / H;
    if (narrow) {
      // fit the boards to the width and keep them in the upper part
      cam.fov = 27;
      cam.userData.dist = Math.max(18.7, 9.6 / cam.aspect);
      cam.setViewOffset(W, H, 0, H * (cam.aspect > 0.6 ? 0.16 : 0.205), W, H);
    } else {
      cam.fov = 27;
      cam.userData.dist = Math.max(10.9, 17.9 / cam.aspect);
      cam.setViewOffset(W, H, -W * 0.18, -H * 0.035, W, H);
    }
    cam.updateProjectionMatrix();
  }

  // --- pointer ------------------------------------------------------------
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.1);
  const hit = new THREE.Vector3();
  let pointerAt = -1e9;
  let target = { x: 0, z: 0.2, board: -1 };
  let halted = false;

  function castPointer(e) {
    const b = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
    cam.updateMatrixWorld();
    ray.setFromCamera(ndc, cam);
  }
  function boardUnderPointer() {
    const h = ray.intersectObjects(boardMeshes, false)[0];
    return h ? h.object.userData.board : -1;
  }
  function aim(i) {
    target = { x: BOARDS[i].x, z: BOARDS[i].z - 0.05, board: i };
    pointerAt = performance.now();
  }
  hero.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    castPointer(e);
    sway.x = ndc.x;
    sway.y = ndc.y;
    const i = boardUnderPointer();
    canvas.style.cursor = i >= 0 || ray.intersectObject(stopCap).length ? 'pointer' : '';
    if (i >= 0) return aim(i);
    if (e.target !== canvas) return;
    if (ray.ray.intersectPlane(plane, hit)) {
      target = {
        x: THREE.MathUtils.clamp(hit.x, -1.95, 1.95),
        z: THREE.MathUtils.clamp(hit.z, -0.75, 1.1),
        board: -1,
      };
      pointerAt = performance.now();
    }
  });
  canvas.addEventListener('click', (e) => {
    castPointer(e);
    if (ray.intersectObject(stopCap).length) {
      halted = !halted;
      stopCap.position.y = halted ? 0.262 : 0.29;
      onRead(halted ? { stopped: true } : null);
      return;
    }
    const i = boardUnderPointer();
    if (i < 0) return;
    // A tap first sends the arm over. A mouse has already done that by hovering.
    if (e.pointerType === 'touch' && read !== i) aim(i);
    else onOpen(BOARDS[i]);
  });

  // --- loop ---------------------------------------------------------------
  let read = -1;
  let dwell = 0;
  let tour = 0;
  let tourAt = 0;
  let last = 0;
  let slow = 0;
  const corner = new THREE.Vector3();
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

  function step(now, dt) {
    if (!halted) {
      if (now - pointerAt > 4500 && now - tourAt > 3400) {
        tour = (tour + 1) % BOARDS.length;
        tourAt = now;
        target = { x: BOARDS[tour].x, z: BOARDS[tour].z - 0.05, board: tour };
      }
      const k = 34;
      const c = 2 * Math.sqrt(k);
      const far = Math.hypot(target.x - pose.x, target.z - pose.z);
      const ty = HOVER + Math.min(0.34, far * 0.22) - (target.board >= 0 && far < 0.12 ? 0.1 : 0);
      for (const [p, v, t] of [['x', 'vx', target.x], ['z', 'vz', target.z], ['y', 'vy', ty]]) {
        pose[v] += (k * (t - pose[p]) - c * pose[v]) * dt;
        pose[p] += pose[v] * dt;
      }
      const settled = target.board >= 0 && far < 0.05;
      dwell = settled ? dwell + dt : 0;
      const next = dwell > 0.22 ? target.board : -1;
      if (next !== read) {
        read = next;
        onRead(read >= 0 ? BOARDS[read] : null);
      }
    }
    solve(pose.x, pose.y, pose.z);
    layCable();
    lamps[0].emissiveIntensity = !halted && read >= 0 ? 1.6 : 0.05;
    lamps[1].emissiveIntensity = !halted && read < 0 ? 1.3 : 0.05;
    lamps[2].emissiveIntensity = halted ? 1.8 : 0.05;
    ringMat.color.setScalar(halted ? 0.25 : 1);
    spot.intensity = halted ? 0 : 5;

    const d = cam.userData.dist;
    const sx = narrow ? 0 : sway.x * 0.45;
    const sy = narrow ? 0 : sway.y * 0.22;
    cam.position.x += (sx - cam.position.x) * Math.min(1, dt * 3);
    cam.position.y += (d * 0.36 + 0.9 + sy - cam.position.y) * Math.min(1, dt * 3);
    cam.position.z = d * 0.92;
    cam.lookAt(look);
  }

  function draw() {
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, W, H);
    renderer.setClearColor(bg, 1);
    renderer.clear();
    renderer.render(scene, cam);

    // the arm's own view, drawn where the page keeps an empty frame for it
    const box = feed.frame.getBoundingClientRect();
    const own = canvas.getBoundingClientRect();
    const fw = box.width;
    const fh = box.height;
    if (fw < 10) return;
    const fx = box.left - own.left;
    const fy = own.bottom - box.bottom;
    renderer.setScissorTest(true);
    renderer.setScissor(fx, fy, fw, fh);
    renderer.setViewport(fx, fy, fw, fh);
    renderer.clear();
    eye.aspect = fw / fh;
    eye.updateProjectionMatrix();
    renderer.shadowMap.autoUpdate = false;
    ring.visible = false;
    renderer.render(scene, eye);
    ring.visible = true;
    renderer.shadowMap.autoUpdate = true;

    // project the code's true corners into that view
    let i = -1;
    let best = 0.42;
    BOARDS.forEach((b, k) => {
      const dd = Math.hypot(b.x - pose.x, b.z - 0.05 - pose.z);
      if (dd < best) {
        best = dd;
        i = k;
      }
    });
    if (i < 0 || halted) {
      feed.outline.setAttribute('points', '');
      return;
    }
    const b = BOARDS[i];
    const pts = corners.map(([sx, sz]) => {
      corner.set(b.x + sx * (CODE_SIZE / 2 + 0.028), 0.11, b.z - 0.06 * BOARD_D + sz * (CODE_SIZE / 2 + 0.028));
      corner.project(eye);
      return `${((corner.x + 1) * 50).toFixed(2)},${((1 - corner.y) * 50).toFixed(2)}`;
    });
    feed.outline.setAttribute('points', pts.join(' '));
    feed.outline.classList.toggle('locked', read === i);
  }

  let running = false;
  let handle = 0;
  function frame(now) {
    if (!running) return;
    const raw = (now - last) / 1000;
    last = now;
    const dt = Math.min(raw, 1 / 30);
    step(now, dt / 2);
    step(now, dt / 2);
    draw();
    // drop resolution once if the machine can't keep up
    if (raw > 0.034 && raw < 0.4) slow += 1;
    else slow = Math.max(0, slow - 0.5);
    if (slow > 40 && ratio > 1) {
      ratio = 1;
      slow = 0;
      resize();
    }
    handle = requestAnimationFrame(frame);
  }
  function start() {
    if (running || still) return;
    running = true;
    last = performance.now();
    handle = requestAnimationFrame(frame);
  }
  function stopLoop() {
    running = false;
    cancelAnimationFrame(handle);
  }

  // Advance the clock by hand: the still picture, and tests.
  function settle(i, seconds = 2) {
    aim(i);
    cam.position.y = cam.userData.dist * 0.36 + 0.9;
    for (let t = 0; t < seconds; t += 1 / 60) step(pointerAt + 1, 1 / 60);
    draw();
  }

  resize();
  cam.position.y = cam.userData.dist * 0.36 + 0.9;
  new ResizeObserver(() => {
    resize();
    if (still || !running) draw();
  }).observe(hero);
  let onScreen = true;
  new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    onScreen && !document.hidden ? start() : stopLoop();
  }).observe(hero);
  document.addEventListener('visibilitychange', () => (onScreen && !document.hidden ? start() : stopLoop()));
  if (still) settle(4);

  return { aim: (i) => (still ? settle(i) : aim(i)), settle, stop: stopLoop, start, boards: BOARDS };
}
