import './chrome.js';
import { calm } from './stage.js';
import { slam } from './slam.js';
import { sfm } from './sfm.js';
import { pose } from './pose.js';
import { fusion } from './fusion.js';

const $ = (q) => document.querySelector(q);

// Each demo starts when it is close to the screen, and one failing can't stop the rest.
const running = {};
for (const [name, make, at] of [['slam', slam, '#slam'], ['sfm', sfm, '#sfm'], ['pose', pose, '#pose'], ['fusion', fusion, '#outdoor']]) {
  const root = $(at);
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    Promise.resolve().then(() => make(root)).then((d) => {
      running[name] = d;
    }).catch((err) => console.error(name, err));
  }, { rootMargin: '700px' });
  io.observe(root);
}

for (const v of document.querySelectorAll('video')) {
  if (calm.matches) {
    v.controls = true;
    continue;
  }
  new IntersectionObserver(([e]) => (e.isIntersecting ? v.play().catch(() => { v.controls = true; }) : v.pause())).observe(v);
}

// The opening needs WebGL. Without it the still picture stays.
const track = $('.track');
const hero = $('.hero');
import('./home3d.js').then(async ({ createHome }) => {
  running.home = await createHome({
    canvas: hero.querySelector('canvas'),
    hero,
    feed: { frame: $('.feed .frame'), canvas: $('.feed canvas'), marks: $('.feed svg') },
    still: calm.matches,
  });
  hero.classList.add('live');
  scrolled();
}).catch((err) => {
  console.warn('3D scene unavailable', err);
  hero.classList.add('nogl');
});

// Scroll drives two things: the climb over the map, and the sentence lighting up.
const line = $('.say-it p');
const words = line.textContent.trim().split(/\s+/).map((w) => {
  const s = document.createElement('span');
  s.textContent = w;
  return s;
});
line.replaceChildren(...words.flatMap((s) => [s, ' ']));
function scrolled() {
  if (calm.matches) return;
  const go = Math.min(1, Math.max(0, scrollY / (track.offsetHeight - innerHeight)));
  hero.style.setProperty('--go', go.toFixed(4));
  hero.classList.toggle('gone', go > 0.34);
  running.home?.climb(go);
  const b = line.getBoundingClientRect();
  const t = (innerHeight * 0.86 - b.top) / (b.height + innerHeight * 0.34);
  words.forEach((w, i) => w.style.setProperty('--lit', Math.min(1, Math.max(0, t * (words.length + 4) - i)).toFixed(2)));
}
addEventListener('scroll', scrolled, { passive: true });
addEventListener('resize', scrolled);
scrolled();
window.demos = running;
