#!/usr/bin/env node
// The Tonight graphic's holiday pictures: icons/holidays/<name>.svg for the
// homepage (tonight-hero.js) and the same drawing as <name>.png for the 11am
// Discord card (nbn-api routers/tonight_card.py; Pillow can't read SVG).
// Which holiday uses which is nbn-api's routers/holidays.py.
//
// To add or change one, edit ART and run it with Playwright available (as for
// tests/frontend):
//
//     node build/make_holiday_art.js
//
// The pictures sit on any team's colours, so each carries its own light or
// dark outline and never relies on the background.
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, '..', 'icons', 'holidays');
const SIZE = 344;   // twice the biggest size the card draws

const polar = (r, deg, c = 50) => {
  const a = (deg - 90) * Math.PI / 180;
  return [c + r * Math.cos(a), c + r * Math.sin(a)].map(v => +v.toFixed(2));
};
const starPts = (r, inner, c = 50, cy = c) => Array.from({ length: 10 }, (_, i) => {
  const [x, y] = polar(i % 2 ? r * inner : r, i * 36, 0);
  return `${(c + x).toFixed(2)},${(cy + y).toFixed(2)}`;
}).join(' ');
const spin = (n, fn) => Array.from({ length: n }, (_, i) => fn(i, i * 360 / n)).join('');

function firework() {
  const ring = (n, r0, r1, off, w, color) => spin(n, (i, d) => {
    const [x0, y0] = polar(r0, d + off), [x1, y1] = polar(r1, d + off);
    return `<path d="M${x0} ${y0}L${x1} ${y1}" stroke="${color}" stroke-width="${w}"/>`;
  });
  const dots = (n, r, off, size, color) => spin(n, (i, d) => {
    const [x, y] = polar(r, d + off);
    return `<circle cx="${x}" cy="${y}" r="${size}" fill="${color}"/>`;
  });
  return `<g stroke-linecap="round">${ring(12, 14, 36, 0, 3.6, '#ffd60a')}${ring(12, 20, 30, 15, 3, '#ff5fa2')}</g>`
    + dots(12, 44.5, 0, 3.2, '#fff3b0') + dots(12, 38, 15, 2.6, '#5ee0ff')
    + `<circle cx="50" cy="50" r="6.5" fill="#fff"/>`;
}

function snowflake() {
  return '<g stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none">'
    + spin(6, (i, d) => `<path transform="rotate(${d} 50 50)" d="M50 50V8M50 22l-10-9M50 22l10-9M50 36l-9-8M50 36l9-8"/>`)
    + '</g>';
}

function tree() {
  const ball = (x, y, c) => `<circle cx="${x}" cy="${y}" r="3.6" fill="${c}"/>`;
  return '<path d="M43 82h14v14H43z" fill="#8a5a33"/>'
    + '<g fill="#1fa251" stroke="#eafff0" stroke-width="2.4" stroke-linejoin="round">'
    + '<path d="M50 46L86 86H14z"/><path d="M50 29L78 64H22z"/><path d="M50 13L70 42H30z"/></g>'
    + '<g fill="none" stroke="#ffd60a" stroke-width="2.4" stroke-linecap="round">'
    + '<path d="M37 40q14 5 25-5M29 62q22 7 38-10M22 83q32 5 52-13"/></g>'
    + ball(46, 33, '#ff3b4e') + ball(56, 47, '#5ee0ff') + ball(39, 55, '#ff3b4e') + ball(66, 59, '#ff3b4e')
    + ball(34, 77, '#5ee0ff') + ball(52, 72, '#ff3b4e') + ball(71, 80, '#ff8fc0')
    + `<polygon points="${starPts(12, 0.45, 50, 13)}" fill="#ffd60a" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/>`;
}

