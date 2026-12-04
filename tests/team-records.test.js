// Unit tests for /team-records.js — the records on /stats/team-records.
//
// Pure: no browser, no network. Runs from the pre-commit hook.
//
//     node tests/team-records.test.js
//
// What is pinned:
//   - A blank index season falls back to the July 1 rule; a set one wins.
//   - Every game is seen from both sides; per-game boards count it once.
//   - Ties share a rank, earlier game first.
//   - Streaks stop at the end of a season and at the playoffs, and only the
//     newest regular season's last run is still going.
//   - Season boards leave out a season in progress unless it is picked.
//   - Value boards count the season in progress; a fall or climb is one row
//     per franchise, from a peak or low to a later season.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const g = { console };
vm.createContext(g);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'team-records.js'), 'utf8'), g);
const TR = g.TeamRecords;

let failed = 0;
function eq(name, got, want) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) { console.log(`ok   ${name}`); return; }
  failed++;
  console.log(`FAIL ${name}: got ${a}, want ${b}`);
}

const game = (date, home, away, hs, as, extra = {}) =>
  ({ date, home_team: home, away_team: away, home_score: hs, away_score: as, gametype: 'REG', season: '', ot: 0, ...extra });

// ── Seasons ──────────────────────────────────────────────────────────────
eq('blank season, autumn date', TR.seasonOf({ date: '2026-10-20', season: '' }), '26-27');
eq('blank season, spring date', TR.seasonOf({ date: '2027-04-10', season: '' }), '26-27');
eq('a set season wins over the July rule', TR.seasonOf({ date: '2021-07-15', season: '20-21' }), '20-21');

// ── Sides ────────────────────────────────────────────────────────────────
const games = [
  game('2026-10-20', 'BOS', 'MIL', 140, 90),
  game('2026-10-21', 'MIL', 'BOS', 120, 119, { ot: 2 }),
  game('2026-10-22', 'NYK', 'BOS', 140, 100),
  game('2026-10-23', 'NYK', 'MIL', 0, 0),          // never entered: dropped
];
const all = TR.sides(games);
eq('two sides per game, empty games dropped', all.length, 6);
eq('home side', [all[0].team, all[0].pts, all[0].margin, all[0].won], ['BOS', 140, 50, true]);
eq('away side', [all[1].team, all[1].pts, all[1].margin, all[1].won], ['MIL', 90, -50, false]);

const F = { type: 'all', season: '', team: '' };
eq('most points: a tie shares a rank, earlier first',
  TR.gameBoard(all, F, 'pts', 5).map(r => [r.rank, r.team, r.date]),
  [[1, 'BOS', '2026-10-20'], [1, 'NYK', '2026-10-22'], [3, 'MIL', '2026-10-21'], [4, 'BOS', '2026-10-21'], [5, 'BOS', '2026-10-22']]);
eq('combined points: one row per game',
  TR.gameBoard(all, F, 'combined', 10).map(r => [r.value, r.team]),
  [[240, 'NYK'], [239, 'MIL'], [230, 'BOS']]);
eq('closest finish', TR.gameBoard(all, F, 'close', 1).map(r => [r.team, r.value]), [['MIL', 1]]);
eq('overtime games only', TR.gameBoard(all, F, 'ot', 10).map(r => r.value), [2]);
eq('franchise-only categories hidden league-wide', TR.gameCats('').some(c => c.key === 'loss'), false);
eq('worst loss for one franchise',
  TR.gameBoard(all, { ...F, team: 'BOS' }, 'loss', 5).map(r => r.value), [-40, -1]);
eq('combined points for one franchise counts its games, win or lose',
  TR.gameBoard(all, { ...F, team: 'BOS' }, 'combined', 5).length, 3);

// ── Streaks ──────────────────────────────────────────────────────────────
const s = [
  game('2025-04-10', 'BOS', 'MIL', 100, 90, { season: '' }),   // 24-25: BOS W
  game('2025-04-12', 'BOS', 'MIL', 100, 90),                   // 24-25: BOS W
  game('2025-04-20', 'BOS', 'MIL', 100, 90, { gametype: 'PLAYOFF' }),
  game('2025-10-20', 'BOS', 'MIL', 100, 90),                   // 25-26: BOS W
  game('2025-10-22', 'BOS', 'MIL', 80, 90),                    // 25-26: BOS L
  game('2026-10-20', 'BOS', 'MIL', 100, 90),                   // 26-27: BOS W
  game('2026-10-22', 'BOS', 'MIL', 100, 90),                   // 26-27: BOS W
];
const runs = TR.streaks(TR.sides(s));
const bos = runs.filter(r => r.team === 'BOS' && r.won).map(r => [r.season, r.po, r.len, r.active]);
eq('streaks stop at a season end and at the playoffs', bos,
  [['24-25', false, 2, false], ['24-25', true, 1, false], ['25-26', false, 1, false], ['26-27', false, 2, true]]);
