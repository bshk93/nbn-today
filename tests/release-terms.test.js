// The § 5.1 payment choice shown on both release forms.
//   node tests/release-terms.test.js
const assert = require('assert');
const { releaseTermsText } = require('../release-terms.js');

const sheet = {
  season: '26-27', remaining_years: 2, total: 60000001,
  original: { '26-27': 30000000, '27-28': 30000001 },
  stretch_years: 5,
  stretch: { '26-27': 12000000, '27-28': 12000000, '28-29': 12000000, '29-30': 12000000, '30-31': 12000001 },
};
const [length, cost] = releaseTermsText(sheet);
assert.strictEqual(length, 'The deal has 2 seasons of money owed. A stretch doubles that and adds one: 2 × 2 + 1 = 5 seasons.');
assert.ok(cost.includes('$60,000,001 either way'));
assert.ok(cost.includes('26-27 cap hit goes from $30,000,000 to $12,000,000'));
assert.ok(cost.includes('from 27-28 to 30-31'));

// Money owed only in a later season: a stretch raises this season's hit.
const later = releaseTermsText({
  season: '26-27', remaining_years: 1, total: 9, original: { '27-28': 9 },
  stretch_years: 3, stretch: { '26-27': 3, '27-28': 3, '28-29': 3 },
});
assert.ok(later[0].startsWith('The deal has 1 season of'));
assert.ok(later[1].includes('goes from $0 to $3'));
console.log('release-terms: all passed');
