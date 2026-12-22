// Unit tests for CapChart.changes in /cap-chart.js: which days on the team
// page's salary chart are marked, and which ledger entries each one names.
//
//     node tests/cap-chart.test.js

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const g = { console };
g.window = g;
vm.createContext(g);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'cap-chart.js'), 'utf8'), g);

let failed = 0;
function check(label, got, want) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) { console.log(`ok   ${label}`); return; }
  failed++;
  console.log(`FAIL ${label}\n     got:  ${a}\n     want: ${b}`);
}
const row = (date, ex, holds = 0) => ({ date, salary_ex_holds: ex, holds, salary: ex + holds });
const run = (rows, txns) => g.CapChart.changes(rows, txns).map(c => [c.date, c.ex, c.holds, c.moves.map(t => t.id)]);

check('a flat stretch marks nothing', run([row('2026-10-01', 100e6), row('2026-10-02', 100e6)], [{ id: 'a', date: '2026-10-02' }]), []);
check('rounding noise is not a change', run([row('2026-10-01', 100e6), row('2026-10-02', 100e6 - 1)], []), []);
check('a same-day move', run([row('2026-10-01', 100e6), row('2026-10-02', 105e6)], [{ id: 'a', date: '2026-10-02' }]),
  [['2026-10-02', 5e6, 0, ['a']]]);
check('an evening move lands on the next day', run([row('2026-10-01', 100e6), row('2026-10-02', 105e6)], [{ id: 'a', date: '2026-10-01' }]),
  [['2026-10-02', 5e6, 0, ['a']]]);
check('a hold on its own is a change', run([row('2026-10-01', 100e6, 9e6), row('2026-10-02', 100e6)], [{ id: 'a', date: '2026-10-02' }]),
  [['2026-10-02', 0, -9e6, ['a']]]);
check('one move is never named twice',
  run([row('2026-10-01', 100e6), row('2026-10-02', 105e6), row('2026-10-03', 103e6)], [{ id: 'a', date: '2026-10-02' }]),
  [['2026-10-02', 5e6, 0, ['a']], ['2026-10-03', -2e6, 0, []]]);
check('an older move does not explain a later change', run([row('2026-10-05', 100e6), row('2026-10-06', 105e6)], [{ id: 'a', date: '2026-10-03' }]),
  [['2026-10-06', 5e6, 0, []]]);

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nall passed');
