// Bead width when the pump runs at a fixed rate: the slower the nozzle, the wider the bead.
import { stage, clamp } from './stage.js';

const BINS = 220;
const GOOD = [0.72, 1.32];

export function epoxy(root) {
  const canvas = root.querySelector('canvas');
  const out = root.querySelector('[data-score]');
  const robotButton = root.querySelector('[data-robot]');
  const clearButton = root.querySelector('[data-clear]');
  let bead = new Float32Array(BINS);
  let at = 0; // progress along the seam, 0 to 1
  let holding = false;
  let robot = false;
  let done = false;
  let want = 0;
  let mine = null;
  let path = [];
  let total = 1;
  let box = null;
  let nominal = 0.12; // share of the seam per second that gives the right bead

  function build(s) {
    const pad = s.w < 560 ? 34 : 64;
    const w = s.w - pad * 2;
    const h = s.h - pad * 2;
    box = { x: pad, y: pad, w, h };
    const r = Math.min(w, h) * 0.22;
    path = [];
    // rounded rectangle, clockwise from the top left corner
    const line = (x0, y0, x1, y1) => {
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 3);
      for (let i = 0; i < n; i++) path.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
    };
    const arc = (cx, cy, a) => {
      const n = Math.ceil((r * Math.PI) / 2 / 3);
      for (let i = 0; i < n; i++) {
        const t = a + ((Math.PI / 2) * i) / n;
        path.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]);
      }
    };
    line(box.x + r, box.y, box.x + w - r, box.y);
    arc(box.x + w - r, box.y + r, -Math.PI / 2);
    line(box.x + w, box.y + r, box.x + w, box.y + h - r);
    arc(box.x + w - r, box.y + h - r, 0);
    line(box.x + w - r, box.y + h, box.x + r, box.y + h);
    arc(box.x + r, box.y + h - r, Math.PI / 2);
    line(box.x, box.y + h - r, box.x, box.y + r);
    arc(box.x + r, box.y + r, Math.PI);
    total = path.length;
  }
  const point = (t) => path[Math.min(total - 1, Math.floor(clamp(t, 0, 1) * (total - 1)))];

  function nearest(x, y) {
    // look only a little ahead, so the nozzle can't jump across the board
    const a = Math.floor(at * total);
    const span = Math.floor(total * 0.12);
    let best = a;
    let bd = 1e9;
    for (let i = Math.max(0, a - 4); i <= Math.min(total - 1, a + span); i++) {
      const d = (path[i][0] - x) ** 2 + (path[i][1] - y) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best / (total - 1);
  }

  const score = () => {
    let ok = 0;
    for (const v of bead) if (v >= GOOD[0] && v <= GOOD[1]) ok++;
    return Math.round((ok / BINS) * 100);
  };
  function finish() {
    if (done) return;
    done = true;
    const n = score();
    if (robot) {
      out.textContent = mine === null
        ? `Robot: ${n}% of the bead in tolerance. Now try it by hand.`
        : `Robot: ${n}% in tolerance. You: ${mine}%.`;
    } else {
      mine = n;
      out.textContent = `You: ${n}% of the bead in tolerance. Now run the robot on the same seam.`;
    }
    robot = false;
    holding = false;
  }
  function reset() {
    bead = new Float32Array(BINS);
    at = 0;
    want = 0;
    done = false;
    holding = false;
    robot = false;
  }

  const pos = (e) => {
    const b = canvas.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };
  canvas.addEventListener('pointerdown', (e) => {
    const [x, y] = pos(e);
    if (robot) return;
    if (done) reset();
    const p = point(at);
    if (Math.hypot(p[0] - x, p[1] - y) > 70) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    holding = true;
    want = Math.max(at, nearest(x, y));
    out.textContent = 'The pump is running. Keep the bead between the two lines.';
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!holding || robot) return;
    const [x, y] = pos(e);
    want = Math.max(at, nearest(x, y));
  });
  const up = () => {
    if (!robot) holding = false;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  // Keep a touch that starts on the nozzle from scrolling the page.
  canvas.addEventListener('touchstart', (e) => {
    const b = canvas.getBoundingClientRect();
    const t = e.touches[0];
    const p = point(done ? 0 : at);
    if (Math.hypot(p[0] - (t.clientX - b.left), p[1] - (t.clientY - b.top)) <= 70) e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== ' ') return;
    e.preventDefault();
    if (done) reset();
    holding = true;
    want = Math.min(1, Math.max(want, at) + 0.012);
  });
  canvas.addEventListener('keyup', up);
  robotButton.addEventListener('click', () => {
    reset();
    robot = true;
    holding = true;
    out.textContent = 'Same pump, same rate. The arm sets the width with its speed.';
  });
  clearButton.addEventListener('click', () => {
    reset();
    out.textContent = 'Hold the nozzle and drag it around the seam.';
  });

  function pour(dt) {
    if (!holding || done) return;
    const from = at;
    if (robot) at = Math.min(1, at + nominal * dt);
    else at = Math.max(at, at + (want - at) * Math.min(1, dt * 18));
    // spread this moment's epoxy over whatever stretch the nozzle covered
    const a = from * (BINS - 1);
    const b = at * (BINS - 1);
    const vol = nominal * (BINS - 1) * dt;
    const i0 = Math.floor(a);
    const i1 = Math.max(i0, Math.floor(b));
    const span = Math.max(b - a, 1e-6);
    for (let i = i0; i <= i1 && i < BINS; i++) {
      const share = i0 === i1 ? 1 : (Math.min(b, i + 1) - Math.max(a, i)) / span;
      bead[i] = Math.min(bead[i] + vol * share, 5);
    }
    if (at >= 0.995) {
      bead[BINS - 1] = bead[BINS - 2];
      bead[0] = robot ? bead[1] : bead[0];
      finish();
    }
  }

  function draw(g, dt, s) {
    if (!path.length) return;
    pour(dt);
    const unit = s.w < 560 ? 13 : 19;
    g.clearRect(0, 0, s.w, s.h);
    // the part being sealed
    g.fillStyle = '#0b5a3c';
    g.beginPath();
    g.roundRect(box.x - unit * 1.6, box.y - unit * 1.6, box.w + unit * 3.2, box.h + unit * 3.2, Math.min(box.w, box.h) * 0.22 + unit);
    g.fill();
    g.fillStyle = '#11181b';
    g.beginPath();
    g.roundRect(box.x, box.y, box.w, box.h, Math.min(box.w, box.h) * 0.22);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.9)';
    g.font = `700 ${s.w < 560 ? 15 : 19}px Archivo, sans-serif`;
    g.textAlign = 'center';
    g.fillText(done ? 'Seam finished' : at > 0 ? `${Math.round(at * 100)}% around` : 'Seal this part', s.w / 2, s.h / 2 + 6);

    // tolerance lines
    const trace = () => {
      g.beginPath();
      path.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.closePath();
    };
    g.lineWidth = unit * 1.32 + 2;
    g.strokeStyle = 'rgba(255,255,255,.55)';
    trace();
    g.stroke();
    g.lineWidth = unit * 1.32 - 1;
    g.strokeStyle = '#0d3a2a';
    trace();
    g.stroke();

    // the bead
    for (let i = 0; i < BINS; i++) {
      const v = bead[i];
      if (v < 0.04) continue;
      const p = point(i / (BINS - 1));
      const ok = v >= GOOD[0] && v <= GOOD[1];
      g.fillStyle = ok ? '#f4f1e4' : v < GOOD[0] ? '#9fd4ea' : '#ff5a36';
      g.beginPath();
      g.arc(p[0], p[1], (unit * Math.min(v, 3)) / 2, 0, 7);
      g.fill();
    }

    // nozzle
    const n = point(done ? 0 : at);
    g.fillStyle = 'rgba(0,0,0,.28)';
    g.beginPath();
    g.arc(n[0] + 7, n[1] + 9, 21, 0, 7);
    g.fill();
    g.fillStyle = '#f4f6f5';
    g.beginPath();
    g.arc(n[0], n[1], 21, 0, 7);
    g.fill();
    g.fillStyle = '#07171f';
    g.beginPath();
    g.arc(n[0], n[1], 12, 0, 7);
    g.fill();
    g.fillStyle = holding ? '#ffe600' : '#f4f6f5';
    g.beginPath();
    g.arc(n[0], n[1], 5, 0, 7);
    g.fill();
  }
  const s = stage(canvas, { draw, resize: build });
  return { s, run: () => robotButton.click(), pour };
}
