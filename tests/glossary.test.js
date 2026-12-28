// glossary.js: every definition points at a real rulebook section, no label
// means two things, and the labels pages pass in are found. Pure node.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const G = require('../glossary.js');

const book = fs.readFileSync(path.join(__dirname, '..', 'rulebook', 'index.html'), 'utf8');
const seen = new Map(), ids = new Set();
for (const t of G.TERMS) {
  assert(book.includes(`id="s${t.rule.replace('.', '-')}"`), `${t.id}: no rulebook section ${t.rule}`);
  assert(!ids.has(t.id), `${t.id} twice`);
  ids.add(t.id);
  assert(G.GROUPS.includes(t.group), t.id);
  for (const l of [t.term, ...t.aka]) {
    assert(!seen.has(l.toLowerCase()), `"${l}" is both ${seen.get(l.toLowerCase())} and ${t.id}`);
    seen.set(l.toLowerCase(), t.id);
  }
}
for (const [label, id] of [
  ['Hard Cap (First Apron)', 'hard-cap'], ['1st Apron', 'first-apron'], ['Salary Cap: ', 'salary-cap'],
  ['UFA Hold', 'cap-hold'], ['Renounced (no cap hold)', 'renounce'], ['Team Salary', 'team-salary'],
  ['MLE ', 'mle'], ['TPE', 'tpe'], ['Payroll', 'team-salary'],
]) assert.strictEqual(G.find(label)?.id, id, label);
for (const label of ['Roster', 'Season', '', null, 'Never signed']) assert.strictEqual(G.find(label), null);

console.log('all glossary checks passed');
