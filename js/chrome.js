// Shared by every page: the header, and the light that follows the pointer over a panel.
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
