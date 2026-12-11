// Unit tests for /picks-view.js — the Draft picks tab on /teams/rosters, and
// computeStepienLocked, which the team page's picks table uses too.
//
// Pure: no browser, no network. Runs from the pre-commit hook.
//
//     node tests/picks-view.test.js
//
// What is pinned:
//   - Rows sharing a group_id are one claim: one entry, all origs on it.
//   - A team in `leaves` with a protection band is conditional; one with a
//     swap role is a swap; a lone party holds it outright (own / acquired).
//   - A team's own pick it has no claim on is "away", with who holds it.
//   - Stepien: a team's only first in a year, next to an empty year, is
//     locked; two claims in that year, or a ladder fallback crediting the
//     neighbour, unlock it. A swap group locks as one claim.
//   - The next draft's projected slot, and the second round counts 1–30.

const PV = require('../picks-view.js');

let failed = 0;
function check(label, got, want) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { console.log(`ok   ${label}`); return; }
  failed++;
  console.log(`FAIL ${label}\n     got:  ${g}\n     want: ${w}`);
}

const pick = (year, round, orig, owner, extra) => ({ year, round, orig, owner, player: null, leaves: [], group_id: null,
  ladder: null, legacy: null, ladder_fallback_of: null, frozen: false, frozen_reason: '', notes: '', ...extra });
const leaf = (team, description) => ({ team, description, txn_ids: [] });

// Every year 2027-2029 needs a first somewhere so the horizon is 2027-2029.
const base = [
  pick(2027, 1, 'AAA', 'AAA'),
  pick(2028, 1, 'AAA', 'BBB'),                       // traded away
  pick(2029, 1, 'AAA', 'AAA'),
  pick(2027, 2, 'AAA', 'AAA'),
  pick(2027, 1, 'BBB', 'AAA'),                       // acquired
  pick(2028, 1, 'BBB', 'BBB'),
  pick(2029, 1, 'BBB', 'BBB'),
];

{
  const b = PV.build(base, 'AAA', { slots: { AAA: 3, BBB: 20 } });
  check('years from the undrafted ledger', b.years, [2027, 2028, 2029]);
  check('next draft', b.next, 2027);
  check('held kinds', b.held.map(e => `${e.year}-${e.round}-${e.origs.join('/')}:${e.kind}`),
    ['2027-1-AAA:own', '2027-1-BBB:acquired', '2027-2-AAA:own', '2029-1-AAA:own']);
  check('away names the holder', b.away.map(e => `${e.year}-${e.round}:${e.to.join('|')}`), ['2028-1:BBB']);
  check('next-draft projection', b.held[0].proj, 'projected #3');
  check('second round counts 1-30', b.held[2].proj, 'projected #3');
  // 2028 is empty; 2027 has two firsts so neither is locked; 2029's only first is.
  check('Stepien: only first next to an empty year', b.held.filter(e => e.stepien).map(e => e.key), ['2029-1-AAA']);
  check('Stepien reason', b.held[3].stepien, 'trading it would leave AAA with no first-round pick in both 2028 and 2029');
  check('computeStepienLocked keys', [...PV.computeStepienLocked(base.filter(p => PV.hasClaim(p, 'AAA')), base, 'AAA')], ['1:2029:AAA']);
}

{
  // A ladder fallback naming AAA credits 2028, so 2029 is no longer locked.
  const withFallback = base.concat([pick(2028, 1, 'BBB', 'BBB', { ladder_fallback_of: { to: 'AAA' } })]);
  withFallback.splice(5, 1);
  const b = PV.build(withFallback, 'AAA', {});
  check('ladder fallback credits its year', b.held.filter(e => e.stepien).length, 0);
}

{
  // A swap group: two rows, one claim. AAA gets the worse pick, BBB the better.
  const g = 'swap:g1';
  const ps = [
    pick(2027, 1, 'AAA', 'AAA|BBB', { group_id: g, leaves: [leaf('BBB', 'swap priority (better pick)'), leaf('AAA', 'swap priority (worse pick)')] }),
    pick(2027, 1, 'BBB', 'AAA|BBB', { group_id: g, leaves: [leaf('BBB', 'swap priority (better pick)'), leaf('AAA', 'swap priority (worse pick)')] }),
    pick(2028, 1, 'AAA', 'CCC'),
    pick(2029, 1, 'AAA', 'AAA'),
    pick(2028, 1, 'CCC', 'CCC'),
  ];
  const b = PV.build(ps, 'AAA', { slots: { AAA: 4, BBB: 12 } });
  const sw = b.held.find(e => e.year === 2027);
  check('group is one entry', b.held.filter(e => e.year === 2027).length, 1);
  check('group carries both origs', sw.origs, ['AAA', 'BBB']);
  check('swap kind and role', [sw.kind, sw.role, sw.with], ['swap', 'worse pick of the swap', ['BBB']]);
  check('swap projection picks the worse slot', sw.proj, "projected to be BBB's pick, #12");
  check('swap group locks as one claim', sw.stepien !== '', true);
  check('a swap is not "away"', b.away.map(e => e.year), [2028]);
}

{
  // A protection band: AAA keeps its own pick at 1-4, CCC gets it otherwise.
  const ps = [
    pick(2027, 1, 'AAA', 'AAA|CCC', { leaves: [leaf('AAA', 'protected band 1-4'), leaf('CCC', 'protected band 5-60')] }),
    pick(2027, 2, 'AAA', 'AAA|CCC', { leaves: [leaf('AAA', 'protected band 31-35'), leaf('CCC', 'protected band 36-60')] }),
    pick(2028, 1, 'AAA', 'AAA'),
  ];
  const b = PV.build(ps, 'AAA', { slots: { AAA: 7 } });
  check('band is conditional', b.held[0].kind, 'conditional');
  check('band role', b.held[0].role, 'if it lands 1–4');
  check('second-round band reads 1-5', b.held[1].role, 'if it lands 1–5');
  check('band projection', b.held[0].proj, 'projected #7, outside that range');
  check('terms list every party', b.held[0].terms.map(t => `${t.team}: ${t.text}`), ['AAA: If it lands 1–4', 'CCC: If it lands 5–60']);
  check('the other party sees it held, not away', PV.build(ps, 'CCC', {}).held.length, 2);
}

{
  // The freeze reason loses its rule citation.
  const ps = [pick(2027, 1, 'AAA', 'AAA', { frozen: true, frozen_reason: 'Second Apron team in 2024-25 (§7.3 trading freeze)' })];
  check('frozen reason without the citation', PV.build(ps, 'AAA', {}).held[0].frozen, 'Second Apron team in 2024-25');
}

check('projectedSlots: worst projection first', PV.projectedSlots([
  { team: 'AAA', proj_w: 50, w: 10 }, { team: 'BBB', proj_w: 20, w: 3 }, { team: 'CCC', proj_w: 20, w: 2 }]),
  { CCC: 1, BBB: 2, AAA: 3 });

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nall passed');
