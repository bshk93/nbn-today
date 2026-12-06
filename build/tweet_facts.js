#!/usr/bin/env node
// What one game day changed in the award races, the league leaders and the
// career books — the only facts @NBNLadder and @NBNMilestones may tweet.
//
//     node build/tweet_facts.js <date> [--api http://localhost:8001] [--site https://nbn.today]
//
// "After" is the built player_seasons.csv, which already holds the day's
// games. "Before" is the same file with the day's regular-season box scores
// taken back out (and their wins, losses and starts), so no history is
// needed. The rankings come from the site's own code, award-race.js and
// milestones.js, so a fact here is what /awards/race and the Milestone Watch
// show.
//
// Prints {date, facts: [{id, kind, slugs, text}]}. build/check_tweets.py runs
// this and holds those two accounts to it. Exits 2 when the build has not
// caught up with <date> yet: wait for it, never tweet off a stale file.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'award-race.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'milestones.js'), 'utf8')
  + '\n;globalThis.Milestones = Milestones;', ctx);
const { AwardRace, Milestones } = ctx;

const SHOWN = 5;          // a ladder move counts when it ends inside the top 5
const LEADER_TOP = 3;     // a league-leader move counts when it ends inside the top 3
const LEADERS = [
  { key: 'PTS', label: 'points' }, { key: 'REB', label: 'rebounds' },
  { key: 'AST', label: 'assists' }, { key: 'STL', label: 'steals' },
  { key: 'BLK', label: 'blocks' }, { key: '3PM', label: 'threes' },
];
const AWARD_NAME = { MVP: 'MVP', DPOY: 'DPOY', ROTY: 'Rookie of the Year', '6MOY': 'Sixth Man', MIP: 'Most Improved' };

const fmt = n => Math.round(n).toLocaleString('en-US');
const ordinal = n => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const short = name => { const [last, first] = String(name).split(', '); return first ? `${first} ${last}` : name; };

function args() {
  const a = process.argv.slice(2);
  const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
  const date = a.find(x => /^\d{4}-\d\d-\d\d$/.test(x));
  if (!date) { console.error('usage: tweet_facts.js <date> [--api URL] [--site URL]'); process.exit(1); }
  const api = opt('--api', 'http://localhost:8001').replace(/\/$/, '');
  // The CSVs are served by nginx, not the API port.
  const site = opt('--site', /localhost|127\.0\.0\.1/.test(api) ? 'https://nbn.today' : api).replace(/\/$/, '');
  return { date, api, site };
}

async function get(url, as = 'json') {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return as === 'json' ? r.json() : r.text();
}

// pipeline.game_score, from a /api/boxscores player line.
const gameScore = p => Math.round(100 * (p.pts + 0.4 * p.fgm - 0.7 * p.fga - 0.4 * (p.fta - p.ftm)
  + 0.7 * p.oreb + 0.3 * p.dreb + p.stl + 0.7 * p.ast + 0.7 * p.blk - 0.4 * p.pf - p.tov)) / 100;
const BOX = { MIN: 'min', PTS: 'pts', REB: 'reb', AST: 'ast', STL: 'stl', BLK: 'blk', '3PM': 'tpm' };

// Win % by "season|TEAM", rounded to 3 places as standings-history.csv's PCT
// is, from W and L so a rewound day and an untouched one are computed alike.
function pctOf(standings) {
  const pct = {};
  standings.forEach(r => {
    const g = +r.W + +r.L;
    pct[`${r.SEASON}|${r.TEAM}`] = g ? Math.round(1000 * +r.W / g) / 1000 : +r.PCT;
  });
  return pct;
}

