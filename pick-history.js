// A draft pick's history: every trade that moved it, from the league's founding
// (2020-11, with the real NBA's pick ownership) to today. Read off
// GET /api/pick-history?year=&round=&orig=, which merges the text-era backfill
// (trades before 2026-02-06 named picks only in prose) with the ledger's
// structured moves.
//
// Each step says how sure it is, because the backfill had to infer some links:
//   stated     the trade's post names this pick and these teams
//   inferred   worked out from the draft, a swap or real-NBA holdings (`note` says how)
//   unclear    the post is vague about which pick or which share it meant
//   founding   held from the league's founding; no NBN trade
//   unrecorded no trade records it; seen only in the draft or a snapshot
//
// `steps` and `describe` are pure (pinned by tests/pick-history.test.js);
// `open` draws the dialog, using css/dialogs.css's .dlg geometry.
(function (global) {
  const ORD = { 1: 'better', 2: 'worse' };
  const nth = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
  const rnd = r => (r === 2 ? '2nd' : '1st');

  function certainty(m) {
    if (m.kind === 'founding') return 'founding';
    if (m.kind === 'unrecorded') return 'unrecorded';
    if (m.confidence === 'unclear') return 'unclear';
    if (m.confidence === 'inferred' || m.confidence === 'snapshot') return 'inferred';
    return 'stated';
  }

  // What part of the pick moved, in words. Empty when it was the whole pick.
  function describe(m) {
    const p = m.pick || {};
    if (m.kind === 'slot' && p.slot) return `#${p.slot} on draft night`;
    if (m.kind === 'share' && p.origs) {
      const which = p.rank && p.rank <= 2 && p.origs.length === 2 ? `the ${ORD[p.rank]} of`
        : p.rank ? `the ${nth(p.rank)} best of` : 'a share of';
      return `${which} ${p.origs.join('/')}`;
    }
    if (m.kind === 'swap') {
      const mine = p.origs ? `the best of ${p.origs.join('/')}` : p.orig;
      return `right to swap ${mine} with ${p.swap_orig}${p.protect_top ? ` (top-${p.protect_top} protected)` : ''}`;
    }
    if (m.kind === 'modify') return 'protection changed';
    const bits = [];
    if (p.band) bits.push(`picks ${p.band[0]}–${p.band[1]}`);
    else if (p.protect_top) bits.push(`top-${p.protect_top} protected`);
    else if (p.protection) bits.push(`protected ${p.protection}`);
    return bits.join(', ');
  }

  // "Trade 23" off the post's first line, when it has one.
  function tradeTitle(text) {
    const first = String(text || '').split('\n')[0].trim();
    const mm = first.match(/^trade\s*#?\s*([\w.-]+)/i);
    return mm ? `Trade ${mm[1].replace(/^0+(?=\d)/, '')}` : '';
  }

  function steps(moves) {
    return (moves || []).slice()
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .map(m => ({
        date: m.date, from: m.from || null, to: m.to, certainty: certainty(m),
        what: describe(m), why: certainty(m) === 'stated' ? '' : (m.note || ''),
        trade: m.trade_id ? { id: m.trade_id, title: tradeTitle(m.trade_text), text: m.trade_text || '' } : null,
      }));
  }

  const LABEL = { inferred: 'inferred', unclear: 'unclear', founding: 'held from founding', unrecorded: 'no recorded trade' };
  // /nbn-data.js's escaper; every page that opens this dialog loads it.
  function esc(s) { return NBN.esc(s); }

  function styles() {
    if (document.getElementById('ph-styles')) return;
    const st = document.createElement('style');
    st.id = 'ph-styles';
    st.textContent = `
.ph-dlg { max-width: 36rem; width: calc(100vw - 2rem); max-height: calc(100vh - 3rem); overflow-y: auto; }
.ph-list { list-style: none; margin: 0.6rem 0 0; padding: 0; }
.ph-step { position: relative; padding: 0 0 0.9rem 1.3rem; border-left: 2px solid var(--border); margin-left: 0.35rem; }
.ph-step:last-child { padding-bottom: 0.2rem; }
.ph-step::before { content: ''; position: absolute; left: -0.42rem; top: 0.3rem; width: 0.6rem; height: 0.6rem;
  border-radius: 50%; background: var(--accent); }
.ph-step.inferred, .ph-step.unrecorded, .ph-step.founding { border-left-style: dashed; }
.ph-step.inferred::before, .ph-step.founding::before, .ph-step.unrecorded::before { background: var(--bg-card); border: 2px solid var(--text-muted); }
.ph-step.unclear { border-left: 2px dashed var(--warning); }
.ph-step.unclear::before { background: var(--bg-card); border: 2px solid var(--warning); }
.ph-head { font-size: var(--text-sm); color: var(--text-primary); }
.ph-date { color: var(--text-muted); font-variant-numeric: tabular-nums; margin-right: 0.4rem; }
.ph-what { color: var(--text-secondary); font-size: var(--text-xs); margin-top: 0.1rem; }
.ph-tag { display: inline-block; font-size: var(--text-xs); color: var(--text-muted); border: 1px dashed var(--text-muted);
  border-radius: var(--radius-sm); padding: 0 0.35rem; margin-left: 0.35rem; }
.ph-step.unclear .ph-tag { color: var(--warning); border-color: var(--warning); }
.ph-why { font-size: var(--text-xs); color: var(--text-muted); margin-top: 0.2rem; }
.ph-trade { font-size: var(--text-xs); margin-top: 0.2rem; }
.ph-trade summary { cursor: pointer; color: var(--text-secondary); }
.ph-trade pre { white-space: pre-wrap; font: inherit; color: var(--text-muted); margin: 0.3rem 0 0; }
.ph-key { font-size: var(--text-xs); color: var(--text-muted); margin-top: 0.8rem; }`;
    document.head.appendChild(st);
  }

  function render(title, list) {
    if (!list.length) return `<p class="dlg-body">No trade has moved this pick: it has always been ${esc(title.split(' ')[1])}'s.</p>`;
    const items = list.map(s => {
      const who = s.from ? `${esc(s.from)} → ${esc(s.to)}` : `${esc(s.to)}${s.certainty === 'founding' ? ' holds it' : ' gets it'}`;
      const tag = LABEL[s.certainty] ? `<span class="ph-tag">${LABEL[s.certainty]}</span>` : '';
      const tree = s.trade ? ` <a class="ph-tree" href="/trades/tree/?id=${encodeURIComponent(s.trade.id)}&team=${encodeURIComponent(s.to)}">${esc(s.to)}'s trade tree</a>` : '';
      const trade = s.trade && s.trade.text
        ? `<details class="ph-trade"><summary>${esc(s.trade.title || 'The trade')}</summary><pre>${esc(s.trade.text)}</pre></details>`
        : '';
      const treeLine = tree ? `<div class="ph-trade">${tree.trim()}</div>` : '';
      return `<li class="ph-step ${s.certainty}">
        <div class="ph-head"><span class="ph-date">${esc(s.date)}</span>${who}${tag}</div>
        ${s.what ? `<div class="ph-what">${esc(s.what)}</div>` : ''}
        ${s.why ? `<div class="ph-why">${esc(s.why)}</div>` : ''}${trade}${treeLine}</li>`;
    }).join('');
    return `<ol class="ph-list">${items}</ol>
      <p class="ph-key">Solid steps are named in the trade's post. Dashed steps were worked out from the draft results, a swap, or the real NBA's picks when the league started.</p>`;
  }

  async function open(year, round, orig) {
    styles();
    const title = `${year} ${orig} ${rnd(round)}`;
    const ov = document.createElement('div');
    ov.className = 'dlg-overlay';
    ov.innerHTML = `<div class="dlg ph-dlg" role="dialog" aria-modal="true" aria-label="${esc(title)} history">
      <h3>${esc(title)}: history</h3><div class="ph-content"><p class="ui-loading">Loading…</p></div>
      <div class="dlg-actions"><button type="button" class="dlg-ok">Close</button></div></div>`;
    const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    ov.querySelector('.dlg-ok').addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    document.body.appendChild(ov);
    ov.querySelector('.dlg-ok').focus();
    const box = ov.querySelector('.ph-content');
    try {
      const r = await fetch(`/api/pick-history?year=${year}&round=${round}&orig=${encodeURIComponent(orig)}`);
      if (!r.ok) throw new Error(r.status);
      box.innerHTML = render(title, steps((await r.json()).moves));
    } catch (e) {
      box.innerHTML = '<p class="dlg-body">Couldn\'t load this pick\'s history.</p>';
    }
  }

  // A clock button for any page: PickHistory.button(year, round, orig) is its
  // HTML, and one listener (below) opens the dialog for every [data-ph].
  const CLOCK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  function button(year, round, orig) {
    const t = `History of the ${year} ${orig} ${rnd(round)}`;
    return `<button type="button" class="ph-clock" data-ph="${year}|${round}|${esc(orig)}" title="${esc(t)}" aria-label="${esc(t)}">${CLOCK}</button>`;
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('click', ev => {
      const b = ev.target.closest && ev.target.closest('[data-ph]');
      if (!b) return;
      const [y, r, o] = b.dataset.ph.split('|');
      open(+y, +r, o);
    });
    const st = document.createElement('style');
    st.textContent = `.ph-clock { display: inline-flex; align-items: center; justify-content: center; width: 1.5rem; height: 1.5rem;
  margin-left: 0.35rem; padding: 0; vertical-align: middle; background: none; border: 1px solid var(--border);
  border-radius: var(--radius-sm); color: var(--text-muted); cursor: pointer; }
.ph-clock:hover { border-color: var(--text-dim); color: var(--text-primary); }`;
    document.head.appendChild(st);
  }

  const api = { steps, describe, certainty, tradeTitle, open, button };
  global.PickHistory = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