function ornament() {
  return '<path d="M50 6a7 7 0 0 1 0 14" fill="none" stroke="#ffd60a" stroke-width="4"/>'
    + '<rect x="41" y="18" width="18" height="12" rx="2" fill="#ffd60a"/>'
    + '<circle cx="50" cy="61" r="33" fill="#e0243a" stroke="#fff" stroke-width="3"/>'
    + '<path d="M18.500 54q31.500 13 63 0v13q-31.500 13-63 0z" fill="#fff"/>'
    + '<ellipse cx="38" cy="43" rx="7" ry="4.500" transform="rotate(-35 38 43)" fill="#ff9aa6"/>';
}

function pumpkin() {
  return '<path d="M47 27q-2-13 9-19l6 6q-7 4-5 13z" fill="#4e9a3b" stroke="#24481c" stroke-width="2"/>'
    + '<g fill="#ff8a1f" stroke="#a8480a" stroke-width="2.4">'
    + '<ellipse cx="25" cy="58" rx="20" ry="29"/><ellipse cx="75" cy="58" rx="20" ry="29"/>'
    + '<ellipse cx="37" cy="58" rx="19" ry="32"/><ellipse cx="63" cy="58" rx="19" ry="32"/>'
    + '<ellipse cx="50" cy="58" rx="16" ry="33"/></g>'
    + '<g fill="#2a1200"><path d="M24 53l10-15 9 15zM57 53l9-15 10 15zM45 63l5-8 5 8z"/>'
    + '<path d="M20 65q30 14 60 0-5 21-30 21T20 65z"/></g>'
    + '<path d="M36 70h8v7h-8zM56 70h8v7h-8zM46 86v-6h8v6z" fill="#ff8a1f"/>';
}

function bat() {
  return '<path d="M50 36l4-9 4 10q3 3 4 8 6-14 15-18 14 4 20 22-9-3-15 3-6-3-12 4-6-2-20 14-14-16-20-14-6-7-12-4-6-6-15-3 6-18 20-22 9 4 15 18 1-5 4-8l4-10z"'
    + ' fill="#1b1226" stroke="#c9a6ff" stroke-width="2.6" stroke-linejoin="round"/>'
    + '<circle cx="46" cy="45" r="2.200" fill="#ffd60a"/><circle cx="54" cy="45" r="2.200" fill="#ffd60a"/>';
}

function ghost() {
  return '<path d="M20 92V42a30 32 0 0 1 60 0v50l-10-9-10 9-10-9-10 9-10-9z" fill="#fff" stroke="#8c86a8" stroke-width="2.600" stroke-linejoin="round"/>'
    + '<g fill="#2b2440"><ellipse cx="40" cy="42" rx="5" ry="7"/><ellipse cx="60" cy="42" rx="5" ry="7"/><ellipse cx="50" cy="59" rx="6" ry="8"/></g>';
}

function turkey() {
  const colors = ['#c8102e', '#ff8a1f', '#ffd60a', '#ff8a1f', '#c8102e', '#ff8a1f', '#ffd60a', '#ff8a1f', '#c8102e'];
  return colors.map((c, i) => `<path transform="rotate(${-92 + i * 23} 50 60)" d="M50 60q-14-28 0-48 14 20 0 48z" fill="${c}" stroke="#fff1d6" stroke-width="2"/>`).join('')
    + '<g stroke="#ff8a1f" stroke-width="3.500" stroke-linecap="round" fill="none"><path d="M43 86v9M57 86v9M38 96h9M53 96h9"/></g>'
    + '<ellipse cx="50" cy="69" rx="21" ry="21" fill="#7a431d" stroke="#fff1d6" stroke-width="2"/>'
    + '<circle cx="50" cy="45" r="13" fill="#93542a" stroke="#fff1d6" stroke-width="2"/>'
    + '<circle cx="45" cy="42" r="3.400" fill="#fff"/><circle cx="55" cy="42" r="3.400" fill="#fff"/>'
    + '<circle cx="45.500" cy="42.500" r="1.700" fill="#1a0d04"/><circle cx="54.500" cy="42.500" r="1.700" fill="#1a0d04"/>'
    + '<path d="M45.500 47.500h9L50 54z" fill="#ffd60a"/><path d="M52 52q5 4 1 10-4-3-1-10z" fill="#e0243a"/>';
}

