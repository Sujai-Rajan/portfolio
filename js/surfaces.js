// Textures shared by the scenes. All of them were generated for this site.
import * as THREE from '../vendor/three.module.min.js';

const REPEAT = { oak: 1.44, cloth: 0.5, plaster: 2.4, concrete: 4, card: 0.6 }; // metres per tile
const from = new URL('../assets/tex/', import.meta.url);
const cache = new Map();

export function surface(name) {
  if (!cache.has(name)) {
    cache.set(name, new Promise((ok, no) => {
      const img = new Image();
      img.onload = () => {
        const map = new THREE.Texture(img);
        map.wrapS = map.wrapT = THREE.RepeatWrapping;
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 8;
        map.needsUpdate = true;
        // a small copy to look colours up in
        const c = document.createElement('canvas');
        c.width = c.height = 256;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0, 256, 256);
        const px = g.getImageData(0, 0, 256, 256).data;
        const lin = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);
        ok({
          name,
          map,
          size: REPEAT[name],
          // u, v in metres; writes linear colour into out
          pick(u, v, out) {
            const x = (((u / REPEAT[name]) % 1) + 1) % 1;
            const y = (((v / REPEAT[name]) % 1) + 1) % 1;
            const i = ((255 - ((y * 256) | 0)) * 256 + ((x * 256) | 0)) * 4;
            out[0] = lin[px[i]];
            out[1] = lin[px[i + 1]];
            out[2] = lin[px[i + 2]];
          },
        });
      };
      img.onerror = no;
      img.src = new URL(`${name}.webp`, from);
    }));
  }
  return cache.get(name);
}
export async function surfaces(...names) {
  return Object.fromEntries(await Promise.all(names.map(async (n) => [n, await surface(n)])));
}

// A box with softened edges and texture coordinates in metres, so grain and weave
// keep their size on every piece. n is the solid's own frame offset.
export function softBox(w, h, d, r = 0.004, size = 1, at = [0, 0, 0]) {
  const m = Math.min(w, h, d) / 2;
  r = Math.min(r, m * 0.98);
  const k = r > 0.02 ? 4 : 2;
  const g = new THREE.BoxGeometry(w, h, d, k * 2 + 1, k * 2 + 1, k * 2 + 1);
  const p = g.attributes.position;
  const nn = g.attributes.normal;
  const uv = g.attributes.uv;
  const half = [w / 2, h / 2, d / 2];
  const v = [0, 0, 0];
  const q = [0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    const n = [nn.getX(i), nn.getY(i), nn.getZ(i)];
    v[0] = p.getX(i);
    v[1] = p.getY(i);
    v[2] = p.getZ(i);
    for (let a = 0; a < 3; a++) {
      // slide the grid lines into the rounded part
      const t = Math.round((v[a] / (half[a] * 2) + 0.5) * (k * 2 + 1));
      v[a] = t <= k ? -half[a] + r * (1 - Math.cos((t / k) * Math.PI / 2)) : half[a] - r * (1 - Math.cos(((k * 2 + 1 - t) / k) * Math.PI / 2));
      q[a] = Math.max(-half[a] + r, Math.min(half[a] - r, v[a]));
    }
    const e = [v[0] - q[0], v[1] - q[1], v[2] - q[2]];
    const l = Math.hypot(...e) || 1;
    p.setXYZ(i, q[0] + (e[0] / l) * r, q[1] + (e[1] / l) * r, q[2] + (e[2] / l) * r);
    nn.setXYZ(i, e[0] / l, e[1] / l, e[2] / l);
    const [x, y, z] = [v[0] + at[0], v[1] + at[1], v[2] + at[2]];
    if (Math.abs(n[1]) > 0.5) uv.setXY(i, (w >= d ? x : z) / size, (w >= d ? z : x) / size);
    else if (Math.abs(n[0]) > 0.5) uv.setXY(i, (h > d ? y : z) / size, (h > d ? z : y) / size);
    else uv.setXY(i, (h > w ? y : x) / size, (h > w ? x : y) / size);
  }
  return g;
}

// Leaves scattered through a ball
export function foliage(balls, count = 260, size = 0.11) {
  const shape = new THREE.PlaneGeometry(size * 0.55, size, 2, 4);
  const p = shape.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / size + 0.5;
    p.setX(i, p.getX(i) * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.06)) * 1.1);
    p.setZ(i, -Math.abs(p.getX(i)) * 0.35 - t * t * size * 0.35);
  }
  shape.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.55 });
  const mesh = new THREE.InstancedMesh(shape, mat, balls.length * count);
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  let n = 0;
  let s = 11;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (const b of balls) {
    for (let i = 0; i < count; i++) {
      const a = rnd() * 6.283;
      const y = rnd() * 2 - 1;
      const f = Math.sqrt(1 - y * y);
      const r = b.r * (0.45 + 0.6 * rnd() ** 0.5);
      o.position.set(b.x + Math.cos(a) * f * r, b.y + y * r, b.z + Math.sin(a) * f * r);
      o.rotation.set(rnd() * 2.4 - 0.6, -a + 1.57 + rnd() - 0.5, rnd() * 6.28);
      o.scale.setScalar(0.7 + rnd() * 0.7);
      o.updateMatrix();
      mesh.setMatrixAt(n, o.matrix);
      mesh.setColorAt(n++, c.set(b.color).multiplyScalar(0.65 + rnd() * 0.7));
    }
  }
  return mesh;
}
