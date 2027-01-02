// Unit tests for the pure half of /cards/cards.js. Which cards exist and every
// pull are the server's: nbn-api/tests/test_cards.py.
//
//     node tests/cards.test.js
//
// What is pinned:
//   - A deck keeps the server's order and numbering, and reads each card's own
//     team's stats.
//   - A card whose stats row is gone keeps its place instead of vanishing.
//   - RC goes on a card from his draft season. A title goes on the champion's
//     card, any other award on his main card only.
//   - A pack's cards carry their tier and number without marking the deck.
//   - A moment takes its player's name from his card, and a pack's moment
//     comes from the season's moments, with its number.
//   - Every card, pack and empty slot draws with no undefined or NaN in it.

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const g = { console, nbnPlayerName: s => s.trim(), NBN: { esc: s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), TEAMS: { MIL: 'Milwaukee Bucks' } } };
vm.createContext(g);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'cards', 'cards.js'), 'utf8'), g);
const C = g.NbnCards;

const row = (SLUG, TEAM, G, SEASON = '21-22') => ({ SLUG, PLAYER: `${SLUG}, Al`, TEAM, SEASON, G: String(G), PTS: '100' });
const rows = [row('a', 'BKN', 25), row('a', 'MIL', 40), row('a', 'MIL', 70, '22-23'), row('gone', 'MIL', 9, '20-21')];
const deck = C.deck([['BKN', 'a', true], ['MIL', 'a', false], ['MIL', 'gone', false], ['MIL', 'nobody', false]], rows, '21-22');

assert.deepStrictEqual([...deck.keys()], ['BKN:a', 'MIL:a', 'MIL:gone', 'MIL:nobody']);
assert.strictEqual(deck.get('BKN:a').stats.G, '25');
assert.strictEqual(deck.get('MIL:a').stats.G, '40');
assert.strictEqual(deck.get('BKN:a').traded, true);
assert.strictEqual(deck.get('MIL:gone').player, 'gone, Al');
assert.strictEqual(deck.get('MIL:nobody').player, 'nobody');
assert.strictEqual(`${deck.get('MIL:gone').no}/${deck.get('MIL:gone').of}`, '3/4');

const lines = C.deck([['BKN', 'a', true], ['MIL', 'a', false], ['BKN', 'b', false]],
  [{ ...row('a', 'MIL', 40), NBN_DFT_YR: '2021' }, { ...row('b', 'BKN', 40), NBN_DFT_YR: '2020' }], '21-22',
  [['a', '21-22', 'All-Star'], ['a', '21-22', 'Most Valuable Player'], ['a', '22-23', 'All-Defense'], ['a', '21-22 Playoffs', 'Champion'], ['b', '22-23 Playoffs', 'Champion']]
    .map(([SLUG, SEASON, AWARD]) => ({ SLUG, SEASON, AWARD })),
  [{ SEASON: '21-22', ROUND: '4', WINNER: 'BKN' }]);
assert.deepStrictEqual([...lines.values()].map(c => `${c.rookie} ${c.honors}`), ['true Champion', 'true MVP,All-Star', 'false ']);
assert(C.html({ ...lines.get('MIL:a'), tier: 'base' }).includes('tc-rc'));
assert(C.html({ ...lines.get('BKN:a'), tier: 'base' }).includes('tc-champ'), 'the title shows on the front of the card of the team that won it');
assert(!C.html({ ...lines.get('MIL:a'), tier: 'base' }).includes('tc-champ'));
const all = C.html({ ...lines.get('MIL:a'), honors: ['Champion', 'MVP', 'DPOY', 'All-NBN 1st', 'All-Star'], tier: 'base' });
assert(['tc-champ', 'tc-star', 'tc-seals"><span><b>MVP</b></span><span><b>DPOY</b></span></span>'].every(x => all.includes(x)), 'a title, two awards and All-Star all fit on one front');

// Main and Traded are separate: his last team may have no card, so a Traded card can carry the awards.
const left = C.deck([['BKN', 'a', true, true], ['MIL', 'a', true, false]], rows, '21-22', [{ SLUG: 'a', SEASON: '21-22', AWARD: 'Most Valuable Player' }]);
assert.deepStrictEqual([...left.values()].map(c => `${c.traded} ${c.honors}`), ['true MVP', 'true ']);
assert(/tc-traded.*tc-seals/s.test(C.html({ ...left.get('BKN:a'), tier: 'base' })), 'the seals sit below the stamp');
assert.strictEqual(C.coverCard(left, [{ SEASON: '21-22', AWARD: 'Most Valuable Player', SLUG: 'a' }], '21-22').team, 'BKN');

