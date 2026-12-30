// Ratings fit for the trade hub: how much a player would help the signed-in
// team where it is weakest, one 2K attribute at a time.
//
// A team's profile is its rotation's minutes-weighted average of each
// attribute, ranked against the other 29 teams. An attribute the team ranks
// in the bottom half of is a need, worth more the lower it ranks (15th is
// nothing, 30th is the most). A player is scored by swapping him in for the
// weakest player at his position and adding up how far each need moves,
// in units of how spread out the league is on that attribute. Strengths
// don't count either way: fit is "fills a hole", not "is good".
//
// Minutes are this season's MPG (a team's set minutes are private, so every
// team is read the same public way). A player with no games yet gets a
// minute share by where his OVR ranks on the roster.
//
// Pure, so tests/trade-fit.test.js can pin it without a browser.
(function (global) {
  // Every rated skill but the ones that aren't on-court skills a team can be
  // short of: stamina, durability, intangibles (and potential, which the
  // ratings never list as a skill).
  const ATTRS = [
    'three_point_shot', 'mid_range_shot', 'close_shot', 'free_throw', 'shot_iq', 'offensive_consistency',
    'layup', 'driving_dunk', 'standing_dunk', 'post_hook', 'post_fade', 'post_control', 'draw_foul', 'hands',
    'speed', 'strength', 'agility', 'vertical', 'hustle',
    'ball_handle', 'speed_with_ball', 'pass_accuracy', 'pass_vision', 'pass_iq',
    'block', 'steal', 'pass_perception', 'interior_defense', 'perimeter_defense', 'defensive_consistency',
    'help_defense_iq', 'defensive_rebound', 'offensive_rebound',
  ];
  // Minutes by OVR rank on the roster, for a player with no games yet.
  const RANK_MPG = [34, 32, 30, 28, 26, 22, 18, 14, 10, 6];
  const ROTATION = 10;

  // players: [{slug, ovr, mpg}] → Map slug → minutes weight.
  function weights(players) {
    const byOvr = [...players].sort((a, b) => (b.ovr || 0) - (a.ovr || 0));
    const w = new Map();
    byOvr.forEach((p, i) => w.set(p.slug, p.mpg > 0 ? p.mpg : (RANK_MPG[i] || 0)));
    return w;
  }

  // Minutes-weighted average of each attribute over the players with ratings.
  function profile(players, attrs, w) {
    const out = {};
    const rated = players.filter(p => attrs[p.slug] && (w.get(p.slug) || 0) > 0);
    const total = rated.reduce((s, p) => s + w.get(p.slug), 0);
    ATTRS.forEach(a => {
      let sum = 0, wt = 0;
      rated.forEach(p => {
        const v = +attrs[p.slug][a];
        if (!isNaN(v)) { sum += v * w.get(p.slug); wt += w.get(p.slug); }
      });
      out[a] = wt ? sum / wt : null;
    });
    out._total = total;
    return out;
  }

  // 1 is best. `others` are the other teams' values on this attribute.
  const rankAmong = (v, others) => 1 + others.filter(x => x != null && x > v).length;

  function spread(values) {
    const xs = values.filter(v => v != null);
    if (xs.length < 2) return 0;
    const m = xs.reduce((s, v) => s + v, 0) / xs.length;
    return Math.sqrt(xs.reduce((s, v) => s + (v - m) ** 2, 0) / xs.length);
  }

  // rosters: {TEAM: [{slug, ovr, mpg, posList}]}, attrs: {slug: {attr: n}}.
  // Returns a scorer for `me`, or null when it can't be built.
  function build(rosters, attrs, me) {
    const teams = Object.keys(rosters);
    if (!rosters[me] || teams.length < 2) return null;
    const W = {}, P = {};
    teams.forEach(t => { W[t] = weights(rosters[t]); P[t] = profile(rosters[t], attrs, W[t]); });
    if (!P[me]._total) return null;
    const others = teams.filter(t => t !== me);
    const league = {};
    ATTRS.forEach(a => {
      const vals = others.map(t => P[t][a]);
      const mine = P[me][a];
      const rank = mine == null ? null : rankAmong(mine, vals);
      const n = teams.length;
      // Bottom half only: the middle rank is no need, last place the most.
      const need = rank == null ? 0 : Math.max(0, (rank - (n + 1) / 2) / ((n - 1) / 2));
      league[a] = { others: vals, sd: spread([...vals, mine]), rank, need };
    });

    // My rotation, most minutes first: who a newcomer would take minutes from.
    const rotation = rosters[me]
      .filter(p => attrs[p.slug] && (W[me].get(p.slug) || 0) > 0)
      .sort((a, b) => W[me].get(b.slug) - W[me].get(a.slug))
      .slice(0, ROTATION);

    // The weakest rotation player at one of his positions; with none, the
    // rotation player with the fewest minutes.
    function replaced(cand) {
      const pos = cand.posList || [];
      const same = rotation.filter(p => (p.posList || []).some(x => pos.includes(x)));
      if (same.length) return same.reduce((lo, p) => ((p.ovr || 0) < (lo.ovr || 0) ? p : lo));
      return rotation[rotation.length - 1] || null;
    }

    // cand: {slug, ovr, posList}. → {score, replaces, reasons} or null.
    function score(cand) {
      const ca = attrs[cand.slug];
      if (!ca) return null;
      const rep = replaced(cand);
      if (!rep) return null;
      const ra = attrs[rep.slug];
      const share = W[me].get(rep.slug) / P[me]._total;
      let total = 0;
      const reasons = [], costs = [];
      ATTRS.forEach(a => {
        const L = league[a];
        const c = +ca[a], r = +ra[a];
        if (!L.need || !L.sd || isNaN(c) || isNaN(r)) return;
        const after = P[me][a] + share * (c - r);
        const gain = L.need * (after - P[me][a]) / L.sd;
        total += gain;
        const row = { attr: a, his: c, theirs: r, diff: c - r, rank: L.rank, after: rankAmong(after, L.others), gain };
        if (gain > 0) reasons.push(row); else if (gain < 0) costs.push(row);
      });
      reasons.sort((x, y) => y.gain - x.gain);
      costs.sort((x, y) => x.gain - y.gain);
      return { score: Math.round(total * 100) / 100, replaces: rep.slug, reasons, costs };
    }

    // The attributes this team ranks worst at, worst first.
    const needs = ATTRS.filter(a => league[a].need > 0)
      .sort((x, y) => league[y].need - league[x].need)
      .map(a => ({ attr: a, rank: league[a].rank }));

    return { score, needs, teams: teams.length };
  }

  // Score cut-offs for High (top 10% of positive scores) and Good (next 20%),
  // and the best score, which a full bar stands for.
  function tiers(scores) {
    const pos = scores.filter(s => s > 0).sort((a, b) => b - a);
    if (!pos.length) return { high: Infinity, good: Infinity, max: 0 };
    const at = q => pos[Math.min(pos.length - 1, Math.floor(pos.length * q))];
    return { high: at(0.1), good: at(0.3), max: pos[0] };
  }
  function tierOf(s, t) {
    if (s == null) return '';
    if (s <= 0) return 'None';
    return s >= t.high ? 'High' : s >= t.good ? 'Good' : 'Low';
  }

  global.TradeFit = { ATTRS, weights, profile, build, tiers, tierOf };
})(typeof window !== 'undefined' ? window : globalThis);
