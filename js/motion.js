// Smooth scrolling (Lenis), scroll animation (GSAP) and the point field behind a few headings (Vanta).
// Extras only: with reduced motion, or if a library fails to load, the page is simply still.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const load = (file) => new Promise((done, fail) => {
  const s = document.createElement('script');
  s.src = new URL(`../vendor/${file}`, import.meta.url);
  s.onload = done;
  s.onerror = () => fail(new Error(`${file} did not load`));
  document.head.append(s);
});

async function scrolling() {
  await load('gsap.min.js');
  await Promise.all([load('ScrollTrigger.min.js'), load('SplitText.min.js'), load('lenis.min.js')]);
  const { gsap, ScrollTrigger, SplitText, Lenis } = window;
  gsap.registerPlugin(ScrollTrigger, SplitText);

  const lenis = new Lenis({ anchors: true, allowNestedScroll: true });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
  document.documentElement.classList.add('gs');

  const line = document.createElement('div');
  line.className = 'progress';
  line.setAttribute('aria-hidden', 'true');
  document.body.append(line);
  gsap.fromTo(line, { scaleX: 0 }, { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: 0.3 } });

  // Cards come up in the order they are read.
  const cards = gsap.utils.toArray('.rise, .work article, .jobs > li, .posts > li, .skills > .panel, .real > div');
  const unseen = cards.filter((c) => c.getBoundingClientRect().top > innerHeight * 0.9);
  gsap.set(unseen, { opacity: 0, y: 56 });
  const batch = ScrollTrigger.batch(unseen, {
    start: 'top 92%',
    once: true,
    onEnter: (els) => gsap.to(els, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out', stagger: 0.09, overwrite: true, clearProps: 'opacity,transform' }),
  });
  // Filtering projects moves cards around, so from then on they are all simply there.
  document.querySelector('.sift')?.addEventListener('click', () => {
    batch.forEach((t) => t.kill());
    gsap.killTweensOf(unseen);
    gsap.set(unseen, { clearProps: 'opacity,transform' });
  });

  for (const el of gsap.utils.toArray('.grow')) {
    gsap.fromTo(el, { scale: 0.92 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: el, start: 'top bottom', end: 'top 30%', scrub: true } });
  }
  // Pictures drift a little inside their frames. The recovery engine card is left alone: its labels sit at the edges.
  for (const img of gsap.utils.toArray('.work article:not(#datamatrix-recovery) figure:not(.gallery) > img, .shot:not(.gallery) > img')) {
    gsap.fromTo(img, { yPercent: -4, scale: 1.1 }, { yPercent: 4, scale: 1.1, ease: 'none', scrollTrigger: { trigger: img.parentElement, scrub: true } });
  }

  // The headline numbers count up the first time they are seen.
  for (const b of gsap.utils.toArray('.nums b')) {
    const parts = [...b.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && /\d/.test(n.textContent))
      .map((node) => ({ node, text: node.textContent }));
    const at = { k: 0 };
    gsap.to(at, {
      k: 1, duration: 1.4, ease: 'power2.out',
      scrollTrigger: { trigger: b, start: 'top 92%', once: true },
      onUpdate: () => parts.forEach((p) => { p.node.textContent = at.k === 1 ? p.text : p.text.replace(/\d+/g, (n) => Math.round(n * at.k)); }),
    });
  }

  await document.fonts.ready;
  for (const h of gsap.utils.toArray('.pitch h1, .page h1, .intro h2, .talk h1, .talk h2')) {
    const split = SplitText.create(h, { type: 'words', mask: 'words', wordsClass: 'word' });
    gsap.from(split.words, {
      yPercent: 115, duration: 1, ease: 'power4.out', stagger: 0.055,
      scrollTrigger: { trigger: h, start: 'top 94%', once: true },
      onComplete: () => split.revert(),
    });
  }

  // Demos and pictures change the page height as they arrive.
  let wait;
  new ResizeObserver(() => { clearTimeout(wait); wait = setTimeout(() => ScrollTrigger.refresh(), 200); }).observe(document.body);
}

// A floor of green points, like lidar returns. Three.js only arrives when a field is close to the screen.
function fields() {
  const spots = document.querySelectorAll('main > .page:not(.scene), #contact');
  if (!spots.length) return;
  let ready;
  const get = () => (ready ??= import('../vendor/three.module.min.js').then((THREE) => {
    window.THREE = { ...THREE };
    return load('vanta.dots.min.js').then(() => window.THREE);
  }));
  for (const spot of spots) {
    const field = document.createElement('div');
    field.className = 'field';
    field.setAttribute('aria-hidden', 'true');
    spot.classList.add('has-field');
    spot.prepend(field);
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      get().then((THREE) => window.VANTA.DOTS({
        el: field, THREE,
        color: 0x4be37a, backgroundColor: 0x050806, size: 4.2, spacing: 28, showLines: false,
        mouseControls: matchMedia('(hover: hover)').matches, touchControls: false, gyroControls: false,
      })).catch((err) => console.warn('point field unavailable', err));
    }, { rootMargin: '300px' });
    io.observe(spot);
  }
}

if (!calm) {
  scrolling().catch((err) => {
    console.warn('scroll animation unavailable', err);
    document.documentElement.classList.remove('gs');
  });
  fields();
}
