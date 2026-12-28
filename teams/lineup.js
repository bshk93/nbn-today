// =============================================================================
// teams/lineup.js — shared depth-chart / starting-five logic
// =============================================================================
// Extracted from teams/team.js so pages other than a team page can compute a
// projected lineup. team.js injects an entire page into document.body on load,
// so anything that only wants the lineup math cannot import it from there.
//
// Loaded as a classic script; both names below are plain globals. team.js pulls
// it in dynamically (see `lineupReady` there) rather than via a <script> tag,
// because team pages are 11-line shells that load only team.js.
//
// Input rows are the *augmented* roster objects team.js builds — the only two
// fields read here are:
//   _posList  string[]  the player's eligible positions (bio `pos`)
//   OVR       number-ish current overall rating
//   _primary  string    optional: his main position, for breaking ties
//                       (defaults to _posList[0])
// Any caller producing objects with those two fields can use this.
//
//   DEPTH_SLOTS           the five lineup slots, PG→C
//   computeStartingFive   best legal one-player-per-slot assignment
//   rotationFive          the team's saved starting five, open slots filled, or null
// =============================================================================

const DEPTH_SLOTS = ['PG', 'SG', 'SF', 'PF', 'C'];

// Depth-chart ordering for the 'depth' roster mode: a starting five (one player
// per slot, PG→C) followed by everyone else in OVR order. A player only
// qualifies for a slot if that position is one of their eligible positions
// (bio `pos`), and each player fills at most one slot.
//
// Picking each slot greedily in PG→C order would strand slots — the best SF on
// a team listed "SF · C" can leave C empty even when they were the only player
// eligible there. So every legal assignment is scored and the best one wins,
// ranked by: most slots filled first, then highest total OVR across the five
// slots. With no conflicts that reduces to exactly "the highest rated player
// at each position, in order"; with conflicts it prefers a full five, then the
// strongest lineup as a whole — a dual-eligible big (e.g. C/PF) slots wherever
// he raises the team's total most, rather than always claiming the earlier of
// his two positions regardless of what that leaves for the later one.
//
// A tie in both goes to the lineup with players nearest their primary
// position, so a C and a PF who could swap stay at C and PF instead of the
// better one taking the earlier slot. The primary is `_primary` when given,
// else the first of `_posList`. Only a tie in that too falls back to
// preferring the earlier slot.
//
// Candidates per slot are capped at the top 5 by OVR — five slots can never
// need a sixth-deep option at any one position — so the search is at most 6^5.
function computeStartingFive(players) {
  const ovrOf = p => parseFloat(p.OVR) || 0;
  const candidates = DEPTH_SLOTS.map(slot =>
    players
      .filter(p => (p._posList || []).includes(slot))
      .sort((a, b) => ovrOf(b) - ovrOf(a))
      .slice(0, DEPTH_SLOTS.length)
  );

  // Steps from a player's primary to the slot; 0 when he has no known primary.
  const offPos = (p, i) => {
    const home = DEPTH_SLOTS.indexOf(p._primary || (p._posList || [])[0]);
    return home < 0 ? 0 : Math.abs(home - i);
  };

  // [filled, totalOvr, -stepsOffPosition, ovr@PG, ovr@SG, …]; an empty slot
  // scores -1 so any filled slot beats it, and the per-slot values only
  // matter as a final tiebreaker once everything before them is equal.
  const scoreOf = assign => [
    assign.filter(Boolean).length,
    assign.reduce((sum, p) => sum + (p ? ovrOf(p) : 0), 0),
    -assign.reduce((sum, p, i) => sum + (p ? offPos(p, i) : 0), 0),
    ...assign.map(p => (p ? ovrOf(p) : -1)),
  ];
  const better = (a, b) => {
    if (!b) return true;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
    return false;
  };

  const used = new Set();
  const cur = new Array(DEPTH_SLOTS.length).fill(null);
  let best = null, bestScore = null;

  (function search(i) {
    if (i === DEPTH_SLOTS.length) {
      const score = scoreOf(cur);
      if (better(score, bestScore)) { bestScore = score; best = [...cur]; }
      return;
    }
    for (const p of candidates[i]) {
      if (used.has(p)) continue;
      used.add(p); cur[i] = p;
      search(i + 1);
      used.delete(p); cur[i] = null;
    }
    cur[i] = null;          // leaving the slot empty is always a legal branch
    search(i + 1);
  })(0);

  return best || new Array(DEPTH_SLOTS.length).fill(null);
}

// The team's own starting five, from the rotation it saved in Roster Settings
// (GET /api/rotations → `{slot: slug}` for one team), or null when that names
// no starter among `players`. Callers fall back to computeStartingFive on null.
// Players match on `slug` (or `SLUG`). Unlike computeStartingFive, positions
// are not checked: where a player starts is the team's call.
//
// A slot whose saved starter has left the roster goes to the best of `fillers`
// at that position until the team saves a new rotation, and stays null only
// when none is eligible. `fillers` is the pool the caller gives
// computeStartingFive. nbn-api's discord._rotation_five is a port of this.
function rotationFive(players, rotation, fillers = []) {
  if (!rotation) return null;
  const bySlug = new Map(players.map(p => [p.slug || p.SLUG, p]));
  const used = new Set();
  const five = DEPTH_SLOTS.map(slot => {
    const p = bySlug.get(rotation[slot]);
    if (!p || used.has(p)) return null;
    used.add(p);
    return p;
  });
  if (!five.some(Boolean)) return null;
  const open = DEPTH_SLOTS.filter((_, i) => !five[i]);
  if (!open.length) return five;
  const fill = computeStartingFive(fillers.filter(p => !used.has(p)).map(p => ({
    OVR: p.OVR, _player: p,
    _posList: (p._posList || []).filter(pos => open.includes(pos)),
    _primary: p._primary || (p._posList || [])[0],
  })));
  return five.map((p, i) => p || (fill[i] ? fill[i]._player : null));
}
