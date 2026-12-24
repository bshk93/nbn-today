// =============================================================================
// release-terms.js — how a released player's money is paid (§ 5.1)
// =============================================================================
// The payment choice on both release forms (the team page's Moves menu and
// /transactions): the original schedule or the stretch, with the cap hit each
// one leaves in every season. Every figure comes from the fact sheet of
// POST /api/validate/release, so what is shown is what the release writes.
//
// The stretch length is not a choice. § 5.1 fixes it at (2 x seasons owed) + 1.
//
//   releaseTermsText(sheet)                 the sentences explaining the stretch
//   renderReleaseTerms(el, sheet, years)    draws the choice into `el`; returns
//                                           () => stretch_years, or null for the
//                                           original schedule
// =============================================================================

const _rtMoney = n => '$' + Math.round(n || 0).toLocaleString('en-US');

function releaseTermsText(sheet) {
  const n = sheet.remaining_years, len = sheet.stretch_years;
  const now = sheet.original[sheet.season] || 0, then = sheet.stretch[sheet.season] || 0;
  const last = o => Object.keys(o).sort().pop();
  const change = now === then ? `stays at ${_rtMoney(now)}`
    : `goes from ${_rtMoney(now)} to ${_rtMoney(then)}`;
  return [
    `The deal has ${n} season${n === 1 ? '' : 's'} of money owed. A stretch doubles that and adds one: ` +
      `2 × ${n} + 1 = ${len} seasons.`,
    `The total is ${_rtMoney(sheet.total)} either way. With the stretch, the ${sheet.season} cap hit ${change}, ` +
      `and the last cap hit moves from ${last(sheet.original)} to ${last(sheet.stretch)}.`,
  ];
}

function renderReleaseTerms(el, sheet, years = null) {
  if (!document.getElementById('release-terms-css')) {
    const css = document.createElement('style');
    css.id = 'release-terms-css';
    css.textContent = `
      .rel-terms { margin-bottom: 0.9rem; font-size: var(--text-xs); color: var(--text-secondary); }
      .rel-terms p { margin: 0 0 0.4rem; line-height: 1.4; }
      .rel-terms label { display: flex; align-items: center; gap: 0.45rem; margin: 0 0 0.35rem;
        font-size: var(--text-sm); color: var(--text-primary); cursor: pointer; text-transform: none; letter-spacing: 0; }
      .rel-terms input { width: auto; margin: 0; }
      .rel-terms table { width: 100%; border-collapse: collapse; margin-top: 0.5rem; font-variant-numeric: tabular-nums; }
      .rel-terms th, .rel-terms td { padding: 0.25rem 0.45rem; text-align: right; color: var(--text-dim);
        border-bottom: 1px solid var(--border); }
      .rel-terms th:first-child, .rel-terms td:first-child { text-align: left; }
      .rel-terms .on { color: var(--text-primary); font-weight: 600; background: var(--bg-page); }
    `;
    document.head.appendChild(css);
  }

  const box = document.createElement('div');
  box.className = 'rel-terms';
  el.replaceChildren(box);
  if (!sheet.remaining_years) {
    box.textContent = 'Nothing is owed on this contract, so the release leaves no dead cap and there is nothing to stretch.';
    return () => null;
  }

  const group = `rel-terms-${Math.random().toString(36).slice(2)}`;
  const radio = (text, checked) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio'; input.name = group; input.checked = checked;
    input.addEventListener('change', mark);
    label.append(input, text);
    box.appendChild(label);
    return input;
  };
  const n = sheet.remaining_years;
  radio(`Original schedule: ${n} season${n === 1 ? '' : 's'}`, years == null);
  const stretch = radio(`Stretch: ${sheet.stretch_years} seasons`, years != null);
  releaseTermsText(sheet).forEach(text => {
    const p = document.createElement('p');
    p.textContent = text;
    box.appendChild(p);
  });

  const table = document.createElement('table');
  const addRow = (cells, tag) => {
    const tr = table.insertRow();
    cells.forEach(text => {
      const cell = document.createElement(tag);
      cell.textContent = text;
      tr.appendChild(cell);
    });
  };
  addRow(['Dead cap', 'Original', 'Stretch'], 'th');
  const seasons = [...new Set([...Object.keys(sheet.original), ...Object.keys(sheet.stretch)])].sort();
  const cell = (o, s) => (o[s] ? _rtMoney(o[s]) : '—');
  seasons.forEach(s => addRow([s, cell(sheet.original, s), cell(sheet.stretch, s)], 'td'));
  addRow(['Total', _rtMoney(sheet.total), _rtMoney(sheet.total)], 'td');
  box.appendChild(table);

  function mark() {
    [...table.rows].forEach(tr => {
      tr.cells[1].classList.toggle('on', !stretch.checked);
      tr.cells[2].classList.toggle('on', stretch.checked);
    });
  }
  mark();
  return () => (stretch.checked ? sheet.stretch_years : null);
}

if (typeof module !== 'undefined') module.exports = { releaseTermsText, renderReleaseTerms };
