// The error reporter in theme-boot.js: what it sends, and what it leaves alone.
//   node tests/theme-boot.test.js
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'theme-boot.js'), 'utf8');

function page(hostname) {
  const on = {}, sent = [];
  const root = { setAttribute() {}, hasAttribute: () => true };
  const window = { addEventListener: (t, f) => { on[t] = f; }, fetch: true };
  vm.runInNewContext(src, {
    window, localStorage: { getItem: () => null },
    document: { documentElement: root, head: null },
    location: { hostname, origin: 'https://' + hostname, pathname: '/teams/BOS/' },
    fetch: (url, o) => { sent.push({ url, ...JSON.parse(o.body) }); return Promise.resolve(); },
  });
  return { on, sent };
}
const err = (message, extra) => ({ target: {}, message, filename: 'https://nbn.today/nav.js?t=secret', lineno: 4, colno: 2, ...extra });

let p = page('nbn.today');
p.on.error(err('x is undefined', { error: { stack: 'at f (https://nbn.today/nav.js?t=secret:4:2)' } }));
p.on.error(err('x is undefined'));
assert.equal(p.sent.length, 1, 'a repeat is sent once');
assert.equal(p.sent[0].url, '/api/clientlog');
assert.equal(p.sent[0].page, '/teams/BOS/');
assert(!JSON.stringify(p.sent).includes('secret'), 'no query strings');
assert(p.sent[0].stack.includes(':4:2'), 'line numbers survive');

p.on.unhandledrejection({ reason: new TypeError('nope') });
assert.equal(p.sent[1].message, 'Unhandled rejection: TypeError: nope');
p.on.unhandledrejection({ reason: undefined });
p.on.error({ target: { tagName: 'SCRIPT', src: 'https://nbn.today/gone.js' } });
assert.equal(p.sent[3].source, 'https://nbn.today/gone.js');
for (let i = 0; i < 9; i++) p.on.error(err('e' + i));
assert.equal(p.sent.length, 5, 'five a page at most');

p = page('nbn.today');
p.on.error(err('Script error.', { filename: '' }));
p.on.error(err('boom', { filename: 'chrome-extension://abc/x.js' }));
p.on.unhandledrejection({ reason: new TypeError('Failed to fetch') });
p.on.error({ target: { tagName: 'IMG', src: 'https://nbn.today/a.png' } });
p.on.error({ target: { tagName: 'SCRIPT', src: 'https://elsewhere.com/a.js' } });
p.on.pagehide();
p.on.error(err('while leaving'));
assert.equal(p.sent.length, 0, 'noise is not sent');

assert(!page('dev.nbn.today').on.error && page('pdc.nbn.today').on.error, 'live hosts only');
console.log('theme-boot: all passed');
