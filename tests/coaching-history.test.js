// Unit tests for CoachingSettings.diffVersions in coaching-config.js — the
// "what changed" line on each version in the Coaching tab's History.
//
// Pure: no browser, no network. Runs from the pre-commit hook.
//
//     node tests/coaching-history.test.js
//
// What is pinned:
//   - A team's first version has nothing to compare, so no changes.
//   - Every changed field and pool value is listed, with was → now.
//   - Minutes compare by player, not by slot: swapping two players lists
//     those two, not every slot between them.
//   - A player who left or joined the rotation shows as "not listed".
//   - An optional field left blank reads as the playbook default.
//   - settingChanges credits each setting to the save that changed it, not
//     to whoever saved the record last, and says which are not in 2K.

const path = require('path');
const CS = require(path.join(__dirname, '..', 'coaching-config.js'));

let fails = 0;
function check(name, cond) {
  console.log(`  [${cond ? 'ok' : 'FAIL'}] ${name}`);
  if (!cond) fails++;
}

const m = (slug, minutes, res) => ({ slug, minutes, res: !!res });
const V1 = { active_system: 'Pace & Space', bench_depth: 10, help_defense: '',
  off_def_ratings: { offense: 90, defense: 70 } };
const M1 = { PG: m('young', 34), SG: m('poole', 30), SF: m('kuzma', 32), 6: m('george', 20), 7: m('bagley', 0, true) };

check('a first version has no changes', CS.diffVersions(null, { values: V1, minutes: M1 }).length === 0);
check('the same version twice has no changes',
  CS.diffVersions({ values: V1, minutes: M1 }, { values: V1, minutes: M1 }).length === 0);

const V2 = { ...V1, active_system: 'Triangle', help_defense: 60, off_def_ratings: { offense: 85, defense: 75 } };
const d = CS.diffVersions({ values: V1, minutes: M1 }, { values: V2, minutes: M1 });
const by = Object.fromEntries(d.map(x => [x.label, x]));
check('a select change is listed', by['Active System'] && by['Active System'].was === 'Pace & Space' && by['Active System'].now === 'Triangle');
check('a blank optional field reads as the playbook default',
  by['Help Defense'] && by['Help Defense'].was === 'Playbook default' && by['Help Defense'].now === '60');
check('pool values carry their pool', by['Offense / Defense Ratings: Offense'] && by['Offense / Defense Ratings: Defense']);
check('nothing unchanged is listed', d.length === 4);

const M2 = { PG: m('young', 34), SG: m('george', 28), SF: m('kuzma', 33), 6: m('poole', 22), 7: m('bagley', 0, true) };
const p = CS.diffVersions({ values: V1, minutes: M1 }, { values: V1, minutes: M2 }, { resolveName: s => s.toUpperCase() });
check('a swap lists the two players and the minutes change, nothing else',
  p.length === 3 && p.every(x => x.player) && p.map(x => x.label).sort().join() === 'GEORGE,KUZMA,POOLE');
const g = p.find(x => x.label === 'GEORGE');
check('slot and minutes read together', g.was === '6th · 20 min' && g.now === 'SG · 28 min');
check('reserve reads as RES', CS.diffVersions({ values: V1, minutes: { 7: m('bagley', 12) } },
  { values: V1, minutes: M1 }).find(x => x.label === 'bagley').now === '7th · RES');

const M3 = { ...M1, 8: m('kispert', 10) };
delete M3[6];
const q = CS.diffVersions({ values: V1, minutes: M1 }, { values: V1, minutes: M3 });
check('a player who joined or left reads as not listed',
  q.find(x => x.label === 'kispert').was === 'not listed' && q.find(x => x.label === 'george').now === 'not listed');

// Newest first: B changed the profile, A changed the rotation, then the seed.
const rec = { values: V2, minutes: M2, updated_at: '2026-12-03', updated_by: 'B', pending: true,
  entered_values: V1, entered_minutes: M2 };
const seed = { kind: 'entered', at: '2026-11-21', version: '2026-11-20', by: 'Streamer', values: V1, minutes: M1, seeded: true };
const EV = [
  { kind: 'saved', at: '2026-12-03', by: 'B', values: V2, minutes: M2 },
  { kind: 'note', at: '2026-12-02', by: 'C', text: 'hi' },
  { kind: 'entered', at: '2026-12-02', version: '2026-12-01', by: 'Streamer', values: V1, minutes: M2 },
  { kind: 'saved', at: '2026-12-01', by: 'A', values: V1, minutes: M2 },
  seed,
];
const sc = CS.settingChanges(rec, EV);
check('a rotation move is credited to who made it, not the last save',
  sc.last.rotation.by === 'A' && sc.last.rotation.at === '2026-12-01');
check('the rotation is one change, not one per player', !('poole' in sc.last) && !('george' in sc.last));
check('a rotation 2K does not have is one thing waiting',
  Object.keys(CS.settingChanges({ ...rec, values: V1, entered_minutes: M1 }, EV).waiting).join() === 'rotation');
check('a setting is credited to its own change', sc.last.active_system.by === 'B' && sc.last.active_system.was === 'Pace & Space');
check('a pool value has its own key', sc.last['off_def_ratings.offense'].was === '90');
check('a setting that never changed has no entry', !('bench_depth' in sc.last) );
check('only what differs from 2K is waiting',
  sc.waiting.active_system.in2k === 'Pace & Space' && !('rotation' in sc.waiting) && Object.keys(sc.waiting).length === 4);
const twice = CS.settingChanges({ ...rec, values: { ...V2, active_system: 'Motion' }, updated_at: '2026-12-04', updated_by: 'D' }, EV);
check('the newest change wins, and 2K can be further behind',
  twice.last.active_system.was === 'Triangle' && twice.last.active_system.by === 'D' && twice.waiting.active_system.in2k === 'Pace & Space');
const gap = CS.settingChanges({ ...rec, values: V1, minutes: M1, updated_at: '2026-12-05' }, [EV[2], seed]);
check('a change known only from an entry does not credit the streamer',
  CS.settingChanges({ ...rec, values: V1 , updated_at: '2026-12-05' }, [EV[2], seed]).last.rotation.by === null && gap.last.rotation.by === 'B');
const done = CS.settingChanges({ ...rec, pending: false, entered_values: V2 },
  [{ kind: 'entered', at: '2026-12-04', version: '2026-12-03', by: 'Streamer', values: V2, minutes: M2 }, ...EV]);
check('once entered, a change is still credited to the save', done.last.active_system.by === 'B' && done.last.active_system.at === '2026-12-03');
const none = CS.settingChanges(rec, null);
check('no history: nothing credited, waiting still known', !Object.keys(none.last).length && 'active_system' in none.waiting);
check('never entered: all of it waits', CS.settingChanges({ ...rec, entered_values: undefined }, EV).firstEntry);
check('nothing saved is empty', !Object.keys(CS.settingChanges(null, EV).last).length);

if (fails) { console.error(`${fails} failed`); process.exit(1); }
console.log('coaching-history: all pass');
