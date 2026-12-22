// The header: clear over the first screen, solid after it, out of the way on the way down.
const top = document.querySelector('.top');
let was = scrollY;
addEventListener('scroll', () => {
  const y = scrollY;
  top.classList.toggle('solid', y > 80);
  top.classList.toggle('away', y > 500 && y > was + 2);
  was = y;
}, { passive: true });
top.classList.toggle('solid', scrollY > 80);
