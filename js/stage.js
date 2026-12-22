// A canvas that keeps itself sharp and only runs while it is on screen.
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

export function stage(canvas, { draw, resize }) {
  const g = canvas.getContext('2d');
  const s = { w: 0, h: 0, g, paint: () => draw(g, 0, s) };
  let last = 0;
  let on = false;
  let id = 0;

  function fit() {
    const r = Math.min(window.devicePixelRatio || 1, 2);
    s.w = canvas.clientWidth;
    s.h = canvas.clientHeight;
    canvas.width = Math.round(s.w * r);
    canvas.height = Math.round(s.h * r);
    g.setTransform(r, 0, 0, r, 0, 0);
    if (resize) resize(s);
    draw(g, 0, s);
  }
  function tick(now) {
    if (!on) return;
    const dt = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    draw(g, dt, s);
    id = requestAnimationFrame(tick);
  }
  new ResizeObserver(fit).observe(canvas);
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting === on) return;
    on = e.isIntersecting;
    if (on) {
      last = performance.now();
      id = requestAnimationFrame(tick);
    } else cancelAnimationFrame(id);
  }).observe(canvas);
  return s;
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export function noise() {
  return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
}
export function css(el, name) {
  return getComputedStyle(el).getPropertyValue(name).trim();
}
