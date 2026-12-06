// Unit tests for build/tweet_facts.js — the award, leader and career facts
// @NBNLadder and @NBNMilestones may tweet.
//
// Pure: no browser, no network. Runs from the pre-commit hook.
//
//     node tests/tweet-facts.test.js
//
// What is pinned:
//   - Game Score is pipeline.game_score's formula, rounded to 2.
//   - Rewinding a day takes its games, wins, losses and starts back out, and
//     drops a season row whose only game was that day.
//   - A career fact fires when the day crosses a round number, or passes
//     someone inside the all-time top 10; not for a player who sat.

const path = require('path');
const { rewind, gameScore, careerFacts, leaderFacts } = require(path.join(__dirname, '..', 'build', 'tweet_facts.js'));

let failed = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { console.log(`ok   ${name}`); return; }
  failed++;
  console.log(`FAIL ${name}\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`);
}

const line = (slug, o = {}) => ({ slug, min: 30, pts: 20, reb: 5, oreb: 1, dreb: 4, ast: 4, stl: 1, blk: 1,
  tov: 2, pf: 2, fgm: 8, fga: 16, tpm: 2, tpa: 5, ftm: 2, fta: 2, ...o });

// 20 + 3.2 - 11.2 - 0 + 0.7 + 1.2 + 1 + 2.8 + 0.7 - 0.8 - 2
eq('game score', gameScore(line('a')), 15.6);

const row = (SLUG, TEAM, o = {}) => ({ PLAYER: SLUG.toUpperCase(), SLUG, SEASON: '26-27', TEAM,
  G: '10', MIN: '300', PTS: '200', REB: '50', AST: '40', STL: '10', BLK: '10', '3PM': '20', GMSC: '150', ...o });
const rows = [row('a', 'ATL'), row('b', 'BOS'), row('c', 'BOS', { G: '1', PTS: '20' }),
  { ...row('a', 'ATL'), SEASON: '25-26', PTS: '900' }];
const standings = [{ SEASON: '26-27', TEAM: 'ATL', W: '6', L: '4', PCT: '0.6' },
  { SEASON: '26-27', TEAM: 'BOS', W: '5', L: '5', PCT: '0.5' }];
const game = { home_team: 'BOS', away_team: 'ATL', home_score: 100, away_score: 110,
  home_players: [line('b'), line('c')], away_players: [line('a', { pts: 30 })] };
const starts = { players: { a: { gs: 10 }, b: { gs: 9 } }, team_games_known: { ATL: 10, BOS: 10 } };
const startGames = [{ date: '2026-12-01', game_type: 'REG',
  teams: { ATL: { starters: ['a'] }, BOS: { starters: ['b'] } } }];

const out = rewind({ rows, standings, starts }, [game], startGames, '26-27', '2026-12-01');
const a = out.rows.find(r => r.SLUG === 'a' && r.SEASON === '26-27');
eq('a loses the game', [a.G, a.PTS, a.MIN, a['3PM']], [9, 170, 270, 18]);
eq('last season untouched', out.rows.find(r => r.SEASON === '25-26').PTS, '900');
eq('a one-game row is dropped', out.rows.some(r => r.SLUG === 'c'), false);
eq('the winner loses a W, the loser an L',
  out.standings.map(r => [r.TEAM, r.W, r.L]), [['ATL', 5, '4'], ['BOS', '5', 4]]);
eq('starts rewound', [out.starts.players.a.gs, out.starts.team_games_known.BOS], [9, 9]);
eq('the input is not mutated', [rows[0].G, standings[0].W, starts.players.a.gs], ['10', '6', 10]);

// Careers: x sits just under 5,000 points and one behind y, 2nd all-time.
const career = (SLUG, PTS) => ({ ...row(SLUG, 'ATL', { PTS: String(PTS), G: '300' }) });
const beforeRows = [career('y', 6000), career('x', 4990), career('z', 4000)];
const afterRows = [career('y', 6000), career('x', 6010), career('z', 4030)];
const texts = careerFacts(afterRows, beforeRows, new Set(['x', 'z'])).map(f => f.text);
eq('round number and a pass for the all-time lead', texts,
  ['X passes 5,000 career points (6,010)', 'X passes Y for the all-time lead in career points (6,010)']);
eq('nothing for a player who sat', careerFacts(afterRows, beforeRows, new Set(['z'])), []);

// Leaders: b passes a in points per game.
const lb = [row('a', 'ATL', { PTS: '250' }), row('b', 'BOS', { PTS: '240' })];
const la = [row('a', 'ATL', { PTS: '250' }), row('b', 'BOS', { PTS: '260' })];
const lf = leaderFacts({ rows: la, pct: {} }, { rows: lb, pct: {} }, '26-27').map(f => f.text);
eq('a new league leader', lf.filter(t => t.includes('points')), ['B takes the league lead in points per game (26.0), passing A']);

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nall passed');
