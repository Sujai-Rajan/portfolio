// Shared by every page: the header, the light that follows the pointer over a panel, and the clips.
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
