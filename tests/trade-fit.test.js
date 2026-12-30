// Unit tests for /trade-fit.js — the trade hub's ratings fit.
//
// Pure: no browser, no network. Runs from the pre-commit hook.
//
//     node tests/trade-fit.test.js
//
// What is pinned:
//   - A team's needs are the attributes it ranks in the bottom half on.
//   - A player who is better than the man he replaces at a need scores
//     above zero; one who only adds to a strength scores zero.
//   - He replaces the weakest rotation player at one of his positions.
//   - Minutes come from MPG, or from OVR rank for a player with no games.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const g = { console };
vm.createContext(g);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'trade-fit.js'), 'utf8'), g);
const { ATTRS, weights, build, tiers, tierOf } = g.TradeFit;

let failed = 0;
function eq(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { failed++; console.error(`FAIL ${name}\n  got:  ${JSON.stringify(got)}\n  want: ${JSON.stringify(want)}`); }
}
function ok(name, cond) { if (!cond) { failed++; console.error(`FAIL ${name}`); } }

// Every attribute 70, with overrides.
const rate = (over = {}) => Object.fromEntries(ATTRS.map(a => [a, over[a] ?? 70]));

// Minutes: MPG when he has played, otherwise his OVR rank's share.
{
  const w = weights([{ slug: 'a', ovr: 80, mpg: 12 }, { slug: 'b', ovr: 90, mpg: 0 }, { slug: 'c', ovr: 70, mpg: 0 }]);
  eq('mpg wins', w.get('a'), 12);
  eq('no games, best OVR', w.get('b'), 34);
  eq('no games, third OVR', w.get('c'), 30);
}

// Four teams of two. Mine (ME) shoots worst from three; everyone is equal
// elsewhere except ME, which is best at blocks.
const attrs = {};
const rosters = {};
['ME', 'T1', 'T2', 'T3'].forEach((t, i) => {
  rosters[t] = [
    { slug: `${t}-g`, ovr: 80, mpg: 30, posList: ['PG', 'SG'] },
    { slug: `${t}-b`, ovr: 75, mpg: 30, posList: ['PF', 'C'] },
  ];
  attrs[`${t}-g`] = rate({ three_point_shot: 60 + i * 10 });
  attrs[`${t}-b`] = rate({ three_point_shot: 60 + i * 10, block: t === 'ME' ? 95 : 70 + i });
});
const fit = build(rosters, attrs, 'ME');

eq('worst three-point team needs it most', fit.needs[0], { attr: 'three_point_shot', rank: 4 });
ok('best shot-blocking team does not need blocks', !fit.needs.some(n => n.attr === 'block'));

// A shooting guard who shoots: replaces ME's guard and fills the need.
attrs.shooter = rate({ three_point_shot: 95 });
const s = fit.score({ slug: 'shooter', ovr: 70, posList: ['SG'] });
ok('shooter scores above zero', s.score > 0);
eq('shooter replaces the guard', s.replaces, 'ME-g');
eq('shooter reason', [s.reasons[0].attr, s.reasons[0].diff, s.reasons[0].rank], ['three_point_shot', 35, 4]);
ok('shooter moves the rank up', s.reasons[0].after < 4);
eq('shooter ratings shown', [s.reasons[0].his, s.reasons[0].theirs], [95, 60]);

// A shot blocker only adds to a strength: no fit.
attrs.blocker = rate({ block: 99, three_point_shot: 60 });
eq('blocker scores zero', fit.score({ slug: 'blocker', ovr: 90, posList: ['C'] }).score, 0);

// Worse than the man he replaces at a need: below zero.
attrs.brick = rate({ three_point_shot: 40 });
const brick = fit.score({ slug: 'brick', ovr: 70, posList: ['PG'] });
ok('brick scores below zero', brick.score < 0);
eq('brick costs three-point shooting', brick.costs.map(c => c.attr), ['three_point_shot']);

// No ratings, no score.
eq('unrated', fit.score({ slug: 'nobody', ovr: 70, posList: ['PG'] }), null);

// Tiers: top 10% of positive scores High, next 20% Good.
{
  const t = tiers([10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, -1]);
  eq('high', tierOf(10, t), 'High');
  eq('good', tierOf(8, t), 'Good');
  eq('low', tierOf(3, t), 'Low');
  eq('none', tierOf(0, t), 'None');
  eq('blank', tierOf(null, t), '');
  eq('max', t.max, 10);
}

if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log('trade-fit: all passed');