function leaf() {
  return '<path d="M50 96V58" stroke="#ffe0b0" stroke-width="4" stroke-linecap="round"/>'
    + '<path d="M50 5l8 17 11-6-3 21 13-9 2 9 13-1-7 14 6 6-22 12 3 8-24-4-24 4 3-8L7 56l6-6-7-14 13 1 2-9 13 9-3-21 11 6z" fill="#e8601c" stroke="#ffe0b0" stroke-width="2.600" stroke-linejoin="round"/>'
    + '<path d="M50 74V28M50 58l20-15M50 58L30 43" stroke="#ffe0b0" stroke-width="2" stroke-linecap="round" fill="none"/>';
}

function heart() {
  return '<path d="M50 90C14 62 6 46 8 31 11 10 38 5 50 27 62 5 89 10 92 31c2 15-6 31-42 59z" fill="#ff2d62" stroke="#fff" stroke-width="3.500" stroke-linejoin="round"/>'
    + '<path d="M20 34q2-12 13-13" fill="none" stroke="#ffb3c7" stroke-width="5" stroke-linecap="round"/>';
}

function shamrock() {
  const lobe = 'M50 52C34 44 27 32 32 22c5-9 15-8 18 0 3-8 13-9 18 0 5 10-2 22-18 30z';
  return '<path d="M50 52q1 26 14 40" fill="none" stroke="#e6ffe9" stroke-width="9" stroke-linecap="round"/>'
    + '<path d="M50 52q1 26 14 40" fill="none" stroke="#17a34a" stroke-width="5" stroke-linecap="round"/>'
    + `<g fill="#17a34a" stroke="#e6ffe9" stroke-width="2.600" stroke-linejoin="round">`
    + [0, -105, 105].map(r => `<path transform="rotate(${r} 50 52)" d="${lobe}"/>`).join('') + '</g>'
    + '<g stroke="#8ff0a8" stroke-width="2" stroke-linecap="round">'
    + [0, -105, 105].map(r => `<path transform="rotate(${r} 50 52)" d="M50 46V32"/>`).join('') + '</g>';
}

function egg(id, base, band, dot) {
  const shape = 'M50 6c18 0 33 30 33 52a33 36 0 0 1-66 0C17 36 32 6 50 6z';
  return `<clipPath id="${id}"><path d="${shape}"/></clipPath><path d="${shape}" fill="${base}"/>`
    + `<g clip-path="url(#${id})"><path d="M10 40l10-8 10 8 10-8 10 8 10-8 10 8 10-8 10 8v11l-10-8-10 8-10-8-10 8-10-8-10 8-10-8-10 8z" fill="${band}"/>`
    + `<path d="M10 74h80v9H10z" fill="${band}"/>`
    + [26, 38, 50, 62, 74].map(x => `<circle cx="${x}" cy="63" r="3.600" fill="${dot}"/>`).join('') + '</g>'
    + `<path d="${shape}" fill="none" stroke="#fff" stroke-width="3"/>`;
}

const ART = {
  firework: firework(), snowflake: snowflake(), tree: tree(), ornament: ornament(),
  star: `<polygon points="${starPts(46, 0.45)}" fill="#ffd60a" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>`,
  pumpkin: pumpkin(), bat: bat(), ghost: ghost(), turkey: turkey(), leaf: leaf(),
  heart: heart(), shamrock: shamrock(),
  egg: egg('e', '#ff8fc0', '#fff3b0', '#8a4fd6'), 'egg-blue': egg('b', '#6fd3f2', '#fff', '#ff7a59'),
};

(async () => {
  const { chromium } = require('playwright');
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
  for (const [name, body] of Object.entries(ART)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>\n`;
    fs.writeFileSync(path.join(OUT, `${name}.svg`), svg);
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${SIZE}px}</style>${svg}`);
    await page.screenshot({ path: path.join(OUT, `${name}.png`), omitBackground: true });
  }
  await browser.close();
  console.log(`${Object.keys(ART).length} pictures in icons/holidays/`);
})();
