// One team's draft picks, read off GET /api/picks: what it holds, what it has
// traded away, and which of its firsts the Stepien rule keeps it from trading.
//
// Pure: no DOM, no fetch. Loaded by /teams/rosters (the Draft picks tab) and
// by team.js (computeStepienLocked, for the lock on the team page's picks
// table), and pinned by tests/picks-view.test.js.
//
// How a pick is read (CLAUDE.md § "Draft pick — how to read one"): `orig` is
// only whose slot it numerically is. The parties are the teams in `leaves`
// (or `owner`, pipe-joined, when there are no leaves). Rows that share a
// `group_id` are ONE claim, not several: a team in a swap group ends up with
// exactly one of the group's picks, so the group is one entry here.
(function (global) {
  // The undrafted draft-year horizon to reason about for the Stepien rule —
  // once every team's pick for a year is drafted (player set), that year drops
  // out of the ledger entirely and would otherwise misread as a league-wide gap
  // rather than a resolved past year.
  function stepienYearRange(allPicks) {
    const years = (allPicks || []).filter(p => p.round === 1 && !p.player).map(p => p.year);
    if (!years.length) return null;
    return [Math.min(...years), Math.max(...years)];
  }

  // The years in which `teamAbbr` has some claim on a first. A pick can carry a
  // real but easy-to-miss claim: `ladder_fallback_of` on a DIFFERENT pick names
  // it as compensation if that pick's protection ladder never resolves.
  // `/api/picks/{team}` doesn't surface it, so it is read off `allPicks`.
  function firstRoundYears(teamPicks, allPicks, teamAbbr) {
    const have = new Set((teamPicks || []).filter(p => p.round === 1 && !p.player).map(p => p.year));
    (allPicks || []).forEach(p => {
      if (p.round === 1 && !p.player && p.ladder_fallback_of?.to === teamAbbr) have.add(p.year);
    });
    return have;
  }

  // The Stepien rule is a restriction on trading, not a retroactive state —
  // the league can't already be sitting in violation (the trade that would
  // cause it gets blocked at submit time, see nbn-api's _check_stepien_rule),
  // so a whole-team "are you currently in violation" check is close to
  // pointless: it can only ever fire from a data-modeling gap, not a real one.
  // What's actually useful is knowing WHICH picks a team currently can't trade
  // away — this returns the set of "{round}:{year}:{orig}" keys for picks that
  // are the team's only claim on that draft year, with an already-empty year on
  // one side, so trading it away in isolation would open a two-year gap right
  // now. Mirrors the backend's per-trade simulation, just evaluated proactively
  // per pick instead of only at trade-submit time.
  function computeStepienLocked(teamPicks, allPicks, teamAbbr) {
    const locked = new Set();
    const range = stepienYearRange(allPicks);
    if (!range) return locked;
    const [lo, hi] = range;
    const round1 = (teamPicks || []).filter(p => p.round === 1 && !p.player);
    const have = firstRoundYears(teamPicks, allPicks, teamAbbr);

    // Two pick rows sharing the same group_id (a swap group / binary chain)
    // are ONE shared claim, not two independent ones -- trading either row
    // mutates the same underlying priority list / chain node (see nbn-api's
    // registry.handle_retrade), so a team can't give up one and "keep the
    // other." Group rows by claim before counting how many distinct claims a
    // team holds in a year, and lock every row in a claim together.
    const claims = new Map();
    round1.forEach(p => {
      const key = p.group_id || `solo:${p.year}:${p.orig}`;
      if (!claims.has(key)) claims.set(key, { year: p.year, rows: [] });
      claims.get(key).rows.push(p);
    });
    const countByYear = new Map();
    claims.forEach(c => countByYear.set(c.year, (countByYear.get(c.year) || 0) + 1));
    claims.forEach(c => {
      if (countByYear.get(c.year) > 1) return;   // another distinct claim still covers this year
      const prevMissing = c.year - 1 >= lo && !have.has(c.year - 1);
      const nextMissing = c.year + 1 <= hi && !have.has(c.year + 1);
      if (prevMissing || nextMissing) c.rows.forEach(p => locked.add(`${p.round}:${p.year}:${p.orig}`));
    });
    return locked;
  }

  // ── One team's board ────────────────────────────────────────────────────

  // Every team with a real claim on a pick: `leaves` when it has any, else the
  // owner (pipe-joined candidates). An owner of "?" names nobody.
  function partiesOf(p) {
    if (p.leaves && p.leaves.length) return [...new Set(p.leaves.map(l => l.team))];
    return p.owner && p.owner !== '?' ? p.owner.split('|') : [];
  }
  function hasClaim(p, t) {
    if (p.owner === '?' && !(p.leaves || []).length) return p.orig === t;
    return partiesOf(p).includes(t);
  }

  // "protected band 4-5" → [4, 5]. Bands count overall picks, so a second
  // round band runs 31-60.
  function bandOf(desc) {
    const m = /band (\d+)-(\d+)/.exec(desc || '');
    return m ? [+m[1], +m[2]] : null;
  }
  // The API's description of one team's role, in words a reader expects:
  // within-round pick numbers, no "priority".
  function describe(desc, round) {
    const off = round === 2 ? 30 : 0;
    const b = bandOf(desc);
    const inBand = b ? `if it lands ${b[0] - off}–${b[1] - off}` : '';
    const m = /^swap priority \((better|worse) pick\)/.exec(desc || '');
    if (m) return `${m[1]} pick of the swap` + (b ? `, ${inBand}` : '');
    if (b) return inBand;
    return desc || '';
  }
  const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);

  // Projected draft slots from projected wins: worst first, before any lottery.
  // `teams` is GET /api/playoff-odds's list.
  function projectedSlots(teams) {
    const order = (teams || []).slice().sort((a, b) => (a.proj_w - b.proj_w) || (a.w - b.w));
    const out = {};
    order.forEach((t, i) => { out[t.team] = i + 1; });
    return out;
  }

  // What today's projected order says about a pick in the next draft.
  function projection(rows, desc, round, slots) {
    const off = round === 2 ? 30 : 0;
    const at = o => (slots[o] ? slots[o] + off : null);
    if (rows.some(r => at(r.orig) == null)) return '';
    const b = bandOf(desc);
    if (rows.length === 1) {
      const s = at(rows[0].orig);
      if (b) return `projected #${s - off}, ${b[0] <= s && s <= b[1] ? 'inside' : 'outside'} that range`;
      return `projected #${s - off}`;
    }
    const sorted = rows.map(r => [at(r.orig), r.orig]).sort((x, y) => x[0] - y[0]);
    const m = /^swap priority \((better|worse) pick\)$/.exec(desc || '');
    if (m && rows.length === 2) {
      const [s, o] = m[1] === 'better' ? sorted[0] : sorted[1];
      return `projected to be ${o}'s pick, #${s - off}`;
    }
    return 'projected order: ' + sorted.map(([s, o]) => `${o} #${s - off}`).join(', ');
  }

  // Strip a rule citation off the API's freeze reason: the reader wants why.
  const frozenText = r => String(r || '').replace(/\s*\(§[^)]*\)/g, '').trim();

  // build(allPicks, team, {slots}) → {years, next, held, away}
  //   years  the undrafted years, oldest first; next is years[0]
  //   held   one entry per claim the team has, a swap group being one claim
  //   away   the team's own picks it has no claim on any more
  // Each entry: {key, year, round, origs, kind, role, with, terms, proj, note,
  // frozen, stepien, to}. kind is own | acquired | swap | conditional | away.
  function build(allPicks, team, opts) {
    const slots = (opts && opts.slots) || {};
    const live = (allPicks || []).filter(p => !p.player);
    const years = [...new Set(live.map(p => p.year))].sort((a, b) => a - b);
    const next = years[0];
    const mine = live.filter(p => hasClaim(p, team));
    const locked = computeStepienLocked(mine, allPicks, team);
    const have = firstRoundYears(mine, allPicks, team);
    const range = stepienYearRange(allPicks);
    const byGroup = new Map();
    live.forEach(p => { if (p.group_id) (byGroup.get(p.group_id) || byGroup.set(p.group_id, []).get(p.group_id)).push(p); });

    const held = [], seen = new Set();
    mine.forEach(p => {
      if (p.group_id && seen.has(p.group_id)) return;
      if (p.group_id) seen.add(p.group_id);
      const rows = p.group_id ? byGroup.get(p.group_id) : [p];
      const parties = [...new Set(rows.flatMap(partiesOf))];
      const myLeaf = (p.leaves || []).find(l => l.team === team);
      const desc = myLeaf ? myLeaf.description : '';
      let kind;
      if (p.legacy) kind = 'conditional';
      else if (parties.length <= 1) kind = p.orig === team ? 'own' : 'acquired';
      else kind = bandOf(desc) ? 'conditional' : 'swap';
      const e = {
        key: `${p.year}-${p.round}-${rows.map(r => r.orig).join('-')}`,
        year: p.year, round: p.round, origs: rows.map(r => r.orig), kind,
        role: describe(desc, p.round), with: parties.filter(x => x !== team),
        terms: (p.leaves || []).map(l => ({ team: l.team, text: cap1(describe(l.description, p.round)) })),
        proj: p.year === next ? projection(rows, desc, p.round, slots) : '',
        note: '', frozen: rows.some(r => r.frozen) ? frozenText(rows.find(r => r.frozen).frozen_reason) || 'frozen' : '',
        stepien: '',
      };
      if (p.legacy) e.note = p.notes || 'Terms too tangled to model; see the league office.';
      const L = p.ladder;
      if (L && L.protect_top && (L.from === team || L.to === team)) {
        e.note = `Top-${L.protect_top} protected: ${L.from} keeps it at 1–${L.protect_top}, otherwise it goes to ${L.to}.`;
        const f = (L.fallback || [])[0];
        if (f) e.note += ` If ${L.from} keeps it, ${f.orig}'s ${f.year} ${f.round === 2 ? '2nd' : '1st'} goes to ${L.to} instead.`;
      }
      const F = p.ladder_fallback_of;
      if (F && F.to && F.to !== team && F.governing_pick) {
        const g = F.governing_pick;
        e.note = `At risk: goes to ${F.to} if ${F.from || team} keeps ${g.orig}'s ${g.year} ${g.round === 2 ? '2nd' : '1st'} (top-${F.protect_top} protected).`;
      }
      if (rows.some(r => locked.has(`${r.round}:${r.year}:${r.orig}`)) && range) {
        const gap = [e.year - 1, e.year + 1].find(y => y >= range[0] && y <= range[1] && !have.has(y));
        const [a, b] = [e.year, gap].sort((x, y) => x - y);
        e.stepien = `trading it would leave ${team} with no first-round pick in both ${a} and ${b}`;
      }
      held.push(e);
    });

    const away = live.filter(p => p.orig === team && !hasClaim(p, team)).map(p => ({
      key: `${p.year}-${p.round}-${p.orig}-away`, year: p.year, round: p.round, origs: [p.orig], kind: 'away',
      to: partiesOf(p), role: '', with: [], terms: (p.leaves || []).map(l => ({ team: l.team, text: cap1(describe(l.description, p.round)) })),
      proj: p.year === next ? projection([p], '', p.round, slots) : '', note: '', frozen: '', stepien: '',
    }));
    const order = (a, b) => a.year - b.year || a.round - b.round || a.origs[0].localeCompare(b.origs[0]);
    return { years, next, held: held.sort(order), away: away.sort(order) };
  }

  const api = { stepienYearRange, computeStepienLocked, partiesOf, hasClaim, describe, projectedSlots, build };
  global.PicksView = api;
  // team.js calls these two by name.
  global.stepienYearRange = stepienYearRange;
  global.computeStepienLocked = computeStepienLocked;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
