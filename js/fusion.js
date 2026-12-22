// Heading from a badly placed compass, then calibrated, then fused with a gyro.
// The compass distortion and the filter are computed live, not played back.
import { stage, clamp, wrap, noise } from './stage.js';

const DEG = 180 / Math.PI;

export function fusion(root) {
  const canvas = root.querySelector('[data-field]');
  const dial = root.querySelector('[data-compass]');
  const readout = root.querySelector('[data-error]');
  const calBox = root.querySelector('[name=calibrate]');
  const ekfBox = root.querySelector('[name=fuse]');

  // Soft iron squashes the circle, hard iron moves its centre.
  const soft = [[1.16, 0.12], [0.12, 0.84]];
  const hard = [0.27, -0.2];
  const inv = (() => {
    const [[a, b], [c, d]] = soft;
    const k = a * d - b * c;
    return [[d / k, -b / k], [-c / k, a / k]];
  })();

  const robot = { x: 0.2, y: 0.5, a: 0, v: 0, w: 0 };
  const est = { x: 0.2, y: 0.5, a: 0, bias: 0, P: [[0.05, 0], [0, 0.01]] };
  const gyroBias = 0.05;
  let route = [];
  let k = 0;
  let truth = [];
  let guess = [];
  let samples = [];
  let err = 20 / DEG;
  let clock = 0;
  let shown = 0;
  let aspect = 1.6;

  const lap = () => [[0.78, 0.2], [0.9, 0.52], [0.66, 0.78], [0.44, 0.52], [0.24, 0.22], [0.1, 0.5], [0.28, 0.8], [0.52, 0.42]];
  route = lap();

  function sense() {
    const c = Math.cos(robot.a);
    const s = -Math.sin(robot.a);
    let mx = soft[0][0] * c + soft[0][1] * s + hard[0] + noise() * 0.045;
    let my = soft[1][0] * c + soft[1][1] * s + hard[1] + noise() * 0.045;
    if (calBox.checked) {
      // a field calibration is never perfect
      const x = mx - hard[0] * 0.88;
      const y = my - hard[1] * 0.88;
      mx = inv[0][0] * x + inv[0][1] * y;
      my = inv[1][0] * x + inv[1][1] * y;
    }
    samples.push([mx, my]);
    if (samples.length > 260) samples.shift();
    return Math.atan2(-my, mx);
  }

  function filter(z, rate, dt) {
    est.a = wrap(est.a + (rate - est.bias) * dt);
    const P = est.P;
    // predict: F = [[1, -dt], [0, 1]]
    const p00 = P[0][0] - dt * (P[1][0] + P[0][1]) + dt * dt * P[1][1] + 0.0004 * dt;
    const p01 = P[0][1] - dt * P[1][1];
    const p11 = P[1][1] + 0.00004 * dt;
    // update with the compass
    const S = p00 + 0.12;
    const K0 = p00 / S;
    const K1 = p01 / S;
    const y = wrap(z - est.a);
    est.a = wrap(est.a + K0 * y);
    est.bias += K1 * y;
    est.P = [[(1 - K0) * p00, (1 - K0) * p01], [(1 - K0) * p01, p11 - K1 * p01]];
  }

  function step(dt) {
    clock += dt;
    const [tx, ty] = route[k];
    const dx = (tx - robot.x) * aspect;
    const dy = ty - robot.y;
    if (Math.hypot(dx, dy) < 0.05) {
      k += 1;
      if (k >= route.length) {
        route = lap();
        k = 0;
      }
    }
    const turn = wrap(Math.atan2(dy, dx) - robot.a);
    robot.w += (clamp(turn * 2.4, -1.5, 1.5) - robot.w) * Math.min(1, dt * 6);
    robot.v += (0.15 * clamp(1.15 - Math.abs(turn) * 0.7, 0.25, 1) - robot.v) * Math.min(1, dt * 4);
    robot.a = wrap(robot.a + robot.w * dt);
    robot.x += (Math.cos(robot.a) * robot.v * dt) / aspect;
    robot.y += Math.sin(robot.a) * robot.v * dt;

    const z = sense();
    if (ekfBox.checked) filter(z, robot.w + gyroBias + noise() * 0.03, dt);
    else est.a = z;
    est.x += (Math.cos(est.a) * robot.v * dt) / aspect;
    est.y += Math.sin(est.a) * robot.v * dt;
    if (ekfBox.checked) {
      // a slow pull from GPS keeps the position honest
      est.x += (robot.x + noise() * 0.012 - est.x) * dt * 0.5;
      est.y += (robot.y + noise() * 0.012 - est.y) * dt * 0.5;
    }
    err += (Math.abs(wrap(est.a - robot.a)) - err) * Math.min(1, dt * 0.9);
    truth.push([robot.x, robot.y]);
    guess.push([est.x, est.y]);
    if (truth.length > 900) {
      truth.shift();
      guess.shift();
    }
  }

  function restart() {
    est.x = robot.x;
    est.y = robot.y;
    est.a = robot.a;
    est.bias = 0;
    est.P = [[0.05, 0], [0, 0.01]];
    truth = [];
    guess = [];
    samples = [];
  }
  calBox.addEventListener('change', restart);
  ekfBox.addEventListener('change', restart);
  canvas.addEventListener('click', (e) => {
    const b = canvas.getBoundingClientRect();
    const p = [clamp((e.clientX - b.left) / b.width, 0.05, 0.95), clamp((e.clientY - b.top) / b.height, 0.08, 0.92)];
    route = [p, ...lap()];
    k = 0;
  });

  // contour lines of a made-up hillside, drawn once per size
  let land = null;
  function terrain(s) {
    aspect = s.w / s.h;
    land = document.createElement('canvas');
    land.width = s.w;
    land.height = s.h;
    const g = land.getContext('2d');
    const height = (x, y) =>
      Math.sin(x * 3.1 + 0.6) * Math.cos(y * 2.7 - 0.5) + 0.55 * Math.sin(x * 5.3 + y * 4.1) + 0.3 * Math.cos(x * 9 - y * 6);
    const cell = 7;
    g.strokeStyle = 'rgba(20,63,38,.3)';
    const cols = Math.ceil(s.w / cell);
    const rows = Math.ceil(s.h / cell);
    const at = (i, j) => height((i * cell) / s.h, (j * cell) / s.h);
    for (let lv = -1.7, n = 0; lv < 1.8; lv += 0.16, n++) {
      g.lineWidth = n % 5 ? 0.8 : 1.8;
      g.beginPath();
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          const v = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
          const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
          const p = [];
          for (let e = 0; e < 4; e++) {
            const f = (e + 1) % 4;
            if (v[e] < lv !== v[f] < lv) {
              const t = (lv - v[e]) / (v[f] - v[e]);
              p.push([(c[e][0] + (c[f][0] - c[e][0]) * t) * cell, (c[e][1] + (c[f][1] - c[e][1]) * t) * cell]);
            }
          }
          for (let q = 0; q + 1 < p.length; q += 2) {
            g.moveTo(...p[q]);
            g.lineTo(...p[q + 1]);
          }
        }
      }
      g.stroke();
    }
  }

  function trail(g, s, pts, color, width, dash) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.setLineDash(dash);
    g.lineJoin = 'round';
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p[0] * s.w, p[1] * s.h) : g.moveTo(p[0] * s.w, p[1] * s.h)));
    g.stroke();
    g.setLineDash([]);
  }
  function rover(g, x, y, a, body, face) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.fillStyle = '#07171f';
    for (const [wx, wy] of [[-11, -15], [5, -15], [-11, 10], [5, 10]]) g.fillRect(wx, wy, 10, 5);
    g.fillStyle = body;
    g.beginPath();
    g.roundRect(-16, -11, 32, 22, 5);
    g.fill();
    g.fillStyle = face;
    g.beginPath();
    g.moveTo(3, -6);
    g.lineTo(12, 0);
    g.lineTo(3, 6);
    g.fill();
    g.restore();
  }

  function draw(g, dt, s) {
    if (dt) {
      step(dt / 2);
      step(dt / 2);
    }
    g.clearRect(0, 0, s.w, s.h);
    if (land) g.drawImage(land, 0, 0);
    trail(g, s, truth, '#143f26', 3, []);
    trail(g, s, guess, '#e0301e', 3, [8, 6]);
    if (k < route.length) {
      const [x, y] = route[k];
      g.strokeStyle = '#143f26';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x * s.w, y * s.h, 9, 0, 7);
      g.moveTo(x * s.w - 14, y * s.h);
      g.lineTo(x * s.w + 14, y * s.h);
      g.moveTo(x * s.w, y * s.h - 14);
      g.lineTo(x * s.w, y * s.h + 14);
      g.stroke();
    }
    g.globalAlpha = 0.85;
    rover(g, est.x * s.w, est.y * s.h, est.a, '#e0301e', '#fff');
    g.globalAlpha = 1;
    rover(g, robot.x * s.w, robot.y * s.h, robot.a, '#fff', '#143f26');
    if (clock - shown > 0.25) {
      shown = clock;
      readout.textContent = `${(err * DEG).toFixed(err * DEG < 9.95 ? 1 : 0)}°`;
    }
  }

  function drawDial(g, dt, s) {
    g.clearRect(0, 0, s.w, s.h);
    const c = s.w / 2;
    const r = s.w * 0.29;
    g.strokeStyle = 'rgba(20,63,38,.45)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(c, c, r, 0, 7);
    g.moveTo(c - s.w * 0.46, c);
    g.lineTo(c + s.w * 0.46, c);
    g.moveTo(c, c - s.w * 0.46);
    g.lineTo(c, c + s.w * 0.46);
    g.stroke();
    g.fillStyle = calBox.checked ? '#143f26' : '#e0301e';
    for (const [x, y] of samples) {
      g.beginPath();
      g.arc(c + x * r, c + y * r, 2, 0, 7);
      g.fill();
    }
  }
  // give the page something to show before the first frame runs
  for (let i = 0; i < 700; i++) step(1 / 60);
  stage(canvas, { draw, resize: terrain });
  stage(dial, { draw: drawDial });
  return { step, get error() { return err * DEG; }, restart };
}
