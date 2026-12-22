// A 12 x 12 Data Matrix (ECC 200): five data bytes, seven check bytes. Ten digits fit exactly.
export const SIZE = 12;
const DATA = 5;
const CHECK = 7;

const exp = new Uint8Array(510);
const log = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  exp[i] = exp[i + 255] = x;
  log[x] = i;
  x <<= 1;
  if (x > 255) x ^= 0x12d;
}
const mul = (a, b) => (a && b ? exp[log[a] + log[b]] : 0);
const over = (a, b) => (a ? exp[log[a] + 255 - log[b]] : 0);

// generator polynomial, highest power first
let gen = [1];
for (let i = 1; i <= CHECK; i++) {
  const next = [...gen, 0];
  gen.forEach((c, j) => { next[j + 1] ^= mul(c, exp[i]); });
  gen = next;
}

// Which bit of which byte sits in each module of the 10 x 10 middle.
const inner = SIZE - 2;
const home = (() => {
  const at = new Int16Array(inner * inner).fill(-1);
  const put = (r, c, byte, bit) => {
    if (r < 0) { r += inner; c += 4 - ((inner + 4) % 8); }
    if (c < 0) { c += inner; r += 4 - ((inner + 4) % 8); }
    at[r * inner + c] = byte * 8 + bit;
  };
  const shape = [[-2, -2], [-2, -1], [-1, -2], [-1, -1], [-1, 0], [0, -2], [0, -1], [0, 0]];
  const place = (r, c, byte) => shape.forEach(([y, x], bit) => put(r + y, c + x, byte, bit));
  let byte = 0;
  let r = 4;
  let c = 0;
  while (r < inner || c < inner) {
    for (; r >= 0 && c < inner; r -= 2, c += 2) if (r < inner && c >= 0 && at[r * inner + c] < 0) place(r, c, byte++);
    r += 1;
    c += 3;
    for (; r < inner && c >= 0; r += 2, c -= 2) if (r >= 0 && c < inner && at[r * inner + c] < 0) place(r, c, byte++);
    r += 3;
    c += 1;
  }
  return at; // the four modules left over stay at -1
})();

// The border never changes: solid left and bottom, alternating top and right.
export const border = (r, c) => {
  if (c === 0 || r === SIZE - 1) return 1;
  if (r === 0) return c % 2 ? 0 : 1;
  if (c === SIZE - 1) return r % 2;
  return -1;
};

export function encode(digits) {
  const bytes = [];
  for (let i = 0; i < DATA * 2; i += 2) bytes.push(130 + Number(digits.slice(i, i + 2)));
  const rest = [...bytes, ...new Array(CHECK).fill(0)];
  for (let i = 0; i < DATA; i++) {
    const f = rest[i];
    gen.forEach((c, j) => { rest[i + j] ^= mul(c, f); });
  }
  bytes.push(...rest.slice(DATA));
  const out = new Uint8Array(SIZE * SIZE);
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      let v = border(r, c);
      if (v < 0) {
        const k = home[(r - 1) * inner + c - 1];
        if (k < 0) v = (r - 1 >= inner - 2 && r - c === 0) ? 1 : 0;
        else v = (bytes[k >> 3] >> (7 - (k & 7))) & 1;
      }
      out[r * SIZE + c] = v;
    }
  }
  return out;
}

// Returns the ten digits and how many bytes had to be repaired, or null. Never a guess.
export function decode(modules) {
  const n = DATA + CHECK;
  const bytes = new Uint8Array(n);
  for (let i = 0; i < home.length; i++) {
    if (home[i] < 0) continue;
    const r = Math.floor(i / inner) + 1;
    const c = (i % inner) + 1;
    if (modules[r * SIZE + c]) bytes[home[i] >> 3] |= 128 >> (home[i] & 7);
  }
  const syn = [];
  for (let i = 1; i <= CHECK; i++) syn.push(bytes.reduce((s, b) => mul(s, exp[i]) ^ b, 0));
  let fixed = 0;
  if (syn.some(Boolean)) {
    // Berlekamp-Massey, lowest power first
    let loc = [1];
    let old = [1];
    let len = 0;
    let gap = 1;
    let base = 1;
    for (let i = 0; i < CHECK; i++) {
      let d = syn[i];
      for (let j = 1; j <= len; j++) d ^= mul(loc[j] || 0, syn[i - j]);
      if (!d) { gap++; continue; }
      const was = loc.slice();
      const k = over(d, base);
      old.forEach((v, j) => { loc[j + gap] = (loc[j + gap] || 0) ^ mul(k, v); });
      loc = Array.from(loc, (v) => v || 0);
      if (2 * len <= i) { len = i + 1 - len; old = was; base = d; gap = 1; } else gap++;
    }
    if (len > 3) return null;
    const val = (p, x) => p.reduceRight((s, v) => mul(s, x) ^ v, 0);
    const omega = [];
    for (let i = 0; i < CHECK; i++) {
      let s = 0;
      for (let j = 0; j <= i; j++) s ^= mul(loc[j] || 0, syn[i - j]);
      omega.push(s);
    }
    for (let i = 0; i < n; i++) {
      const p = n - 1 - i;
      const inv = exp[(255 - p) % 255];
      if (val(loc, inv)) continue;
      let slope = 0;
      for (let j = 1; j < loc.length; j += 2) {
        let t = loc[j];
        for (let k = 1; k < j; k++) t = mul(t, inv);
        slope ^= t;
      }
      if (!slope) return null;
      bytes[i] ^= over(val(omega, inv), slope);
      fixed++;
    }
    if (fixed !== len) return null;
  }
  let text = '';
  for (let i = 0; i < DATA; i++) {
    if (bytes[i] < 130 || bytes[i] > 229) return null; // a serial is all digits
    text += String(bytes[i] - 130).padStart(2, '0');
  }
  return { text, fixed };
}
