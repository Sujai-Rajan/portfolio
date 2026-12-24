// Anonymous usage events for Umami: what gets read, for how long, and which links and demos get used.
const send = (name) => window.umami?.track(name);
const once = new Set();
const sendOnce = (name) => { if (!once.has(name)) { once.add(name); send(name); } };

const kind = (el) => {
  if (el.matches('[data-copy]')) return 'email-copied';
  if (el.matches('[data-google], [data-outlook], [data-email]')) return 'book-call';
  const href = el.getAttribute('href') || '';
  if (href.endsWith('.pdf')) return 'resume';
  if (href.startsWith('mailto:')) return 'email';
  if (href.includes('linkedin.com')) return 'linkedin';
  if (href.includes('github.com')) return 'github';
  return '';
};

// Sections of the home page and project cards. Each page is also timed as a whole.
const page = location.pathname.split('/').pop().replace('.html', '') || 'index';
// A renamed section keeps its first name in the numbers, so its history stays in one row.
const was = { 'datamatrix-recovery': 'atreus' };
const label = (el) => { const id = was[el.id] || el.id; return el.matches('article') ? `card-${id}` : id || 'intro'; };
let parts = [...document.querySelectorAll('section.hero, section.band[id], article.panel[id]')];

document.addEventListener('click', (e) => {
  const el = e.target.closest?.('a, [data-copy]');
  const name = el && kind(el);
  if (name) send(name);
  const control = e.target.closest?.('button:not([data-copy]), input, canvas');
  const part = control?.closest('section.hero, section.band[id], article.panel[id]');
  if (part) sendOnce(`try-${label(part)}`);
}, true);
document.addEventListener('submit', (e) => { if (e.target.id === 'note') send('contact-form'); }, true);

// Time counts while a part holds the middle of the screen, the tab is in front and the visitor is active.
const current = new Set();
const middle = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) current[isIntersecting ? 'add' : 'delete'](target);
}, { rootMargin: '-50% 0px -49% 0px' });
for (const el of parts) middle.observe(el);

let active = Date.now();
for (const type of ['pointermove', 'pointerdown', 'keydown', 'scroll', 'touchstart']) {
  addEventListener(type, () => { active = Date.now(); }, { passive: true, capture: true });
}
const seconds = new Map();
const marks = [10, 30, 60, 120, 300];
setInterval(() => {
  if (document.hidden || Date.now() - active > 90000) return;
  for (const name of [`page-${page}`, ...[...current].map(label)]) {
    const n = (seconds.get(name) || 0) + 1;
    seconds.set(name, n);
    if (n === 2) send(`view-${name}`);
    if (marks.includes(n)) send(`stay-${name}-${n}`);
  }
}, 1000);
