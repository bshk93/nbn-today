// Sets the page's theme before first paint.
//
// Loaded as a plain blocking <script> in every page's <head>, right after
// <meta charset>. nav.js owns theming (the picker, the catalog fetch, unlocks),
// but it loads at the end of <body> — or, on team pages, is injected by
// team.js — so by the time it runs the browser has already painted once in the
// default theme. Without this file every page flashed default → chosen theme.
//
// This must pick the same theme nav.js's _activeTheme() does, or nav.js will
// flip it a moment later and the flash comes back. It reads the same
// localStorage keys and applies the same rule: the stored preference ('auto'
// follows the system), unless the cached catalog says it is locked for this
// browser, in which case the default. Keep the two in step.
(function () {
  var DEFAULT = 'nbn-today';
  function read(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; }
  }
  var pref = DEFAULT;
  try { pref = localStorage.getItem('nbn_theme_pref') || DEFAULT; } catch (e) { /* private browsing */ }
  var id = pref;
  if (pref === 'auto') {
    id = (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches)
      ? 'nbn-today-light' : 'nbn-today';
  }
  var catalog = read('nbn_theme_catalog', null);
  if (!Array.isArray(catalog) || !catalog.length) {
    catalog = [{ id: 'nbn-today', free: true }, { id: 'nbn-today-light', free: true }];
  }
  var entry = null;
  for (var i = 0; i < catalog.length; i++) if (catalog[i] && catalog[i].id === id) { entry = catalog[i]; break; }
  var usable = !entry || entry.free
    || read('nbn_themes_owned', []).indexOf(id) !== -1
    || read('nbn_themes_free', []).indexOf(id) !== -1;
  document.documentElement.setAttribute('data-theme', usable ? id : DEFAULT);
})();

// The sidebar's open/rail state, for the same reason: css/sidebar.css reserves
// its width off <html data-sidebar>, and nav.js draws it only at the end of
// <body>. Same keys and defaults as _sidebarMode() in nav.js — keep them in
// step: with a mouse, rail unless kept open; on a touch screen, open unless
// collapsed.
(function () {
  var root = document.documentElement;
  if (root.hasAttribute('data-no-sidebar')) return;
  var hover = !!(window.matchMedia && window.matchMedia('(hover: hover)').matches);
  var mode = hover ? 'rail' : 'open';
  try {
    if (hover) { if (localStorage.getItem('nbn_sidebar_keep') === 'open') mode = 'open'; }
    else if (localStorage.getItem('nbn_sidebar') === 'rail') mode = 'rail';
  } catch (e) { /* private browsing */ }
  root.setAttribute('data-sidebar', mode);
})();

// Start every shared stylesheet and font downloading now. The sheets reach the
// page through @import, four levels deep (shared → theme, nav-chrome → fonts,
// dialogs, components, sidebar → team-colors, ui-icons), and the browser only
// finds each level after downloading the one above it: four render-blocking
// round trips before first paint, then the fonts after those. Preloading here
// makes it two. The @imports stay as they are, so the cascade is unchanged;
// a new shared sheet works without being listed, it just isn't hurried.
//
// These two lists are also written into every page's <head> as static
// <link rel="preload"> tags (build/head_preloads.py reads them from here), so
// the downloads start while the page is still arriving instead of after this
// script. A page with that block skips the ones below; a page without it
// (one added since the last run) still gets them.
(function () {
  var head = document.head;
  if (!head || document.querySelector('link[data-nbn-preload]')) return;
  function preload(href, as, type) {
    var l = document.createElement('link');
    l.rel = 'preload'; l.as = as; l.href = href;
    if (type) { l.type = type; l.crossOrigin = 'anonymous'; }
    head.appendChild(l);
  }
  ['theme', 'nav-chrome', 'fonts', 'dialogs', 'components', 'sidebar', 'team-colors', 'ui-icons']
    .forEach(function (n) { preload('/css/' + n + '.css', 'style'); });
  ['InterVariable.subset', 'BarlowCondensed-700-latin', 'BarlowCondensed-600-latin']
    .forEach(function (n) { preload('/fonts/' + n + '.woff2', 'font', 'font/woff2'); });
})();

// Tell the server when a page breaks (POST /api/clientlog, read by admins).
// Here because this is the first script on every page, so it hears errors from
// all the ones after it. Live hosts only: dev and local previews would fill the
// log with work in progress. Query strings are cut before sending, the server
// cuts them again along with anything shaped like a token.
(function () {
  if (!/^(www\.|pdc\.)?nbn\.today$/.test(location.hostname) || !window.fetch) return;
  // Nothing to fix: extensions, other sites' scripts, and requests cut off by
  // leaving the page or losing signal.
  var NOISE = /^Script error\.?$|ResizeObserver loop|AbortError|Failed to fetch|Load failed|NetworkError when|connection was lost|extension:\/\//i;
  var MAX = 5, seen = {}, sent = 0, leaving = false;
  function noQuery(s) { return String(s || '').replace(/[?#][^\s:)"']*/g, ''); }
  function report(message, source, line, col, stack) {
    try {
      message = String(message || '').slice(0, 400);
      source = noQuery(source); stack = noQuery(stack).slice(0, 1500);
      var key = message + source + line;
      if (leaving || !message || sent >= MAX || seen[key] || NOISE.test(message + ' ' + source + ' ' + stack) || NOISE.test(message)) return;
      seen[key] = true; sent++;
      fetch('/api/clientlog', {
        method: 'POST', keepalive: true, credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: message, source: source, line: line, col: col, stack: stack, page: location.pathname })
      }).catch(function () { /* nothing to do about it */ });
    } catch (e) { /* reporting must never be what breaks a page */ }
  }
  window.addEventListener('pagehide', function () { leaving = true; });
  window.addEventListener('pageshow', function () { leaving = false; });
  // Capture phase, because a script that fails to load doesn't bubble.
  window.addEventListener('error', function (e) {
    var el = e.target;
    if (el && el.tagName) {
      if (el.tagName === 'SCRIPT' && el.src && el.src.indexOf(location.origin + '/') === 0) report('Script failed to load', el.src);
      return;
    }
    report(e.message, e.filename, e.lineno, e.colno, e.error && e.error.stack);
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason, isErr = r && typeof r === 'object' && r.message;
    report('Unhandled rejection: ' + (isErr ? (r.name || 'Error') + ': ' + r.message : r), '', undefined, undefined, isErr && r.stack);
  });
})();