const pack = C.pulled(deck, [{ card: 'MIL:a', tier: 'base', new: true }, { card: 'BKN:a', tier: 'gold', serial: 7 }]);
assert.strictEqual(pack[0].isNew, true);
assert.strictEqual(C.label(pack[1]), 'Al a, BKN 21-22, Gold 7 of 10, Traded');
assert(!deck.get('BKN:a').tier, 'a pack must not mark the deck');

// Moments hang on the deck as .moments.
deck.moments = C.moments([{ id: 'm1', slug: 'a', team: 'MIL', opp: 'BKN', date: '2022-05-01', score: [120, 110], title: '50 in Game 7', line: { PTS: 50, REB: 9, AST: 4 } },
  { id: 'm2', slug: 'ghost', team: 'MIL' }], deck, '21-22');
assert.strictEqual(deck.moments.get('m1').player, deck.get('MIL:a').player);
assert.strictEqual(deck.moments.get('m2').player, 'ghost');
const withMoment = C.pulled(deck, [{ card: 'MIL:a', tier: 'base' }, { card: 'm1', tier: 'moment', serial: 3, new: true }]);
assert.strictEqual(C.label(withMoment[1]), 'Moment: Al a, 50 in Game 7, MIL vs BKN, 2022-05-01 3 of 10, new');
assert(C.html(withMoment[1]).includes('tc--moment') && C.html(withMoment[1]).includes('3/10'));
assert(!deck.moments.get('m1').tier, 'a pack must not mark the moments');
assert(C.html({ ...withMoment[1], align: 'right' }).includes('tc-mo--right') && !C.html(withMoment[1]).includes('tc-mo--right'));
// A D'oh-ment: a moment for a terrible game, here a whole series, with a
// shooting line as its headline.
const doh = { ...withMoment[1], doh: true, big: 'FG', rest: ['PTS', '3P'], when: 'May 21-25, 2022', line: { PTS: 12, FGM: 4, FGA: 37, '3PM': 3, '3PA': 17 } };
assert(C.label(doh).startsWith("D'oh-ment: ") && C.label(doh).includes('May 21-25, 2022'));
assert(['tc--doh', '<b>4-37</b>', '<b>3-17</b> 3P', 'May 21-25, 2022'].every(x => C.html(doh).includes(x)) && !C.html(withMoment[1]).includes('tc--doh'));
pack.push(doh, withMoment[1], { ...deck.moments.get('m2'), tier: 'moment' });

const cover = C.coverCard(deck, [{ SEASON: '21-22', AWARD: 'Most Valuable Player', SLUG: 'a' }], '21-22');
assert.strictEqual(cover.team, 'MIL');
assert.strictEqual(C.coverCard(deck, [], '21-22'), null);

// The binder shows the best copy: Gold, then Silver, then Base.
const hit = (tier, serial, card = 'MIL:a') => ({ card, tier, serial });
const at = (hits, n) => { const b = C.best(deck.get('MIL:a'), hits, n); return b && [b.tier, b.serial].join(' ').trim(); };
assert.strictEqual(at([hit('silver', 40), hit('gold', 9), hit('silver', 2)], 3), 'gold 9');
assert.strictEqual(at([hit('silver', 40), hit('silver', 2)], 0), 'silver 2');
assert.strictEqual(at([hit('gold', 1, 'BKN:a')], 1), 'base');
assert.strictEqual(at([], 0), null);

const drawn = [...pack, { ...deck.get('MIL:nobody'), tier: 'base' }].flatMap(c => [C.html(c), C.html(c, { reverse: 'cover' })])
  .concat([...deck.values()].map(C.emptyHtml), [...deck.moments.values()].map(C.momentMissingHtml), [...deck.values()].map(c => C.slotHtml(c, null, '?a=1&b=2')), C.slotHtml(pack[1], pack[1], '?'), C.packHtml('21-22', cover), C.packHtml('21-22', null), C.packHtml('21-22', cover, 'gold'));
for (const h of drawn) assert(!/undefined|NaN|null/.test(h), h);
console.log('cards: ok');
