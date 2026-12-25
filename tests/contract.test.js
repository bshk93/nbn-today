'use strict';
// node tests/contract.test.js
const assert = require('assert');
const { extensionLimitsText } = require('../contract.js');
const money = n => `$${n}`;

assert.strictEqual(
  extensionLimitsText({ max_year1_ceiling: 140, max_year1_pct: 140, max_year1_basis: 'prior_salary' }, money),
  'Year 1 ceiling $140 (140% of prior salary)');

const limits = { why: 'This is an extend-and-trade', last_season: '29-30', raise_pct: 0.05 };
assert.strictEqual(
  extensionLimitsText({ max_year1_ceiling: 120, max_year1_pct: 120, max_year1_basis: 'eaps',
    trade_limits: limits, max_salary: { amount: 900, label: '30%' } }, money),
  "Year 1 ceiling $120 (120% of EAPS) · This is an extend-and-trade: 5% raises, and it can't run past 29-30 · Maximum $900 (30%)");

// A rookie-scale extend-and-trade keeps the length and raise limits only.
assert.match(extensionLimitsText({ rookie_scale: true, max_year1_ceiling: 5, trade_limits: limits }, money),
  /^Rookie scale: no Year 1 ceiling.*29-30$/);
assert.strictEqual(extensionLimitsText(null, money), '');

console.log('contract.test.js: all passed');