eq('longest winning streak ranks ties together',
  TR.streakBoard(runs, F, 'wstreak', 2).map(r => [r.team, r.len, r.rank]), [['BOS', 2, 1], ['BOS', 2, 1]]);
eq('losing streaks for one franchise',
  TR.streakBoard(runs, { ...F, team: 'MIL' }, 'lstreak', 1).map(r => [r.len, r.season]), [[2, '24-25']]);

// ── Seasons ──────────────────────────────────────────────────────────────
const rows = TR.seasons([
  { SEASON: '25-26', TEAM: 'BOS', W: '60', L: '22', PCT: '0.732', PPG: '115', OPPG: '105', DIFF: '10' },
  { SEASON: '25-26', TEAM: 'MIL', W: '20', L: '62', PCT: '0.244', PPG: '100', OPPG: '112', DIFF: '-12' },
  { SEASON: '26-27', TEAM: 'NYK', W: '15', L: '2',  PCT: '0.882', PPG: '120', OPPG: '100', DIFF: '20' },
]);
eq('a season in progress is left out', TR.seasonBoard(rows, F, 'best', 5).map(r => r.team), ['BOS', 'MIL']);
eq('unless it is the season picked', TR.seasonBoard(rows, { ...F, season: '26-27' }, 'best', 5).map(r => r.team), ['NYK']);
eq('worst differential', TR.seasonBoard(rows, F, 'worstdiff', 1).map(r => r.team), ['MIL']);
eq('no season boards in the playoffs', TR.seasonBoard(rows, { ...F, type: 'po' }, 'best', 5), []);

// ── Franchise value ──────────────────────────────────────────────────────
const val = (TEAM, SEASON, VALUE, VALUE_CHANGE, extra = {}) =>
  ({ TEAM, SEASON, VALUE: String(VALUE), VALUE_CHANGE: String(VALUE_CHANGE), REVENUE: '100',
    AVG_ATTENDANCE: '18000', W: '41', L: '41', IN_PROGRESS: 'FALSE', ...extra });
const fin = TR.finances([
  val('BOS', '24-25', 5, 2), val('BOS', '25-26', 3, -2), val('BOS', '26-27', 4, 1, { IN_PROGRESS: 'TRUE' }),
  val('MIL', '24-25', 2, -1), val('MIL', '25-26', 6, 4), val('MIL', '26-27', 7, 1, { IN_PROGRESS: 'TRUE' }),
  val('NYK', '24-25', 9, 0, { AVG_ATTENDANCE: 'NA' }),
]);
eq('highest value: each franchise once, the season in progress counts',
  TR.valueBoard(fin, F, 'peak', 5).map(v => [v.team, v.season, v.live]),
  [['NYK', '24-25', false], ['MIL', '26-27', true], ['BOS', '24-25', false]]);
eq('lowest value', TR.valueBoard(fin, F, 'low', 1).map(v => [v.team, v.season]), [['MIL', '24-25']]);
eq('one franchise: every season of it',
  TR.valueBoard(fin, { ...F, team: 'BOS' }, 'peak', 5).map(v => v.season), ['24-25', '26-27', '25-26']);
eq('a drop board holds only drops', TR.valueBoard(fin, F, 'drop', 5).map(v => v.value), [-2, -1]);
eq('a blank attendance is left out', TR.valueBoard(fin, F, 'att', 10).length, 6);
eq('fall from a peak: one row per franchise, peak to a later low',
  TR.valueBoard(fin, F, 'fall', 5).map(v => [v.team, v.from, v.to, v.swing]), [['BOS', '24-25', '25-26', 2]]);
eq('climb from a low', TR.valueBoard(fin, F, 'climb', 5).map(v => [v.team, v.from, v.to, v.swing]),
  [['MIL', '24-25', '26-27', 5], ['BOS', '25-26', '26-27', 1]]);
eq('swing boards need every season in view', TR.valueCats('25-26').some(c => c.key === 'fall'), false);
eq('one season, one franchise',
  TR.valueBoard(fin, { ...F, season: '25-26', team: 'MIL' }, 'gain', 5).map(v => v.value), [4]);
eq('no value boards in the playoffs', TR.valueBoard(fin, { ...F, type: 'po' }, 'peak', 5), []);

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nall passed');
