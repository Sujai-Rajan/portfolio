// Shared by every page: the header, the light that follows the pointer over a panel, and the clips.
import './track.js';
import './motion.js';

const top = document.querySelector('.top');
const bar = () => top.classList.toggle('solid', scrollY > 40);
addEventListener('scroll', bar, { passive: true });
bar();

addEventListener('pointermove', (e) => {
  const p = e.target.closest?.('.panel');
  if (!p || e.pointerType === 'touch') return;
  const b = p.getBoundingClientRect();
  p.style.setProperty('--mx', `${e.clientX - b.left}px`);
  p.style.setProperty('--my', `${e.clientY - b.top}px`);
}, { passive: true });

// Clips play while they are on screen. With reduced motion they wait for a click.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
for (const v of document.querySelectorAll('video')) {
  if (calm) {
    v.controls = true;
    continue;
  }
  new IntersectionObserver(([e]) => (e.isIntersecting ? v.play().catch((err) => { if (err.name === 'NotAllowedError') v.controls = true; }) : v.pause())).observe(v);
}

// Copying the address is quicker than a mail program opening by surprise.
document.addEventListener('click', async (e) => {
  const b = e.target.closest?.('[data-copy]');
  if (!b) return;
  const was = b.textContent;
  try {
    await navigator.clipboard.writeText(b.dataset.copy);
    b.textContent = 'Copied';
  } catch {
    location.href = `mailto:${b.dataset.copy}`;
    return;
  }
  setTimeout(() => { b.textContent = was; }, 1800);
});

// Links made before the section was renamed still land on it.
const moved = () => {
  if (location.hash !== '#atreus') return;
  location.replace('#datamatrix-recovery');
};
addEventListener('hashchange', moved);
moved();

// A link to a section has to end up there, though demos, pictures and the scroll effects
// keep changing the page for a moment. Hold it until the visitor takes over.
function hold() {
  const el = location.hash && document.getElementById(location.hash.slice(1));
  if (!el) return;
  let taken = false;
  const take = () => { taken = true; };
  for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(type, take, { once: true, passive: true });
  const until = Date.now() + 6000;
  const align = () => {
    if (taken || Date.now() > until) return;
    const off = el.getBoundingClientRect().top - parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop || 0);
    if (Math.abs(off) > 2) scrollTo({ top: scrollY + off, behavior: 'instant' });
    setTimeout(align, 150);
  };
  align();
}
hold();
