// cap-chart.js — a team's salary day by day against the cap and both aprons,
// with the move behind each change. Drawn in the team page's Cap Health card.
//
// No cap math here: every figure is a stored row from GET /api/cap-history
// (the validators' own numbers, one row per team per day since 2026-08-25).
//
// Two series, because the lines measure two different things (§ 1.3): the
// aprons ignore free-agent and draft holds, the cap counts them. The second is
// drawn only for a team that has carried a hold in the window.

(function (global) {
  'use strict';

  // Rounding in old salaries moves a total by a dollar now and then.
  const NOISE = 1000;

  const m1 = v => (v < 0 ? '-' : '') + '$' + (Math.abs(v) / 1e6).toFixed(1) + 'M';
  const signed = v => (v > 0 ? '+' : '-') + '$' + (Math.abs(v) >= 1e5
    ? (Math.abs(v) / 1e6).toFixed(1) + 'M' : Math.round(Math.abs(v) / 1e3) + 'K');
  const day = (d, o) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', o || { month: 'short', day: 'numeric' });

  /** The days the books moved, each with the ledger entries behind it.
   *
   *  The daily row is taken before the evening's moves, so a move often shows
   *  up in the next day's figure. A change takes the entries dated from the
   *  previous row's day on, each entry once. A stash moves no money. `moves` is empty when the change was made without a ledger
   *  entry (a correction, or a move from before the ledger was in use). */
  function changes(rows, txns) {
    const out = [];
    const used = new Set();
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1], b = rows[i];
      const ex = b.salary_ex_holds - a.salary_ex_holds;
      const holds = b.holds - a.holds;
      if (Math.abs(ex) < NOISE && Math.abs(holds) < NOISE) continue;
      const moves = (txns || []).filter(t => !used.has(t.id) && t.type !== 'stash' && t.date >= a.date && t.date <= b.date);
      moves.forEach(t => used.add(t.id));
      out.push({ i, date: b.date, ex, holds, moves });
    }
    return out;
  }

  const SVGNS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs, text) {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  const CSS = `
    .cc { position: relative; }
    .cc svg { display: block; width: 100%; overflow: visible; touch-action: pan-y; }
    .cc svg:focus { outline: none; }
    .cc svg:focus-visible { outline: 1px solid var(--border); outline-offset: 2px; }
    .cc-legend { display: flex; flex-wrap: wrap; gap: 0.25rem 1rem; font-size: var(--text-xs); color: var(--text-secondary); margin-bottom: 0.4rem; }
    .cc-key { display: inline-block; width: 16px; border-top: 2px solid var(--series-1); vertical-align: middle; margin-right: 0.35rem; }
    .cc-key.holds { border-top: 2px dashed var(--text-muted); }
    .cc-tip { position: absolute; top: 0; max-width: 17rem; pointer-events: none; display: none; z-index: 2; background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 0.4rem 0.55rem; font-size: var(--text-xs); color: var(--text-secondary); box-shadow: var(--shadow-overlay); }
    .cc-tip .when { color: var(--text-muted); }
    .cc-tip .fig { display: flex; justify-content: space-between; gap: 1rem; }
    .cc-tip .fig b { color: var(--text-primary); font-variant-numeric: tabular-nums; }
    .cc-tip .moves { margin-top: 0.25rem; padding-top: 0.25rem; border-top: 1px solid var(--border); }
    .cc-list { margin-top: 0.6rem; font-size: var(--text-xs); }
    .cc-list summary { cursor: pointer; color: var(--text-muted); }
    .cc-list td { vertical-align: top; }
    .cc-list td.what { white-space: normal; min-width: 11rem; }
    @media (max-width: 560px) { .cc-list .after { display: none; } .cc-list td.what { min-width: 0; } }
    .cc-none { color: var(--text-dim); }
  `;

  function draw(box, rows, chg, movesHtml) {
    box.innerHTML = '';
    const last = rows[rows.length - 1];
    const anyHolds = rows.some(r => r.holds >= NOISE);
    if (anyHolds) {
      const lg = el('div', 'cc-legend');
      [['', 'Team salary (aprons)'], ['holds', 'With holds (cap)']].forEach(([c, t]) => {
        const s = el('span'); s.append(el('span', 'cc-key ' + c), t); lg.appendChild(s);
      });
      box.appendChild(lg);
    }

    const W = Math.max(280, box.clientWidth), H = 230;
    const ml = 100, mr = 54, mt = 10, mb = 22, pw = W - ml - mr, ph = H - mt - mb;
    const lines = [['Cap', last.cap], ['1st apron', last.apron1], ['2nd apron', last.apron2]].filter(l => l[1]);
    const vals = rows.flatMap(r => [r.salary_ex_holds, r.salary]).concat(lines.map(l => l[1]));
    const lo0 = Math.min(...vals), hi0 = Math.max(...vals), pad = (hi0 - lo0) * 0.06 || 1e6;
    const lo = lo0 - pad, hi = hi0 + pad;
    const t0 = Date.parse(rows[0].date), t1 = Date.parse(last.date);
    const X = d => ml + (Date.parse(d) - t0) / (t1 - t0) * pw;
    const Y = v => mt + (hi - v) / (hi - lo) * ph;

    const svg = svgEl('svg', { height: H, viewBox: `0 0 ${W} ${H}`, tabindex: 0, role: 'img',
      'aria-label': `Team salary by day since ${day(rows[0].date)}: ${m1(rows[0].salary_ex_holds)} then, ${m1(last.salary_ex_holds)} now, against `
        + lines.map(l => `the ${l[0].toLowerCase()} at ${m1(l[1])}`).join(', ') + '. Arrow keys step through the changes.' });

    // The cap and the aprons are the gridlines: nothing else on the scale matters.
    lines.forEach(([name, v]) => {
      svg.appendChild(svgEl('line', { x1: ml, x2: ml + pw, y1: Y(v), y2: Y(v), stroke: 'var(--border)', 'stroke-width': 1 }));
      svg.appendChild(svgEl('text', { x: ml - 7, y: Y(v) + 3.5, 'text-anchor': 'end', 'font-size': 10.5, fill: 'var(--text-muted)' }, `${name} ${m1(v)}`));
    });
    // First of each month, skipping any that would run into the start label.
    svg.appendChild(svgEl('text', { x: ml, y: H - 5, 'font-size': 10.5, fill: 'var(--text-muted)' }, day(rows[0].date)));
    let lastX = ml + 14;
    rows.forEach(r => {
      if (!r.date.endsWith('-01') || X(r.date) - lastX < 44) return;
      lastX = X(r.date);
      svg.appendChild(svgEl('text', { x: lastX, y: H - 5, 'text-anchor': 'middle', 'font-size': 10.5, fill: 'var(--text-muted)' }, day(r.date, { month: 'short' })));
    });

    const path = key => rows.reduce((d, r, i) => d + (i ? `H${X(r.date).toFixed(1)}V${Y(r[key]).toFixed(1)}` : `M${ml},${Y(r[key]).toFixed(1)}`), '');
    // The holds line only where there are holds, so it never dashes over the other.
    const holdsPath = rows.reduce((d, r, i) => {
      const on = r.holds >= NOISE, was = i > 0 && rows[i - 1].holds >= NOISE;
      const x = X(r.date).toFixed(1), y = Y(r.salary).toFixed(1);
      return d + (was ? `H${x}V${y}` : on ? `M${x},${y}` : '');
    }, '');
    if (anyHolds) svg.appendChild(svgEl('path', { d: holdsPath, fill: 'none', stroke: 'var(--text-muted)', 'stroke-width': 2, 'stroke-dasharray': '4 4' }));
    svg.appendChild(svgEl('path', { d: path('salary_ex_holds'), fill: 'none', stroke: 'var(--series-1)', 'stroke-width': 2, 'stroke-linejoin': 'round' }));
    chg.forEach(c => {
      const key = Math.abs(c.ex) >= NOISE ? 'salary_ex_holds' : 'salary';
      svg.appendChild(svgEl('circle', { cx: X(c.date), cy: Y(rows[c.i][key]), r: 4, stroke: 'var(--bg-card)', 'stroke-width': 2,
        fill: key === 'salary' ? 'var(--text-muted)' : 'var(--series-1)' }));
    });
    const ends = [last.salary_ex_holds];
    if (last.holds >= NOISE) ends.push(last.salary);
    let prevY = Infinity;
    ends.forEach(v => {
      const y = Math.min(Y(v), prevY - 13); prevY = y;
      svg.appendChild(svgEl('text', { x: ml + pw + 7, y: y + 4, 'font-size': 11, fill: 'var(--text-secondary)' }, m1(v)));
    });

    const cross = svgEl('line', { y1: mt, y2: mt + ph, stroke: 'var(--text-muted)', 'stroke-width': 1, visibility: 'hidden' });
    svg.appendChild(cross);
    const tip = el('div', 'cc-tip');
    let at = -1;
    function show(i) {
      at = i;
      const r = rows[i], x = X(r.date), c = chg.find(k => k.i === i);
      cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible');
      const fig = (l, v) => `<div class="fig"><span>${l}</span><b>${m1(v)}</b></div>`;
      tip.innerHTML = `<div class="when">${day(r.date, { month: 'short', day: 'numeric', year: 'numeric' })}</div>`
        + fig('Team salary', r.salary_ex_holds) + (r.holds >= NOISE ? fig('With holds', r.salary) : '')
        + (c ? `<div class="moves">${movesHtml(c, false)}</div>` : '');
      tip.style.display = 'block';
      const tw = tip.offsetWidth;
      tip.style.left = Math.max(0, x + 12 + tw > W ? x - tw - 12 : x + 12) + 'px';
      tip.style.top = (svg.offsetTop || 0) + mt + 'px';
    }
    function hide() { at = -1; cross.setAttribute('visibility', 'hidden'); tip.style.display = 'none'; }
    function onPoint(e) {
      const b = svg.getBoundingClientRect(), x = (e.clientX - b.left) * (W / b.width);
      if (x < ml - 6 || x > ml + pw + 6) return hide();
      let best = 0;
      rows.forEach((r, i) => { if (Math.abs(X(r.date) - x) < Math.abs(X(rows[best].date) - x)) best = i; });
      // A marked day wins when the pointer is on its dot: days are a few px wide.
      const near = chg.filter(c => Math.abs(X(c.date) - x) <= 7)
        .sort((p, q) => Math.abs(X(p.date) - x) - Math.abs(X(q.date) - x))[0];
      show(near ? near.i : best);
    }
    svg.addEventListener('pointermove', onPoint);
    svg.addEventListener('pointerdown', onPoint);
    svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hide(); });
    svg.addEventListener('blur', hide);
    svg.addEventListener('keydown', e => {
      if (e.key === 'Escape') return hide();
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const next = e.key === 'ArrowRight' ? chg.find(c => c.i > at) : [...chg].reverse().find(c => at < 0 || c.i < at);
      if (next) show(next.i);
    });
    const plot = el('div'); plot.append(svg);
    box.append(plot, tip);
  }

  /** Draw into `host` once it nears the screen. `name(slug)` gives a player's
   *  display name. Leaves `host` hidden when there is nothing to draw. */
  function mount(host, { team, season, name }) {
    const load = async () => {
      const [h, t] = await Promise.all([
        fetch(`/api/cap-history?team=${team}`).then(r => (r.ok ? r.json() : null)).catch(() => null),
        fetch(`/api/transactions?team=${team}&limit=100`).then(r => (r.ok ? r.json() : null)).catch(() => null),
      ]);
      const rows = ((h && h.entries) || []).filter(r => r.season === season).sort((a, b) => (a.date < b.date ? -1 : 1));
      if (rows.length < 2) return;
      const chg = changes(rows, (t && t.transactions) || []);

      const esc = NBN.esc;
      const ctx = { esc, name, team: abbr => abbr };
      // With the ledger unreadable, say nothing rather than "no transaction".
      const movesHtml = (c, detail) => {
        const hs = c.moves.map(x => global.FeedTypes && global.FeedTypes.headline(x, ctx)).filter(Boolean);
        if (!hs.length) return t && global.FeedTypes ? '<span class="cc-none">No transaction logged for this change</span>' : '';
        return hs.map(x => `<div>${x.html}${detail && x.sub ? `<div class="cc-none">${x.subHtml ? x.sub : esc(x.sub)}</div>` : ''}</div>`).join('');
      };

      if (!document.getElementById('cc-css')) {
        const st = el('style', '', CSS); st.id = 'cc-css'; document.head.appendChild(st);
      }
      host.hidden = false;
      const box = el('div', 'cc');
      host.appendChild(box);
      draw(box, rows, chg, movesHtml);
      let w = box.clientWidth;
      new ResizeObserver(() => {
        if (!box.clientWidth || box.clientWidth === w) return;
        w = box.clientWidth; draw(box, rows, chg, movesHtml);
      }).observe(box);

      if (!chg.length) return;
      const list = el('details', 'cc-list');
      const amounts = c => [[c.ex, ''], [c.holds, ' holds']].filter(a => Math.abs(a[0]) >= NOISE)
        .map(a => `<div>${signed(a[0])}${a[1]}</div>`).join('');
      list.innerHTML = `<summary>All ${chg.length} change${chg.length === 1 ? '' : 's'}</summary>
        <div class="ui-table-wrap"><table class="ui-table"><thead><tr><th>Date</th><th>Move</th><th class="num">Change</th><th class="num after">Salary after</th></tr></thead><tbody>`
        + [...chg].reverse().map(c => `<tr><td>${day(c.date)}</td><td class="what">${movesHtml(c, true)}</td><td class="num">${amounts(c)}</td><td class="num after">${m1(rows[c.i].salary_ex_holds)}</td></tr>`).join('')
        + '</tbody></table></div>';
      host.appendChild(list);
    };
    // The host stays hidden until it has data, so watch the card it sits in.
    const io = new IntersectionObserver(es => {
      if (es.some(e => e.isIntersecting)) { io.disconnect(); load(); }
    }, { rootMargin: '400px' });
    io.observe(host.parentElement);
  }

  global.CapChart = { changes, mount };
})(window);
