// Unit tests for the pure half of /cards/cards.js.
//
//     node tests/cards.test.js
//
// What is pinned:
//   - 20 games for a team makes a card; 19 doesn't.
//   - The team he played most for is the main card, the other is Traded.
//   - 20 games only across several teams still makes one card.
//   - A pack has no repeats, and a Silver or Gold is its last card.

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const g = { console };
vm.createContext(g);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'cards', 'cards.js'), 'utf8'), g);
const C = g.NbnCards;

const row = (SLUG, TEAM, G, PTS = 100, SEASON = '21-22') => ({ SLUG, PLAYER: SLUG, TEAM, SEASON, G: String(G), PTS: String(PTS), MIN: '500' });
const ids = cards => Array.from(cards, c => `${c.slug}:${c.team}${c.traded ? ':T' : ''}`).sort();

assert.deepStrictEqual(ids(C.checklist([row('a', 'MIL', 20), row('b', 'MIL', 19), row('c', 'MIL', 82, 9, '22-23'), { ...row('d', 'NA', 'NA') }], '21-22')), ['a:MIL']);
assert.deepStrictEqual(ids(C.checklist([row('a', 'BKN', 25), row('a', 'MIL', 40)], '21-22')), ['a:BKN:T', 'a:MIL']);
assert.deepStrictEqual(ids(C.checklist([row('a', 'BKN', 9), row('a', 'MIL', 15)], '21-22')), ['a:MIL']);
assert.deepStrictEqual(ids(C.checklist([row('a', 'BKN', 9), row('a', 'MIL', 40)], '21-22')), ['a:MIL']);

const set = C.checklist(Array.from({ length: 50 }, (_, i) => row(`p${i}`, 'MIL', 50, i)), '21-22');
assert.strictEqual(set[0].slug, 'p49');
assert.strictEqual(set[49].no, 50);

const seen = { base: 0, silver: 0, gold: 0 };
const N = 20000;
for (let i = 0; i < N; i++) {
  const pack = C.rollPack(set);
  assert.strictEqual(new Set(pack.map(c => c.slug)).size, C.PACK_SIZE);
  assert(pack.slice(0, -1).every(c => c.tier === 'base'));
  const hit = pack[pack.length - 1];
  seen[hit.tier]++;
  if (hit.tier === 'base') assert.strictEqual(hit.serial, undefined);
  else assert(hit.serial >= 1 && hit.serial <= C.RUN[hit.tier]);
}
assert(Math.abs(seen.silver / N - 1 / 4) < 0.02, `silver ${seen.silver / N}`);
assert(Math.abs(seen.gold / N - 1 / 40) < 0.008, `gold ${seen.gold / N}`);
assert(set.every(c => !c.tier), 'rolling must not mark the checklist');

assert.deepStrictEqual(Array.from(C.finishedSeasons([
  { SEASON: '21-22', PLAYOFF_RESULT: 'Champion' }, { SEASON: '20-21', PLAYOFF_RESULT: 'Champion' }, { SEASON: '26-27', PLAYOFF_RESULT: '' },
])), ['20-21', '21-22']);
const two = C.checklist([row('a', 'BKN', 25), row('a', 'MIL', 40)], '21-22');
assert.strictEqual(C.coverCard(two, [{ SEASON: '21-22', AWARD: 'Most Valuable Player', SLUG: 'a' }], '21-22').team, 'MIL');
assert.strictEqual(C.coverCard(two, [], '21-22'), null);
console.log('cards: ok');
