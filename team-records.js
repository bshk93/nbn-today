// Team records for /stats/team-records: the best and worst team games, the
// longest winning and losing streaks, the best and worst seasons, and the
// franchise value highs and lows.
//
// Games come from the public game index (GET /api/boxscores/games, one row per
// game with both final scores); seasons from standings-history.csv; values
// from the Front Office Ledger's franchise-finances.csv. Nothing is
// computed server-side, so the page and this file are the whole feature.
//
// Pure, so tests/team-records.test.js can pin it without a browser.
(function (global) {
  // A regular season is 82 games. A season with fewer is still being played,
  // and a 15-4 start would top "best record" for a month, so the season
  // boards leave it out unless that one season is picked.
  const FULL_SEASON = 82;

  // The index's `season` is blank from 22-23 on (those box score files have
  // no SEASON column), so it falls back to the July 1 rule. That rule only
  // misfiles the 20-21 playoffs, which ran into July 2021, and those rows
  // carry their season.
  function seasonOf(g) {
    if (g.season) return g.season;
    const [y, m] = g.date.split('-').map(Number);
    const start = m >= 7 ? y : y - 1;
    const yy = v => String(v % 100).padStart(2, '0');
    return `${yy(start)}-${yy(start + 1)}`;
  }

  // Each game seen from both sides: { team, opp, home, pts, opp_pts, margin,
  // won, date, season, po, ot, game }. `game` is the shared game object, so a
  // per-game category can keep one side and still be one row per game.
  function sides(rows) {
    const out = [];
    for (const g of rows) {
      const hs = +g.home_score, as = +g.away_score;
      if (!g.date || !g.home_team || !g.away_team || !hs || !as || hs === as) continue;
      const game = { date: g.date, season: seasonOf(g), po: g.gametype === 'PLAYOFF',
        home: g.home_team, away: g.away_team, hs, as, ot: +g.ot || 0 };
      out.push(side(game, true), side(game, false));
    }
    return out;
  }
  function side(game, home) {
    const pts = home ? game.hs : game.as, opp_pts = home ? game.as : game.hs;
    return { team: home ? game.home : game.away, opp: home ? game.away : game.home, home,
      pts, opp_pts, margin: pts - opp_pts, won: pts > opp_pts,
      date: game.date, season: game.season, po: game.po, ot: game.ot, game };
  }

  // `per: 'game'` categories rank games, not team performances, so each game
  // counts once: the winner's side stands for it. With a franchise picked,
  // that franchise's side does instead (see `filterSides`).
  // `team: true` categories only differ from another one once a franchise is
  // picked (league-wide, the most points allowed is just the most points), so
  // they show only then.
  const GAME_CATS = [
    { key: 'pts',      name: 'Most points',            value: r => r.pts, dir: -1 },
    { key: 'fewest',   name: 'Fewest points',          value: r => r.pts, dir: 1 },
    { key: 'win',      name: 'Biggest win',            value: r => r.margin, dir: -1, keep: r => r.won },
    { key: 'loss',     name: 'Worst loss',             value: r => r.margin, dir: 1, keep: r => !r.won, team: true },
    { key: 'allowed',  name: 'Most points allowed',    value: r => r.opp_pts, dir: -1, team: true },
    { key: 'held',     name: 'Fewest points allowed',  value: r => r.opp_pts, dir: 1, team: true },
    { key: 'losspts',  name: 'Most points in a loss',  value: r => r.pts, dir: -1, keep: r => !r.won },
    { key: 'winpts',   name: 'Fewest points in a win', value: r => r.pts, dir: 1, keep: r => r.won },
    { key: 'combined', name: 'Most combined points',   value: r => r.pts + r.opp_pts, dir: -1, per: 'game' },
    { key: 'lowcomb',  name: 'Fewest combined points', value: r => r.pts + r.opp_pts, dir: 1, per: 'game' },
    { key: 'close',    name: 'Closest finishes',       value: r => r.margin, dir: 1, keep: r => r.won, per: 'game',
      note: 'ties broken by the most points' },
    { key: 'ot',       name: 'Most overtimes',         value: r => r.ot, dir: -1, keep: r => r.ot > 0, per: 'game' },
  ];

  // The slice a page asks for: type 'all' | 'reg' | 'po', a season ('' for
  // every season) and a franchise ('' for every franchise).
  function inSlice(r, f) {
    if (f.type === 'reg' && r.po) return false;
    if (f.type === 'po' && !r.po) return false;
    if (f.season && r.season !== f.season) return false;
    return true;
  }

  function filterSides(all, f, cat) {
    return all.filter(r => {
      if (!inSlice(r, f)) return false;
      if (f.team) return r.team === f.team;
      return cat.per === 'game' ? r.won : true;
    });
  }

  // Best `limit` rows by `value`, in `dir` order. Ties share a rank and list
  // the earlier first; `tiebreak` (higher first) orders inside a tie without
  // splitting the rank.
  function rankBy(rows, value, dir, limit, tiebreak) {
    const sorted = rows.map(r => ({ r, v: value(r) }))
      .sort((a, b) => (a.v - b.v) * dir
        || (tiebreak ? tiebreak(b.r) - tiebreak(a.r) : 0)
        || (a.r.date || '').localeCompare(b.r.date || ''));
    const out = [];
    for (let i = 0; i < sorted.length && out.length < limit; i++) {
      const rank = i && sorted[i].v === sorted[i - 1].v ? out[i - 1].rank : i + 1;
      out.push({ ...sorted[i].r, value: sorted[i].v, rank });
    }
    return out;
  }

  function gameCats(team) {
    return GAME_CATS.filter(c => !c.team || team);
  }

  function gameBoard(all, f, key, limit) {
    const cat = GAME_CATS.find(c => c.key === key);
    if (!cat) return [];
    const rows = filterSides(all, f, cat).filter(r => !cat.keep || cat.keep(r));
    const tiebreak = cat.key === 'close' ? r => r.pts + r.opp_pts : null;
    return rankBy(rows, cat.value, cat.dir, limit, tiebreak);
  }

  // Streaks run through one team's consecutive games of one season and one
  // game type: a regular season streak stops at the last game of the season,
  // and the playoffs start their own. A streak is still going when it runs
  // through the team's latest game of the newest season, regular season only.
  function streaks(all) {
    const groups = new Map();
    let newest = '';
    for (const r of all) {
      const k = `${r.team}|${r.season}|${r.po ? 1 : 0}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
      if (r.season > newest) newest = r.season;
    }
    const out = [];
    for (const rows of groups.values()) {
      rows.sort((a, b) => a.date.localeCompare(b.date));
      let i = 0;
      while (i < rows.length) {
        let j = i;
        while (j + 1 < rows.length && rows[j + 1].won === rows[i].won) j++;
        const first = rows[i], last = rows[j];
        out.push({ team: first.team, season: first.season, po: first.po, won: first.won,
          len: j - i + 1, from: first.date, to: last.date, date: first.date,
          active: j === rows.length - 1 && !first.po && first.season === newest });
        i = j + 1;
      }
    }
    return out;
  }

  const STREAK_CATS = [
    { key: 'wstreak', name: 'Longest winning streak', won: true },
    { key: 'lstreak', name: 'Longest losing streak',  won: false },
  ];

  function streakBoard(runs, f, key, limit) {
    const cat = STREAK_CATS.find(c => c.key === key);
    if (!cat) return [];
    const rows = runs.filter(s => s.won === cat.won && inSlice(s, f) && (!f.team || s.team === f.team));
    return rankBy(rows, s => s.len, -1, limit);
  }

  // Season rows from standings-history.csv, as numbers.
  function seasons(csvRows) {
    return csvRows.filter(r => r.TEAM && r.SEASON).map(r => ({
      team: r.TEAM, season: r.SEASON, w: +r.W, l: +r.L, pct: +r.PCT,
      ppg: +r.PPG, oppg: +r.OPPG, diff: +r.DIFF, result: r.PLAYOFF_RESULT || '',
      seed: r.SEED || '', date: r.SEASON,
    }));
  }

  const SEASON_CATS = [
    { key: 'best',     name: 'Best record',             value: s => s.pct,  dir: -1 },
    { key: 'worst',    name: 'Worst record',            value: s => s.pct,  dir: 1 },
    { key: 'bestdiff', name: 'Best point differential', value: s => s.diff, dir: -1 },
    { key: 'worstdiff', name: 'Worst point differential', value: s => s.diff, dir: 1 },
    { key: 'ppg',      name: 'Most points per game',    value: s => s.ppg,  dir: -1 },
    { key: 'oppg',     name: 'Fewest allowed per game', value: s => s.oppg, dir: 1 },
  ];

  // Seasons are regular season only, so the playoffs slice has none.
  function seasonBoard(rows, f, key, limit) {
    const cat = SEASON_CATS.find(c => c.key === key);
    if (!cat || f.type === 'po') return [];
    const keep = rows.filter(s => (f.season ? s.season === f.season : s.w + s.l >= FULL_SEASON)
      && (!f.team || s.team === f.team));
    return rankBy(keep, cat.value, cat.dir, limit);
  }

  // Franchise value, from the Front Office Ledger (franchise-finances.csv):
  // one valuation per franchise per season, from 20-21 on. The season in
  // progress is the value as of today, with revenue projected to a full
  // season, so it counts here (flagged `live`) rather than waiting for April.
  function finances(csvRows) {
    const num = v => (v === '' || v === 'NA' || v == null ? null : +v);
    return csvRows.filter(r => r.TEAM && r.SEASON && num(r.VALUE) != null).map(r => ({
      team: r.TEAM, season: r.SEASON, date: r.SEASON,
      value: num(r.VALUE), change: num(r.VALUE_CHANGE), revenue: num(r.REVENUE),
      att: num(r.AVG_ATTENDANCE), w: +r.W, l: +r.L, result: r.PLAYOFF_RESULT || '',
      live: r.IN_PROGRESS === 'TRUE',
    }));
  }

  // Values build on each other, so one franchise would fill a whole
  // highest-value board with its last five seasons. `once` categories keep
  // each franchise's best row league-wide, and every season of one franchise.
  // `swing` categories follow one franchise across seasons (a peak, then a
  // later low), so they show only with every season in view.
  const VALUE_CATS = [
    { key: 'peak',    name: 'Highest value',          value: v => v.value,   dir: -1, once: true,
      note: 'each franchise at its peak' },
    { key: 'low',     name: 'Lowest value',           value: v => v.value,   dir: 1,  once: true,
      note: 'each franchise at its low' },
    { key: 'gain',    name: 'Biggest one-season gain', value: v => v.change, dir: -1, keep: v => v.change > 0 },
    { key: 'drop',    name: 'Biggest one-season drop', value: v => v.change, dir: 1,  keep: v => v.change < 0 },
    { key: 'fall',    name: 'Biggest fall from a peak', swing: 'fall', dir: -1,
      note: 'peak to any later low' },
    { key: 'climb',   name: 'Biggest climb from a low', swing: 'climb', dir: -1,
      note: 'low to any later peak' },
    { key: 'revenue', name: 'Most revenue in a season', value: v => v.revenue, dir: -1 },
    { key: 'att',     name: 'Best attendance',         value: v => v.att,     dir: -1,
      note: 'average per home game' },
  ];

  function valueCats(season) {
    return VALUE_CATS.filter(c => !c.swing || !season);
  }

  // Each franchise's largest fall (a peak, then a lower value in a later
  // season) or climb (a low, then a higher one later): one row per franchise,
  // { team, from, to, start, end, swing }. A franchise that only ever rose
  // has no fall, and one that only ever fell has no climb.
  function swings(rows, kind) {
    const byTeam = new Map();
    for (const v of rows) {
      if (!byTeam.has(v.team)) byTeam.set(v.team, []);
      byTeam.get(v.team).push(v);
    }
    const out = [];
    for (const list of byTeam.values()) {
      list.sort((a, b) => a.season.localeCompare(b.season));
      let mark = null, best = null;
      for (const v of list) {
        if (mark) {
          const d = kind === 'fall' ? mark.value - v.value : v.value - mark.value;
          if (d > 0 && (!best || d > best.swing)) {
            best = { team: v.team, from: mark.season, to: v.season, start: mark.value, end: v.value,
              swing: d, live: v.live, season: v.season, date: mark.season };
          }
        }
        if (!mark || (kind === 'fall' ? v.value > mark.value : v.value < mark.value)) mark = v;
      }
      if (best) out.push(best);
    }
    return out;
  }

  // The ledger is per season, so the playoffs slice has none.
  function valueBoard(rows, f, key, limit) {
    const cat = VALUE_CATS.find(c => c.key === key);
    if (!cat || f.type === 'po') return [];
    const mine = rows.filter(v => !f.team || v.team === f.team);
    if (cat.swing) {
      if (f.season) return [];
      return rankBy(swings(mine, cat.swing), s => s.swing, cat.dir, limit);
    }
    let keep = mine.filter(v => (!f.season || v.season === f.season)
      && cat.value(v) != null && (!cat.keep || cat.keep(v)));
    if (cat.once && !f.team && !f.season) {
      const top = new Map();
      for (const v of keep) {
        const was = top.get(v.team);
        if (!was || (cat.value(v) - cat.value(was)) * cat.dir < 0) top.set(v.team, v);
      }
      keep = [...top.values()];
    }
    return rankBy(keep, cat.value, cat.dir, limit);
  }

  global.TeamRecords = {
    seasonOf, sides, streaks, seasons, rankBy,
    GAME_CATS, STREAK_CATS, SEASON_CATS, FULL_SEASON,
    gameCats, gameBoard, streakBoard, seasonBoard,
    finances, swings, VALUE_CATS, valueCats, valueBoard,
  };
})(typeof window !== 'undefined' ? window : globalThis);
