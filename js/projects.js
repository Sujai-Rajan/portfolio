import './chrome.js';

const buttons = [...document.querySelectorAll('.sift button')];
const cards = [...document.querySelectorAll('.work article')];
const factory = document.querySelector('.work .intro');
for (const b of buttons) {
  b.addEventListener('click', () => {
    buttons.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    const k = b.dataset.kind;
    cards.forEach((c) => { c.hidden = Boolean(k) && !c.dataset.kind.split(' ').includes(k); });
    factory.hidden = [...factory.parentElement.querySelectorAll('article')].every((c) => c.hidden);
  });
}
