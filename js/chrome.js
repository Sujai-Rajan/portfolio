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

// Project photo slideshows. They move only while on screen, wait while pointed at,
// and stay still with reduced motion, where the thumbnails just switch the photo.
for (const fig of document.querySelectorAll('figure.gallery')) {
  const slides = [...fig.querySelectorAll(':scope > img')];
  const thumbs = [...fig.querySelectorAll('.thumbs button')];
  let at = 0, timer, seen = false, held = false;

  const restart = () => {
    clearTimeout(timer);
    fig.classList.remove('playing');
    if (calm || !seen || held) return;
    void fig.offsetWidth; // restarts the bar on the current thumbnail
    fig.classList.add('playing');
    timer = setTimeout(() => show((at + 1) % slides.length), 2000);
  };

  const show = (i) => {
    if (i !== at) {
      const prev = slides[at], next = slides[i];
      at = i;
      next.loading = 'eager';
      for (const s of slides) {
        s.classList.toggle('on', s === prev || s === next);
        s.style.zIndex = s === next ? 2 : s === prev ? 1 : 0;
        window.gsap?.killTweensOf(s);
      }
      thumbs.forEach((t, k) => t.setAttribute('aria-pressed', String(k === i)));
      if (!calm && window.gsap) {
        window.gsap.timeline()
          .fromTo(next, { clipPath: 'inset(0% 0% 0% 100%)', scale: 1.18 }, { clipPath: 'inset(0% 0% 0% 0%)', scale: 1.02, duration: 0.6, ease: 'power3.inOut' })
          .add(() => prev.classList.remove('on'))
          .to(next, { scale: 1.06, duration: 1.6, ease: 'none' });
      } else {
        prev.classList.remove('on');
      }
    }
    restart();
  };

  thumbs.forEach((t, i) => t.addEventListener('click', () => show(i)));
  fig.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { held = true; restart(); } });
  fig.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { held = false; restart(); } });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; restart(); }, { threshold: 0.4 }).observe(fig);
}
