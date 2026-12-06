// December snow: a few flakes drifting down every page. Loaded by nav.js only
// in December. CSS animations on transform/opacity only, so the browser runs
// them off the main thread and pauses them in a background tab; the layer
// never takes a click (pointer-events: none) and sits under every modal.
//
// Off by default for anyone whose system asks for reduced motion (Windows'
// "Animation effects" off does this), on for everyone else. The account menu
// ("Snow", nav.js) stores an explicit choice per browser as nbn_snow = "on" or
// "off", and that choice beats the system setting either way.
(function () {
  const KEY = 'nbn_snow';
  const COUNT = 28;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let layer = null;

  function enabled() {
    let choice = null;
    try { choice = localStorage.getItem(KEY); } catch { /* private browsing */ }
    if (choice === 'on') return true;
    if (choice === 'off') return false;
    return !reduced.matches;
  }

  function injectStyle() {
    if (document.getElementById('nbn-snow-style')) return;
    const st = document.createElement('style');
    st.id = 'nbn-snow-style';
    st.textContent = `
      .nbn-snow { position: fixed; inset: 0; overflow: hidden; pointer-events: none; z-index: 9000; }
      .nbn-snow i {
        position: absolute; top: -2rem; font-style: normal; line-height: 1; user-select: none;
        color: var(--text-bright);
        animation: nbn-snow-fall linear infinite;
      }
      :root[data-theme$="-light"] .nbn-snow i { color: var(--text-muted); }
      .nbn-snow b { display: block; font-weight: normal; animation: nbn-snow-sway ease-in-out infinite alternate; }
      @keyframes nbn-snow-fall { to { transform: translateY(calc(100vh + 4rem)); } }
      @keyframes nbn-snow-sway { from { transform: translateX(-1.2rem); } to { transform: translateX(1.2rem); } }
    `;
    document.head.appendChild(st);
  }

  function start() {
    if (layer || !document.body) return;
    injectStyle();
    layer = document.createElement('div');
    layer.className = 'nbn-snow';
    layer.setAttribute('aria-hidden', 'true');
    const rnd = (a, b) => a + Math.random() * (b - a);
    for (let i = 0; i < COUNT; i++) {
      // The outer element falls and the inner one sways, each on its own
      // transform, so neither animation touches layout.
      const f = document.createElement('i');
      const b = document.createElement('b');
      const fall = rnd(9, 20), sway = rnd(2.5, 5);
      // Mostly small dots, with a real flake now and then.
      const flake = Math.random() < 0.4;
      b.textContent = flake ? '\u2744\uFE0E' : '•';  // text, not emoji
      f.style.left = rnd(0, 100) + 'vw';
      f.style.fontSize = rnd(0.45, flake ? 1.1 : 0.8) + 'rem';
      f.style.opacity = rnd(0.35, 0.85).toFixed(2);
      // A negative delay starts each flake part-way down, so the page doesn't
      // open on an empty sky with every flake lined up at the top.
      f.style.animationDuration = `${fall}s`;
      f.style.animationDelay = `${-rnd(0, fall)}s`;
      b.style.animationDuration = `${sway}s`;
      b.style.animationDelay = `${-rnd(0, sway)}s`;
      f.appendChild(b);
      layer.appendChild(f);
    }
    document.body.appendChild(layer);
  }

  function stop() {
    layer?.remove();
    layer = null;
  }

  function sync() { enabled() ? start() : stop(); }

  window.NbnSnow = {
    on: () => enabled(),
    set(on) {
      try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private browsing */ }
      sync();
      document.dispatchEvent(new Event('nbn:snow'));
    },
  };

  reduced.addEventListener?.('change', sync);
  if (document.body) sync();
  else document.addEventListener('DOMContentLoaded', sync);
})();
