import './chrome.js';
import { calm } from './stage.js';
import { reader } from './reader.js';
import { slam } from './slam.js';
import { sfm } from './sfm.js';
import { fusion } from './fusion.js';
import { inspect } from './inspect.js';
import { epoxy } from './epoxy.js';

const $ = (q) => document.querySelector(q);

// Each demo starts when it is close to the screen, and one failing can't stop the rest.
const demos = { reader: [reader, '#reader'], slam: [slam, '#slam'], sfm: [sfm, '#sfm'], fusion: [fusion, '#outdoor'], inspect: [inspect, '#inspection'], epoxy: [epoxy, '#epoxy'] };
const running = {};
for (const [name, [make, at]] of Object.entries(demos)) {
  const root = $(at);
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    try {
      running[name] = make(root);
    } catch (err) {
      console.error(name, err);
    }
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

// The bench needs WebGL. Without it the still picture stays.
const hero = $('.hero');
const says = $('.feed .says');
const links = [...document.querySelectorAll('.bench-list a')];
const blurbs = Object.fromEntries(links.map((a) => [a.hash.slice(1), a.dataset.blurb]));
function onRead(b) {
  links.forEach((a) => a.classList.toggle('at', Boolean(b && b.id) && a.hash === `#${b.id}`));
  says.replaceChildren();
  if (b && b.stopped) {
    const t = document.createElement('b');
    t.textContent = 'Stopped';
    says.append(t, 'Press the red button again to let it move.');
  } else if (b) {
    const t = document.createElement('b');
    t.textContent = b.title;
    const a = document.createElement('a');
    a.href = `#${b.id}`;
    a.textContent = blurbs[b.id];
    says.append(t, a);
  } else says.textContent = 'Looking for a code';
}
async function openBench() {
  const { createBench } = await import('./bench.js');
  await document.fonts.load('800 74px Archivo');
  const bench = createBench({
    canvas: hero.querySelector('canvas'),
    hero,
    feed: { frame: $('.feed .frame'), outline: $('.feed polygon') },
    onRead,
    onOpen: (b) => $(`#${b.id}`).scrollIntoView(),
    still: calm.matches,
  });
  hero.classList.add('live');
  links.forEach((a, i) => {
    const n = bench.boards.findIndex((b) => `#${b.id}` === a.hash);
    a.addEventListener('pointerenter', () => bench.aim(n));
    a.addEventListener('focus', () => bench.aim(n));
  });
  running.bench = bench;
}
openBench().catch((err) => {
  console.warn('3D bench unavailable', err);
  hero.classList.add('nogl');
});
window.demos = running;
