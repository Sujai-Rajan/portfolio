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
    if (truth.length > 1500) {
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
    const p = [clamp((e.clientX - b.left) / b.width, 0.1, 0.9), clamp((e.clientY - b.top) / b.height, 0.14, 0.86)];
    route = [p, ...lap()];
    k = 0;
  });

  // the ground, as a drone would photograph it. It was generated for this page.
  const land = new Image();
  land.src = new URL('../assets/tex/field.webp', import.meta.url);
  const terrain = (s) => {
    if (s.w && s.h) aspect = s.w / s.h;
  };
  function ground(g, s) {
    if (!land.naturalWidth) return;
    const k = Math.max(s.w / land.naturalWidth, s.h / land.naturalHeight);
    const w = land.naturalWidth * k;
    const h = land.naturalHeight * k;
    g.drawImage(land, (s.w - w) / 2, (s.h - h) / 2, w, h);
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
  // a four-wheeled rover from above
  function rover(g, x, y, a, body, face) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.shadowColor = 'rgba(0,0,0,.55)';
    g.shadowBlur = 10;
    g.shadowOffsetX = 5;
    g.shadowOffsetY = 7;
    g.fillStyle = '#1d201e';
    for (const [wx, wy] of [[-17, -17], [5, -17], [-17, 11], [5, 11]]) {
      g.beginPath();
      g.roundRect(wx, wy, 13, 6, 2.5);
      g.fill();
    }
    g.fillStyle = body;
    g.beginPath();
    g.roundRect(-18, -12, 36, 24, 6);
    g.fill();
    g.shadowColor = 'transparent';
    g.fillStyle = face;
    g.beginPath();
    g.roundRect(-13, -8, 17, 16, 3);
    g.fill();
    g.beginPath();
    g.moveTo(8, -5);
    g.lineTo(15, 0);
    g.lineTo(8, 5);
    g.fill();
    g.fillStyle = '#6d746f';
    g.beginPath();
    g.arc(-4.5, 0, 4, 0, 7);
    g.fill();
    g.restore();
  }

  function draw(g, dt, s) {
    if (dt) {
      step(dt / 2);
      step(dt / 2);
    }
    g.clearRect(0, 0, s.w, s.h);
    ground(g, s);
    trail(g, s, truth, 'rgba(0,0,0,.35)', 6, []);
    trail(g, s, truth, '#f3f6f3', 3, []);
    trail(g, s, guess, 'rgba(0,0,0,.35)', 6, []);
    trail(g, s, guess, '#ff8a3d', 3, [9, 5]);
    if (k < route.length) {
      const [x, y] = route[k];
      g.strokeStyle = '#f3f6f3';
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
    rover(g, est.x * s.w, est.y * s.h, est.a, '#ff8a3d', '#050806');
    g.globalAlpha = 1;
    rover(g, robot.x * s.w, robot.y * s.h, robot.a, '#f3f6f3', '#050806');
    if (clock - shown > 0.25) {
      shown = clock;
      readout.textContent = `${(err * DEG).toFixed(err * DEG < 9.95 ? 1 : 0)}°`;
    }
  }

  function drawDial(g, dt, s) {
    g.clearRect(0, 0, s.w, s.h);
    const c = s.w / 2;
    const r = s.w * 0.29;
    g.strokeStyle = 'rgba(160,168,162,.5)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(c, c, r, 0, 7);
    g.moveTo(c - s.w * 0.46, c);
    g.lineTo(c + s.w * 0.46, c);
    g.moveTo(c, c - s.w * 0.46);
    g.lineTo(c, c + s.w * 0.46);
    g.stroke();
    g.fillStyle = calBox.checked ? '#f3f6f3' : '#ff8a3d';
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
