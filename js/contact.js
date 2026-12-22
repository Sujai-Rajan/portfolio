import './chrome.js';

document.querySelector('#note').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const subject = encodeURIComponent(`Robotics role, from ${f.get('who')}`);
  const body = encodeURIComponent(`${f.get('what')}\n\n${f.get('who')}`);
  location.href = `mailto:ping2sujai@gmail.com?subject=${subject}&body=${body}`;
});

// Asking for a call. The visitor's own calendar sends me the invite, so it is pending until I accept it.
const HOME = 'America/Chicago';
const MINUTES = 30;
const DAYS = 10;
const book = document.querySelector('#book');
const part = (q) => book.querySelector(q);
const say = (d, o, timeZone) => new Intl.DateTimeFormat('en-US', { ...o, timeZone }).format(d);

// the moment when clocks in US Central time show this time
function central(y, m, d, minutes) {
  const guess = Date.UTC(y, m, d, 0, minutes);
  const f = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: HOME, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
  }).formatToParts(guess).map((p) => [p.type, +p.value]));
  return new Date(guess + (guess - Date.UTC(f.year, f.month - 1, f.day, f.hour, f.minute)));
}

const today = say(new Date(), { year: 'numeric', month: 'numeric', day: 'numeric' }, HOME).split('/').map(Number);
const days = [];
for (let i = 1; days.length < DAYS; i++) {
  const d = new Date(Date.UTC(today[2], today[0] - 1, today[1] + i));
  const date = `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
  if (d.getUTCDay() % 6 && date !== '12/25' && date !== '1/1') days.push(d);
}
const chip = (name, value, text, on) => `<label><input type="radio" name="${name}" value="${value}"${on ? ' checked' : ''}><span>${text}</span></label>`;
part('[data-days]').innerHTML = days.map((d, i) => chip('day', i, `<small>${say(d, { weekday: 'short' }, 'UTC')}</small>${say(d, { month: 'short', day: 'numeric' }, 'UTC')}`, !i)).join('');
part('[data-times]').innerHTML = Array.from({ length: 16 }, (_, i) => chip('time', 540 + i * MINUTES, '', i === 4)).join('');
part('[data-zone]').textContent = `in your time zone, ${say(new Date(), { timeZoneName: 'long' }).split(', ').pop()}`;

function pick() {
  const f = new FormData(book);
  const d = days[f.get('day')];
  const at = (m) => central(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), +m);
  part('[data-times]').querySelectorAll('input').forEach((i) => { i.nextSibling.textContent = say(at(i.value), { hour: 'numeric', minute: '2-digit' }); });
  const from = at(f.get('time'));
  const to = new Date(+from + MINUTES * 6e4);
  const when = say(from, { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  part('[data-picked]').textContent = when;
  const zoned = say(from, { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  const title = 'Call with Sujai Rajan about a robotics role';
  const notes = 'Pending until Sujai accepts.\n\nCompany and role:\nPhone number or video link:';
  const url = (base, q) => `${base}?${Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
  const flat = (t) => t.toISOString().replace(/[-:]|\.\d+/g, '');
  part('[data-google]').href = url('https://calendar.google.com/calendar/render', { action: 'TEMPLATE', text: title, dates: `${flat(from)}/${flat(to)}`, details: notes, add: 'ping2sujai@gmail.com' });
  part('[data-outlook]').href = url('https://outlook.office.com/calendar/0/deeplink/compose', { path: '/calendar/action/compose', rru: 'addevent', subject: title, startdt: from.toISOString(), enddt: to.toISOString(), body: notes, to: 'ping2sujai@gmail.com' });
  part('[data-email]').href = url('mailto:ping2sujai@gmail.com', {
    subject: `Call request: ${say(from, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}`,
    body: `Hi Sujai,\n\nCan we talk on ${zoned}?\n\nCompany and role:\nPhone number or video link:\n`,
  });
}
book.addEventListener('change', pick);
book.addEventListener('submit', (e) => e.preventDefault());
pick();
