import './chrome.js';

document.querySelector('#note').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const subject = encodeURIComponent(`Robotics role, from ${f.get('who')}`);
  const body = encodeURIComponent(`${f.get('what')}\n\n${f.get('who')}`);
  location.href = `mailto:ping2sujai@gmail.com?subject=${subject}&body=${body}`;
});