// A state {rows, standings, starts} as it stood before one day's games.
// `starts` is GET /api/game-starters/counts (or null); `startGames` is the
// season's GET /api/game-starters games.
function rewind(state, games, startGames, season, date) {
  const rows = state.rows.map(r => ({ ...r }));
  const byKey = new Map(rows.filter(r => r.SEASON === season).map(r => [`${r.SLUG}|${r.TEAM}`, r]));
  const standings = state.standings.map(r => ({ ...r }));
  const team = new Map(standings.filter(r => r.SEASON === season).map(r => [r.TEAM, r]));
  for (const g of games) {
    for (const [abbr, side] of [[g.home_team, 'home_players'], [g.away_team, 'away_players']]) {
      for (const p of g[side] || []) {
        const r = byKey.get(`${p.slug}|${abbr}`);
        if (!r) throw new Error(`${p.slug} (${abbr}) played ${date} but has no ${season} row`);
        r.G = +r.G - 1;
        for (const [col, k] of Object.entries(BOX)) r[col] = (+r[col] || 0) - (+p[k] || 0);
        r.GMSC = (+r.GMSC || 0) - gameScore(p);
      }
    }
    const homeWon = g.home_score > g.away_score;
    const [w, l] = homeWon ? [g.home_team, g.away_team] : [g.away_team, g.home_team];
    if (team.has(w)) team.get(w).W = +team.get(w).W - 1;
    if (team.has(l)) team.get(l).L = +team.get(l).L - 1;
  }

  let starts = null;
  if (state.starts) {
    starts = JSON.parse(JSON.stringify(state.starts));
    starts.players = starts.players || {};
    starts.team_games_known = starts.team_games_known || {};
    for (const e of startGames.filter(e => e.date === date && e.game_type === 'REG')) {
      for (const [abbr, t] of Object.entries(e.teams || {})) {
        if (!(t.starters || []).length) continue;
        starts.team_games_known[abbr] = (starts.team_games_known[abbr] || 0) - 1;
        t.starters.forEach(sl => { if (starts.players[sl]) starts.players[sl].gs--; });
      }
    }
  }
  return { rows: rows.filter(r => r.SEASON !== season || +r.G > 0), standings, starts };
}

function rankMap(list) {
  const m = new Map();
  list.forEach((p, i) => m.set(p.slug, i + 1));
  return m;
}

