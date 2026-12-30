// Unit tests for /pick-history.js — a pick's history dialog.
//
// Pure: no browser, no network. Runs from the pre-commit hook.
//
//     node tests/pick-history.test.js
//
// What is pinned:
//   - Steps come back in date order, whatever order the API sent.
//   - Certainty: unclear wins over kind; inferred and snapshot read as
//     inferred; founding and unrecorded moves are their own kinds.
//   - Only a step that isn't stated carries its "why" note.
//   - The part that moved reads in words: a band, a best-of share, a
//     draft-night slot, a swap right.
//   - The trade's title comes off its post ("Trade 02:" reads "Trade 2").

const PH = require('../pick-history.js');

let failed = 0;
function check(label, got, want) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { console.log(`ok   ${label}`); return; }
  failed++;
  console.log(`FAIL ${label}\n     got:  ${g}\n     want: ${w}`);
}

const mv = (extra) => ({ trade_id: 't1', date: '2022-07-31', from: 'PHX', to: 'MIL', kind: 'pick',
  pick: { year: 2024, round: 1, orig: 'PHX' }, confidence: 'stated', note: 'n', trade_text: 'Trade 45:\nMIL receives: x', ...extra });

const s = PH.steps([mv({ date: '2024-06-22', kind: 'slot', pick: { year: 2024, round: 1, slot: 22, orig: 'PHX' } }),
  mv({ date: '2020-11-20', confidence: 'inferred', note: 'why' })]);
check('date order', s.map(x => x.date), ['2020-11-20', '2024-06-22']);
check('inferred carries why', [s[0].certainty, s[0].why], ['inferred', 'why']);
check('stated has no why', [s[1].certainty, s[1].why], ['stated', '']);
check('slot reads as draft night', s[1].what, '#22 on draft night');
check('trade title', s[0].trade.title, 'Trade 45');

check('unclear wins', PH.certainty(mv({ confidence: 'unclear', kind: 'share' })), 'unclear');
check('snapshot reads inferred', PH.certainty(mv({ confidence: 'snapshot' })), 'inferred');
check('founding', PH.certainty(mv({ kind: 'founding', trade_id: null })), 'founding');
check('unrecorded', PH.certainty(mv({ kind: 'unrecorded', trade_id: null })), 'unrecorded');
check('no trade, no trade link', PH.steps([mv({ kind: 'founding', trade_id: null })])[0].trade, null);

check('band', PH.describe(mv({ pick: { year: 2021, round: 2, orig: 'IND', band: [31, 44] } })), 'picks 31–44');
check('whole pick says nothing', PH.describe(mv({})), '');
check('better of a pair', PH.describe(mv({ kind: 'share', pick: { year: 2022, round: 1, origs: ['DEN', 'IND'], rank: 1 } })), 'the better of DEN/IND');
check('3rd of three', PH.describe(mv({ kind: 'share', pick: { year: 2023, round: 2, origs: ['HOU', 'MIA', 'DAL'], rank: 3 } })), 'the 3rd best of HOU/MIA/DAL');
check('swap right', PH.describe(mv({ kind: 'swap', pick: { year: 2024, round: 1, orig: 'PHX', swap_orig: 'CLE' } })), 'right to swap PHX with CLE');
check('swap on a best-of group', PH.describe(mv({ kind: 'swap', pick: { year: 2030, round: 1, origs: ['NOP', 'MIL'], group: 'best', swap_orig: 'POR' } })), 'right to swap the best of NOP/MIL with POR');

check('leading zero dropped', PH.tradeTitle('Trade 02:\n\nOKC receives'), 'Trade 2');
check('no number, no title', PH.tradeTitle('CLE receives: #14'), '');

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nall ok');
