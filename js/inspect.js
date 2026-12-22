// Spot the bad boards on a pallet, then see what the cell checks.
const FAULTS = {
  cap: 'cap missing',
  turned: 'connector turned round',
  skew: 'not seated in its pocket',
  code: 'code unreadable',
};
const CHECKS = ['Seating', 'Connector', 'Cap', 'Orientation', 'Code'];
const FAILS = { skew: 0, turned: 3, cap: 2, code: 4 };

function code(ok, seed) {
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  let out = '<rect x="112" y="96" width="60" height="60" fill="#fbfbf8"/>';
  const n = 12;
  const m = 4;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const on = x === 0 || y === n - 1 || (y === 0 && x % 2 === 0) || (x === n - 1 && y % 2) || (x && y && x < n - 1 && y < n - 1 && r() > 0.5);
      if (on) out += `<rect x="${118 + x * m}" y="${102 + y * m}" width="4.3" height="4.3" fill="#0a0d0e"/>`;
    }
  }
  if (!ok) out += '<path d="M108 112 L176 134 L176 150 L108 128 Z" fill="#cfd6d2"/><path d="M130 92 L146 92 L160 160 L142 160 Z" fill="#e9edea"/>';
  return out;
}

function board(fault, seed) {
  const turned = fault === 'turned';
  return `<svg viewBox="0 0 200 250" aria-hidden="true">
    <rect width="200" height="250" rx="8" fill="#14191c"/>
    <rect x="13" y="13" width="174" height="224" rx="5" fill="#07171f"/>
    <g ${fault === 'skew' ? 'transform="rotate(5 100 125) translate(5 -3)"' : ''}>
      <rect x="18" y="18" width="164" height="214" rx="4" fill="#0b6644"/>
      <path d="M34 90 V170 H70 V210 M60 60 V90 H100 M150 60 V84 H176 M40 196 H100 V222 M118 170 V196 H160" fill="none" stroke="#138259" stroke-width="3"/>
      <g ${turned ? 'transform="rotate(180 76 46)"' : ''}>
        <rect x="40" y="30" width="72" height="30" rx="2" fill="#f1efe6"/>
        <rect x="40" y="30" width="16" height="10" fill="#07171f"/>
        ${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${48 + i * 10}" y="46" width="5" height="9" fill="#9aa6ab"/>`).join('')}
      </g>
      <circle cx="150" cy="46" r="17" fill="#0a4a32" stroke="#e2c06a" stroke-width="2"/>
      ${fault === 'cap' ? '<circle cx="150" cy="46" r="4" fill="#e2c06a"/>' : '<circle cx="150" cy="46" r="16" fill="#e2231a"/><circle cx="146" cy="41" r="6" fill="#ff7a6e"/>'}
      <rect x="42" y="104" width="46" height="46" rx="3" fill="#0c1012"/><circle cx="50" cy="112" r="3" fill="#8b979c"/>
      ${code(fault !== 'code', seed)}
      <rect x="44" y="182" width="58" height="26" rx="2" fill="#0c1012"/>
      <rect x="120" y="184" width="14" height="24" fill="#c9a878"/><rect x="142" y="184" width="14" height="24" fill="#c9a878"/>
    </g></svg>`;
}

export function inspect(root) {
  const row = root.querySelector('[data-pallet]');
  const say = root.querySelector('[data-say]');
  const go = root.querySelector('[data-check]');
  let faults = [];
  let picked = new Set();
  let shown = false;
  let first = true;

  function deal() {
    faults = [null, null, null, null, null];
    const kinds = Object.keys(FAULTS).sort(() => Math.random() - 0.5);
    const slots = [0, 1, 2, 3, 4].sort(() => Math.random() - 0.5);
    const n = 1 + Math.floor(Math.random() * 3);
    // the opening pallet always has two, so the page is the same for everyone
    if (first) {
      faults = [null, 'turned', null, 'cap', null];
      first = false;
    } else for (let i = 0; i < n; i++) faults[slots[i]] = kinds[i];
    picked = new Set();
    shown = false;
    row.replaceChildren(...faults.map((f, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pcb';
      b.setAttribute('aria-pressed', 'false');
      b.setAttribute('aria-label', `Board ${i + 1}${f ? `: ${FAULTS[f]}` : ': nothing visibly wrong'}`);
      b.innerHTML = `${board(f, 77 + i * 191 + Math.floor(Math.random() * 1e6))}<span class="mark">Reject</span><span class="verdict"></span>`;
      b.addEventListener('click', () => {
        if (shown) return;
        picked.has(i) ? picked.delete(i) : picked.add(i);
        b.setAttribute('aria-pressed', String(picked.has(i)));
      });
      return b;
    }));
    say.textContent = 'Some of these five should not go to coating. Mark the ones you would reject.';
    go.textContent = 'Run the cell';
  }

  function reveal() {
    shown = true;
    let right = 0;
    [...row.children].forEach((b, i) => {
      const f = faults[i];
      if (Boolean(f) === picked.has(i)) right += 1;
      b.classList.add(f ? 'bad' : 'good');
      b.style.setProperty('--i', i);
      b.querySelector('.verdict').innerHTML = CHECKS.map((c, k) => {
        const bad = f && FAILS[f] === k;
        return `<i class="${bad ? 'no' : 'yes'}">${c}</i>`;
      }).join('');
    });
    const bad = faults.map((f, i) => f && `board ${i + 1} ${FAULTS[f]}`).filter(Boolean).join(', ');
    say.textContent = `You called ${right} of 5 right. The cell rejects: ${bad}.`;
    go.textContent = 'Next pallet';
  }
  go.addEventListener('click', () => (shown ? deal() : reveal()));
  deal();
}