function awardFacts(after, before, season, tonight) {
  const facts = [];
  for (const { key } of AwardRace.AWARDS) {
    const now = AwardRace.ladder(key, after.rows, season, after.pct, { starts: after.starts });
    const was = AwardRace.ladder(key, before.rows, season, before.pct, { starts: before.starts });
    const wasRank = rankMap(was), nowRank = rankMap(now);
    const race = `${AWARD_NAME[key]} race`;
    now.slice(0, SHOWN).forEach((p, i) => {
      const to = i + 1, from = wasRank.get(p.slug);
      if (from === to) return;
      let text;
      if (to === 1 && was[0]) text = `${short(p.name)} takes #1 in the ${race} from ${short(was[0].name)}`;
      else if (from == null) text = `${short(p.name)} enters the ${race} at #${to}`;
      else if (from > to) text = `${short(p.name)} climbs from #${from} to #${to} in the ${race}`;
      else if (!tonight.has(p.slug)) return;   // pushed down by someone else's night: that one's fact covers it
      else text = `${short(p.name)} slips from #${from} to #${to} in the ${race}`;
      facts.push({ id: `award-${key}-${p.slug}`, kind: 'award', slugs: [p.slug], text });
    });
    was.slice(0, SHOWN).forEach((p, i) => {
      const to = nowRank.get(p.slug);
      if (to != null && to <= SHOWN) return;
      facts.push({ id: `award-${key}-${p.slug}`, kind: 'award', slugs: [p.slug],
        text: `${short(p.name)} falls out of the ${race} top ${SHOWN}, from #${i + 1}${to ? ` to #${to}` : ''}` });
    });
  }
  return facts;
}

// Per-game league leaders, over the award race's qualifiers (half the
// leader's games), so a 3-game hot streak doesn't lead the league.
function leaderBoard(rows, season, pct, key) {
  const list = AwardRace.players(rows, season, pct);
  const most = Math.max(0, ...list.map(p => p.G));
  const total = p => rows.filter(r => r.SEASON === season && r.SLUG === p.slug).reduce((n, r) => n + (+r[key] || 0), 0);
  return list.filter(p => p.G > 0 && p.G >= most / 2)
    .map(p => ({ ...p, per: total(p) / p.G }))
    .sort((a, b) => b.per - a.per);
}

function leaderFacts(after, before, season) {
  const facts = [];
  for (const { key, label } of LEADERS) {
    const now = leaderBoard(after.rows, season, after.pct, key);
    const was = leaderBoard(before.rows, season, before.pct, key);
    const wasRank = rankMap(was);
    now.slice(0, LEADER_TOP).forEach((p, i) => {
      const to = i + 1, from = wasRank.get(p.slug);
      if (from === to || (from != null && from < to)) return;
      const per = p.per.toFixed(1);
      const text = to === 1 && was[0] && was[0].slug !== p.slug
        ? `${short(p.name)} takes the league lead in ${label} per game (${per}), passing ${short(was[0].name)}`
        : `${short(p.name)} moves up to ${ordinal(to)} in the league in ${label} per game (${per})`;
      facts.push({ id: `leader-${key}-${p.slug}`, kind: 'leader', slugs: [p.slug], text });
    });
  }
  return facts;
}

function careerFacts(afterRows, beforeRows, tonight) {
  const facts = [];
  const now = Milestones.careers(afterRows), was = Milestones.careers(beforeRows);
  for (const st of Milestones.STATS) {
    const board = cs => Object.values(cs).filter(c => c[st.key] > 0).sort((a, b) => b[st.key] - a[st.key]);
    const nowBoard = board(now), wasBoard = board(was);
    const wasRank = rankMap(wasBoard);
    nowBoard.forEach((c, i) => {
      if (!tonight.has(c.slug)) return;
      const total = c[st.key], prev = (was[c.slug] || {})[st.key] || 0;
      const mark = Math.floor(total / st.step) * st.step;
      if (mark >= st.min && prev < mark) {
        facts.push({ id: `career-${st.key}-${mark}-${c.slug}`, kind: 'career', slugs: [c.slug],
          text: `${short(c.name)} passes ${fmt(mark)} career ${st.label} (${fmt(total)})` });
      }
      const to = i + 1, from = wasRank.get(c.slug);
      if (to <= Milestones.TOP_N && from != null && from > to) {
        const passed = wasBoard.slice(to - 1, from - 1).map(p => short(p.name));
        facts.push({ id: `career-${st.key}-rank-${c.slug}`, kind: 'career', slugs: [c.slug],
          text: `${short(c.name)} passes ${passed.join(', ')} for ${to === 1 ? 'the all-time lead' : `${ordinal(to)} all-time`}`
            + ` in career ${st.label} (${fmt(total)})` });
      }
    });
  }
  return facts;
}

async function main() {
  const { date, api, site } = args();
  const [csv, stCsv, year, startGames] = await Promise.all([
    get(`${site}/players/player_seasons.csv`, 'text'),
    get(`${site}/standings/standings-history.csv`, 'text'),
    get(`${api}/api/league-year`),
    get(`${api}/api/game-starters`).then(d => d.games || []).catch(() => []),
  ]);
  const season = year.current_season;
  const rows = Milestones.parseCSV(csv);
  const box = d => get(`${api}/api/boxscores?date=${d}`).then(gs => gs.filter(g => g.gametype === 'REG'));
  const games = await box(date);

  const last = rows.filter(r => r.SEASON === season).map(r => r.LAST_DATE).sort().pop() || '';
  if (games.length && last < date) {
    console.error(`player_seasons.csv runs through ${last || 'nothing'}, not ${date}: the build hasn't caught up. `
      + 'Check GET /api/build/status, then run this again.');
    process.exit(2);
  }
  const counts = await get(`${api}/api/game-starters/counts?season=${season}`).catch(() => null);

  // The file runs through `last`; take every later day back out first, so
  // "after" is the league as it stood at the end of `date`.
  let after = { rows, standings: Milestones.parseCSV(stCsv), starts: counts };
  const index = await get(`${api}/api/boxscores/games?season=${season}`);
  const later = [...new Set(index.filter(g => g.gametype === 'REG' && g.date > date && g.date <= last)
    .map(g => g.date))].sort().reverse();
  for (const d of later) after = rewind(after, await box(d), startGames, season, d);
  const before = rewind(after, games, startGames, season, date);
  after.pct = pctOf(after.standings);
  before.pct = pctOf(before.standings);

  const tonight = new Set(games.flatMap(g => [...(g.home_players || []), ...(g.away_players || [])].map(p => p.slug)));
  const facts = games.length ? [
    ...awardFacts(after, before, season, tonight),
    ...leaderFacts(after, before, season),
    ...careerFacts(after.rows, before.rows, tonight),
  ] : [];
  process.stdout.write(JSON.stringify({ date, season, facts }, null, 1) + '\n');
}

module.exports = { rewind, gameScore, awardFacts, leaderFacts, careerFacts, Milestones };
if (require.main === module) main().catch(e => { console.error(String(e.message || e)); process.exit(1); });
