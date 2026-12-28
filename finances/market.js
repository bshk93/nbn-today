// The Market tab of /finances: a share price for every franchise, built on the
// books. The model is nbn-api/routers/fair_value.py (GET /api/fair-value and
// /api/fair-value/history); this file only draws it. Nothing trades on it.
//
// FinMarket.mount(root, {open, onOpen}) draws into root. `open` is the team
// whose detail row starts open; onOpen(team | null) is called when a row is
// opened or closed, so the page can keep one team across its tabs.
// FinMarket.open(team) opens a row from outside (Back, the Books tab).
(function () {
  const API = '/api';
  const esc = NBN.esc;
  const yen = (v, unit = 'M') => v == null ? '—' : (v < 0 ? '−' : '') + 'NB¥' + (Math.abs(v) / (unit === 'B' ? 1e9 : 1e6)).toFixed(unit === 'B' ? 2 : 0) + unit;
  const signedYen = v => (v > 0 ? '+' : '') + yen(v);
  // The sign follows the rounded figure: a tiny loss is 0.0%, not -0.0%.
  const pct = (v, dp = 1) => { if (v == null) return '—'; const r = +Number(v).toFixed(dp); return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(dp) + '%'; };
  const arrow = v => v > 0 ? '▲' : v < 0 ? '▼' : '';
  const cls = v => v > 0 ? 'up' : v < 0 ? 'dn' : '';
  const prob = p => p > 0 && p < 0.0005 ? '<0.1%' : (p * 100).toFixed(p >= 0.1 ? 0 : 1) + '%';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const shortDate = iso => { const [, m, d] = iso.split('-').map(Number); return `${MONTHS[m - 1]} ${d}`; };

  // asOf is the day the page shows. After midnight the hourly run starts a
  // new day before anything has happened in it; until a game or some news
  // (a transaction, an injury report) lands on it, the page leads with the
  // last day that had games rather than an empty one. Once today has news it
  // is today: a trade at noon shows at noon, not after that night's games.
  // The table's prices are asOf's too, so the chip, the Day column and the
  // charts all describe the same day.
  let asOf = null, prevDate = null;
  let run = null, history = [], events = {}, sortKey = 'value', sortDir = -1, openTeam = null, chart = null;

  // What a franchise's value is built on, in five groups of `value_parts`
  // (fair_value.value_parts, which counts each line in the three seasons and
  // again in the sale), each against the league's mean franchise. The groups
  // add up to the gap from the average value. Arena and team costs are the
  // same for everyone, so they ride with payroll at no difference; the loss
  // floor rides with the tax, which is what drives a loss that deep.
  const DRIVERS = [
    { key: 'fans', label: 'Fans', parts: ['gate', 'concessions', 'merch'],
      tip: 'Ticket sales, concessions and merchandise. Market size and winning drive them' },
    { key: 'tv', label: 'TV & sponsors', parts: ['media'],
      tip: 'Local TV and sponsors, which follow market size. National TV is the same for everyone' },
    { key: 'playoffs', label: 'Playoffs & titles', parts: ['playoff_gate', 'title_bonus', 'titles'],
      tip: 'Playoff home games, the championship bonus, and the brand that recent titles give a sale' },
    { key: 'payroll', label: 'Payroll', parts: ['payroll', 'ops'],
      tip: 'Green: pays less than the average team. Red: pays more' },
    { key: 'tax', label: 'Luxury tax', parts: ['tax', 'tax_share', 'loss_floor'],
      tip: "Red: pays the tax. Green: pays none and collects a share of what the taxpayers pay" },
  ];
  const big = v => Math.abs(v) >= 1e9 ? yen(v, 'B') : yen(v);
  const signedBig = v => (v > 0 ? '+' : '') + big(v);

  function drivers(t) {
    const lp = run.league.value_parts, tp = t.value_parts;
    if (!lp || !tp) return null;
    const out = { total: 0 };
    for (const d of DRIVERS) {
      out[d.key] = d.parts.reduce((a, k) => a + (tp[k] || 0) - (lp[k] || 0), 0);
      out.total += out[d.key];
    }
    return out;
  }

  const COLS = [
    { key: 'rank',   label: '#',          get: (t, i) => i + 1, sort: false },
    { key: 'team',   label: 'Team',       get: t => t.team },
    { key: 'price',  group: 'Share', label: 'Price', tip: "What a share would trade at: fair value plus the market's mood: recent news, form, streaks and last season's finals, overdone the way markets overdo them",      get: t => t.mkt, num: true, fmt: t => 'NB¥' + t.mkt.toFixed(2) },
    { key: 'day',    group: 'Share', label: 'Day', tip: "Change in price since the day before the last game day",        get: t => t.day, num: true,
      fmt: t => t.day == null ? '—' : `<span class="${cls(t.day)}">${arrow(t.day)}</span> ${pct(t.day, 2)}` },
    { key: 'season', group: 'Share', label: 'Season', tip: "Change in price since opening night", get: t => t.season, num: true,
      fmt: t => t.season == null ? '—' : `<span class="${cls(t.season)}">${pct(t.season)}</span>` },
    { key: 'value',  group: 'Franchise', label: 'Value', tip: "What the whole franchise is worth: the next three seasons' profit plus what it would sell for after them", get: t => t.value, num: true, fmt: t => yen(t.value, 'B') },
    { key: 'vsavg',  group: 'Franchise', label: 'vs avg', tip: "Value against the average franchise. The five columns after it add up to this", hideEmpty: true,
      get: t => t.drv && t.drv.total, num: true, fmt: t => t.drv ? `<span class="${cls(t.drv.total)}">${signedBig(t.drv.total)}</span>` : '—' },
    ...DRIVERS.map(d => ({ key: d.key, group: 'What it adds to the value, vs average', label: d.label, tip: d.tip, hideEmpty: true,
      get: t => t.drv && t.drv[d.key], num: true, fmt: t => t.drv ? `<span class="${cls(t.drv[d.key])}">${signedBig(t.drv[d.key])}</span>` : '—' })),
    { key: 'profit', group: 'This season', label: 'Profit', tip: "This season's projected profit: what has been played at what the books show, the rest projected", get: t => t.years[0].profit, num: true,
      fmt: t => `<span class="${cls(t.years[0].profit)}">${signedYen(t.years[0].profit)}</span>` },
    { key: 'rec',    group: 'This season', label: 'W-L', tip: "This season's record so far",        get: t => t.w - t.l, num: true, fmt: t => `${t.w}-${t.l}` },
    { key: 'projw',  group: 'This season', label: 'Proj W', tip: "Projected wins for the full season, from the playoff odds simulator",     get: t => t.years[0].proj_w, num: true, fmt: t => t.years[0].proj_w.toFixed(1) },
    { key: 'po',     group: 'This season', label: 'Playoffs', tip: "Chance of making the playoffs", get: t => t.years[0].playoffs, num: true, fmt: t => prob(t.years[0].playoffs) },
    { key: 'title',  group: 'This season', label: 'Title', tip: "Chance of winning this season's title",      get: t => t.years[0].title, num: true, fmt: t => prob(t.years[0].title) },
  ];

  // A column marked hideEmpty stays off the table while no team has a value for it.
  const shownCols = () => COLS.filter(c => !c.hideEmpty || run.teams.some(t => c.get(t) != null));

  // A column starts a group when its group differs from the one before it.
  const gstart = (cols, k) => cols[k].group && cols[k].group !== (cols[k - 1] || {}).group;

  function renderHead() {
    const cols = shownCols(), runs = [];
    for (const c of cols) {
      const last = runs[runs.length - 1];
      if (last && last.group === c.group) last.n++;
      else runs.push({ group: c.group, n: 1 });
    }
    document.getElementById('thgroup').innerHTML = runs.map(g => g.group
      ? `<th colspan="${g.n}"><span>${esc(g.group)}</span></th>` : `<th colspan="${g.n}" class="blank"></th>`).join('');
    document.getElementById('thead').innerHTML = cols.map((c, k) =>
      `<th class="${c.num ? 'num' : ''} ${sortKey === c.key ? 'sorted' : ''} ${gstart(cols, k) ? 'gstart' : ''}" ${c.sort === false ? '' : `data-sort="${c.key}"`}${c.tip ? ` title="${esc(c.tip)}"` : ''}>${c.tip ? `<span class="fv-tip">${c.label}</span>` : c.label}${sortKey === c.key ? (sortDir < 0 ? ' ↓' : ' ↑') : ''}</th>`).join('');
  }

  function sorted() {
    const col = COLS.find(c => c.key === sortKey);
    return [...run.teams].sort((a, b) => {
      const x = col.get(a), y = col.get(b);
      if (x == null) return 1;
      if (y == null) return -1;
      return (x < y ? -1 : x > y ? 1 : 0) * sortDir;
    });
  }

  function renderBody() {
    const rows = sorted(), cols = shownCols();
    document.getElementById('tbody').innerHTML = rows.map((t, i) => {
      const cells = cols.map((c, k) => {
        if (c.key === 'team') return `<td class="team"><span class="team-in"><img class="logo" src="/logos/sm/logo-${t.team.toLowerCase()}.webp" alt="" onerror="this.style.visibility='hidden'"><a href="/teams/${t.team}/" onclick="event.stopPropagation()"><b>${t.team}</b></a></span></td>`;
        const v = c.fmt ? c.fmt(t) : c.get(t, i);
        return `<td class="${c.num ? 'num mono' : ''} ${gstart(cols, k) ? 'gstart' : ''}">${v}</td>`;
      }).join('');
      const open = openTeam === t.team;
      return `<tr class="row ${open ? 'open' : ''}" data-team="${t.team}">${cells}</tr>` +
        (open ? `<tr class="fv-detail"><td colspan="${cols.length}"><div class="fv-detail-in">${detail(t)}</div></td></tr>` : '');
    }).join('');
    fitDetail();
    if (openTeam) drawChart(openTeam);
  }

  // Hold the open detail to the visible width, and fade the right edge while
  // there are columns off to the side.
  let wrap = null;
  function fitDetail() {
    const d = document.querySelector('.fv-detail-in');
    if (d) d.style.width = wrap.clientWidth + 'px';
    wrap.parentElement.classList.toggle('more', wrap.scrollLeft + wrap.clientWidth < wrap.scrollWidth - 2);
  }

  // The open row's account of the drivers: the five groups as bars, each with
  // the reason under it, then this season's money in a line.
  function whyHtml(t) {
    const dv = t.drv;
    if (!dv) return '';
    const teams = run.teams, n = teams.length, y0 = t.years[0];
    const avgY0 = k => teams.reduce((a, x) => a + (x.years[0][k] || 0), 0) / n;
    const sum0 = (y, ks) => ks.reduce((a, k) => a + (y[k] || 0), 0);
    const ord = r => r + (r % 100 >= 11 && r % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[r % 10] || 'th'));
    const mkt = y0.market == null ? null
      : `market ${y0.market.toFixed(2)}×, ${ord(1 + teams.filter(x => (x.years[0].market ?? 0) > y0.market).length)} of ${n}`;
    const amt = v => Math.round(v / 1e6) ? yen(v) : 'none';
    const vsAvg = ks => {
      const mine = sum0(y0, ks), avg = teams.reduce((a, x) => a + sum0(x.years[0], ks), 0) / n;
      return `${amt(mine)} this season, average ${amt(avg)}`;
    };
    // A figure over the projected seasons, "NB¥18M → NB¥69M → NB¥117M".
    const over = f => t.years.map(y => amt(f(y))).join(' → ');
    const avgOver = k => t.years.map((_, i) => amt(teams.reduce((a, x) => a + (x.years[i]?.[k] || 0), 0) / n)).join(' → ');
    const why = {
      fans: `${y0.proj_w.toFixed(0)} projected wins${mkt ? ', ' + mkt : ''}; ${vsAvg(['gate', 'concessions', 'merch'])}`,
      tv: `${mkt ? mkt + '; ' : ''}${vsAvg(['media'])}`,
      playoffs: `${prob(y0.playoffs)} playoff odds, ${prob(y0.title)} title odds; ${t.expected_titles.toFixed(1)} titles in its brand window, won or expected`,
      payroll: `${y0.payroll < avgY0('payroll') ? 'Lower' : 'Higher'} than average: ${over(y => y.payroll)} over three seasons; the average team pays ${avgOver('payroll')}`,
      tax: (t.years.some(y => y.tax > 0)
        ? `Pays ${over(y => y.tax)} over three seasons; the average team pays ${avgOver('tax')}`
        : `Pays none, and collects ${over(y => y.tax_share)} over three seasons as its share of the taxpayers' bills`)
        + ((t.value_parts.loss_floor || 0) > 50e6 ? '. Losses this deep stop counting in the sale price, which softens it' : ''),
    };
    const rows = DRIVERS.map(d => ({ ...d, v: dv[d.key] })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    const scale = Math.max(...rows.map(d => Math.abs(d.v)), 1);
    const avgValue = t.value - dv.total;
    const bars = rows.map(d => `<div class="fv-why-lab">${esc(d.label)}<small>${esc(why[d.key])}</small></div>
        <div class="fv-why-track" title="${esc(d.label)}: ${signedBig(d.v)} against the average franchise"><i class="${cls(d.v)}" style="width:${(Math.abs(d.v) / scale * 50).toFixed(1)}%"></i></div>
        <div class="fv-why-val ${cls(d.v)}">${signedBig(d.v)}</div>`).join('');

    // This season's money: in, out, and what decides the sign.
    const p0 = y0.profit, tax0 = y0.tax || 0;
    let season = `This season, projected: <b>${yen(y0.revenue)}</b> in, <b>${yen(y0.costs)}</b> out, <b class="${cls(p0)}">${signedYen(p0)}</b>.`;
    if (p0 < 0 && tax0 > -p0) season += ` The luxury tax (<b>${yen(tax0)}</b>) is the whole loss: without it, <b class="up">${signedYen(p0 + tax0)}</b>.`;
    else if (p0 < 0) season += ` Revenue is ${yen(Math.abs(y0.revenue - avgY0('revenue')))} ${y0.revenue < avgY0('revenue') ? 'below' : 'above'} average and payroll ${yen(Math.abs(y0.payroll - avgY0('payroll')))} ${y0.payroll < avgY0('payroll') ? 'below' : 'above'}.`;
    const path = t.years.map(y => y.profit);
    if (path.length > 1 && Math.abs(path[path.length - 1] - path[0]) >= 50e6) {
      const last = t.years[t.years.length - 1];
      season += ` Profit goes ${path.map(v => `<b class="${cls(v)}">${signedYen(v)}</b>`).join(' → ')} by ${esc(last.season)}`
        + (Math.abs(last.tax - tax0) >= 50e6 ? `, with the tax at ${yen(last.tax)}` : Math.abs(last.revenue - y0.revenue) >= 50e6 ? `, with revenue at ${yen(last.revenue)}` : '') + '.';
    }

    return `<div class="fv-why">
        <div class="fv-why-hd">Worth <b>${yen(t.value, 'B')}</b>, <b class="${cls(dv.total)}">${big(Math.abs(dv.total))} ${dv.total < 0 ? 'less' : 'more'}</b> than the average franchise (${yen(avgValue, 'B')}). Where the difference comes from:</div>
        <div class="fv-why-rows">${bars}</div>
        <div class="fv-why-note">Each line counts in the next three seasons' profit and again in the sale price after them, which is most of the value. So a payroll or tax bill counts twice.</div>
      </div>
      <div class="fv-sum">${season}</div>`;
  }

  function detail(t) {
    const yrs = t.years;
    const head = ['Season', 'Strength', 'Proj W', 'Playoffs', '2nd rd', 'Title', 'Stars', 'Market', 'Buzz',
                  'Gate', 'Playoff gate', 'Merch', 'Revenue', 'Payroll', 'Tax', 'Profit', 'PV in', 'PV out'];
    const body = yrs.map((y, k) => `<tr>
        <td>${y.season}${k === 0 ? ` <span class="muted">(${Math.round(t.season_left * 100)}% left)</span>` : ''}</td>
        <td class="mono">${y.strength ?? '—'}</td>
        <td class="mono">${y.proj_w.toFixed(1)}</td>
        <td class="mono">${prob(y.playoffs)}</td>
        <td class="mono">${prob(y.second_round)}</td>
        <td class="mono">${prob(y.title)}</td>
        <td class="mono">${y.stars}</td>
        <td class="mono">${y.market == null ? '—' : y.market.toFixed(2) + '×'}</td>
        <td class="mono">${y.buzz == null ? '—' : pct(y.buzz * 100, 0)}</td>
        <td class="mono">${yen(y.gate)}</td>
        <td class="mono">${yen(y.playoff_gate)}</td>
        <td class="mono">${yen(y.merch)}</td>
        <td class="mono">${yen(y.revenue)}</td>
        <td class="mono">${yen(y.payroll)}${y.players != null ? ` <span class="muted">(${y.players})</span>` : ''}</td>
        <td class="mono">${y.tax > 0 || !y.tax_share ? yen(y.tax) : `<span class="${cls(1)}" title="Tax payout">+${yen(y.tax_share)}</span>`}</td>
        <td class="mono ${cls(y.profit)}">${signedYen(y.profit)}</td>
        <td class="mono">${yen(y.pv_in)}</td>
        <td class="mono">${yen(y.pv_out)}</td>
      </tr>`).join('');
    const last = yrs[yrs.length - 1].season;
    const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'));
    const y0 = t.years[0];
    const tile = (label, value, c = '') => `<div class="ui-stat${c === 'up' ? ' ui-stat--good' : c === 'dn' ? ' ui-stat--bad' : ''}"><b>${value}</b><span>${label}</span></div>`;
    const keyStats = `<div class="ui-stats">
        ${tile('Price', 'NB¥' + t.mkt.toFixed(2))}
        ${tile('Value', yen(t.value, 'B'))}
        ${t.drv ? tile('vs avg', signedBig(t.drv.total), cls(t.drv.total)) : ''}
        ${tile('Revenue', yen(y0.revenue))}
        ${tile('Profit', signedYen(y0.profit), cls(y0.profit))}
      </div>`;
    const days = chartDays(t.team);
    const first = days.length ? px(days[0].teams[t.team]) : null;
    const now = days.length ? px(days[days.length - 1].teams[t.team]) : t.mkt;
    const since = first ? (now / first - 1) * 100 : null;
    const chartHtml = days.length >= 2 ? `
      <div class="fv-read">
        <span class="fv-read-val">NB¥${now.toFixed(2)}</span>
        <span class="fv-read-chg ${cls(since)}">${arrow(since)} ${pct(since)}</span>
        <span class="fv-read-sub">since ${esc(shortDate(days[0].date))} · hover a day to see why it moved</span>
      </div>
      <div class="fv-chart"><canvas id="fv-canvas" aria-label="${t.team} price by day"></canvas><div class="fv-tt" id="fv-tt" hidden></div></div>`
      : '<div class="muted" style="font-size:var(--text-xs)">The price chart appears once there are two days of history.</div>';
    const picks = (t.picks || []).filter(p => p.round === 1);
    const nm = p => esc(p.name ? nbnPlayerName(p.name) : p.slug);
    const faLine = yrs.slice(1).map(y => {
      // A projected move is a chance (the model's re-sign odds); older rows have none and read as certain.
      const odds = c => c != null && c < 0.995 ? `, ${Math.round(c * 100)}%` : '';
      const signs = (y.fa_signed || []).filter(p => p.chance == null || p.chance >= 0.2)
        .map(p => `${nm(p)} (${Math.round(p.ovr)} OVR, ${yen(p.salary)}, from ${esc(p.from)}${odds(p.chance)})`);
      const leaves = (y.walked || []).filter(p => p.ovr != null && p.ovr > run.league.replacement_ovr
          && (p.chance == null || p.chance >= 0.2))
        .map(p => `${nm(p)}${p.to ? ` to ${esc(p.to)}` : ''}${odds(p.chance)}`);
      if (!signs.length && !leaves.length) return '';
      return `${esc(y.season)}: ${signs.length ? `signs ${signs.join(', ')}` : ''}${signs.length && leaves.length ? '; ' : ''}${leaves.length ? `loses ${leaves.join(', ')}` : ''}.`;
    }).filter(Boolean);
    const faHtml = faLine.length ? `<div class="fv-sum">Projected free agency: ${faLine.join(' ')}</div>` : '';
    const pe = t.playoff_edge;
    const edgeLine = pe && pe.staff && pe.staff.length && Math.abs(pe.points) >= 0.05 ? `<div class="fv-sum">Playoff edge <b>${pe.points > 0 ? '+' : '−'}${Math.abs(pe.points).toFixed(1)} a game</b> in playoff series, from its staff's playoff record: ${pe.staff.map(s =>
        `${esc(s.name)} ${s.series ? `(${s.series} series, ${s.edge >= 0 ? '+' : '−'}${Math.abs(s.edge).toFixed(2)})` : '(no playoff series yet)'}`).join(', ')}.</div>` : '';
    const pickLine = picks.length ? `<div class="fv-sum">First-round picks in the next two drafts: ${picks.map(p =>
        `${p.year} ${p.orig === t.team ? 'own' : esc(p.orig)}${p.share < 1 ? ` (theirs ${Math.round(p.share * 100)}% of the time)` : ''}, projected ${ord(p.slot)}, about ${Math.round(p.ovr)} OVR`).join('; ')}.</div>` : '';
    const mp = t.mood_parts;
    const moodLine = mp ? `<div class="fv-sum">Mood <b>${pct((t.mood || 0) * 100)}</b> over fair value: ${MOOD_PARTS.map(([k, label]) => `${label} ${pct(mp[k] * 100)}`).join(', ')}${Math.abs(mp.news + mp.form + mp.streak + mp.glow - (t.mood || 0)) > 1e-4 ? ', capped' : ''}.</div>` : '';
    return chartHtml + keyStats + whyHtml(t) + `<details class="fv-more"><summary>Valuation detail</summary>` + moodLine + edgeLine + pickLine + faHtml + `<div class="fv-sum">
        Value <b>${yen(t.value, 'B')}</b> = PV of profit <b>${signedYen(t.pv_in - t.pv_out)}</b>
        + PV of a sale after ${last} <b>${yen(t.pv_sale, 'B')}</b>
        (sale price ${yen(t.sale, 'B')}, ${t.expected_titles.toFixed(2)} expected titles in its six-season brand window).
        ${t.book_value ? `The books have it at ${yen(t.book_value, 'B')}, so the market rates it ${(t.value / t.book_value).toFixed(2)}× its books.` : ''}
        ${(t.injuries || []).length ? `<br>${t.years[0].strength.toFixed(1) === t.strength_injured.toFixed(1) ? "Injuries don't move this season's strength" : `Injuries take this season's strength from ${t.years[0].strength.toFixed(1)} to ${t.strength_injured.toFixed(1)}`}: ${t.injuries.map(i => `${esc(i.name ? nbnPlayerName(i.name) : i.slug)} (${esc((i.status || '').toLowerCase())}, about ${i.games} of ${i.of} games left)`).join(', ')}.` : ''}
      </div>
      <div class="fv-scroll"><table class="fv-years"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>
      <div class="muted" style="font-size:var(--text-xs);margin-bottom:var(--space-3)">
        Strength is the minutes-weighted OVR of the top eight. Later seasons count only who is under contract, re-signed or signed in free agency, aged a year per season, each for the chance he is there; payroll shows how many players that adds up to.
        Everything is valued as of opening night, so this season counts whole: what has been played at what the books show, the rest projected.
      </div>
      </details>
      <div class="fv-sum"><a href="#books" data-tab-link="books">See ${esc(t.team)}'s books</a>, every season since 20-21, or <a href="#compare" data-compare="${t.team}">compare ${esc(t.team)} with another team</a>.</div>`;
  }

  function cssVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  // A canvas gradient needs a plain colour, not color-mix().
  function rgba(hex, a) {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
    if (!m) return 'transparent';
    const h = m[1].length === 3 ? m[1].replace(/./g, c => c + c) : m[1];
    return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
  }

  const px = x => x.market ?? x.price;
  const yenSh = v => (v > 0 ? '+' : v < 0 ? '−' : '') + 'NB¥' + Math.abs(v).toFixed(2);

  // Why one day's price moved, in NB¥ a share, adding up to the move.
  // price = fair value × (1 + mood), so the move is the fair value's change
  // at yesterday's mood, split into the three PV pieces, plus today's fair
  // value times the mood's change, split into its parts. Anything the parts
  // don't cover (the 10% mood cap) is its own line, "Mood: other".
  function moveParts(x, p) {
    const shares = run.league.shares;
    const m0 = px(p) / p.price - 1, m1 = px(x) / x.price - 1;
    const k = (1 + m0) / shares;
    const parts = [
      ['Revenue outlook', (x.pv_in - p.pv_in) * k],
      ['Costs', -(x.pv_out - p.pv_out) * k],
      ['Resale value', (x.pv_sale - p.pv_sale) * k],
    ];
    const fvRest = (x.price - p.price) * (1 + m0) - parts.reduce((a, q) => a + q[1], 0);
    if (Math.abs(fvRest) >= 0.005) parts.push(['Other', fvRest]);
    let moodSum = 0;
    if (x.mood_parts && p.mood_parts) {
      for (const [key, label] of MOOD_PARTS) {
        const v = x.price * (x.mood_parts[key] - p.mood_parts[key]);
        moodSum += v;
        parts.push([`Mood: ${label}`, v]);
      }
    }
    const moodRest = x.price * (m1 - m0) - moodSum;
    if (Math.abs(moodRest) >= 0.005) parts.push([x.mood_parts ? 'Mood: other' : 'Mood', moodRest]);
    return parts.filter(q => Math.abs(q[1]) >= 0.005).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  }

  function tooltipHtml(team, days, i) {
    const b = days[i], x = b.teams[team];
    const a = days[i - 1], p = a && a.teams[team];
    const price = px(x);
    const day = p ? (price / px(p) - 1) * 100 : null;
    const dayName = new Date(b.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    let h = `<div class="fv-tt-hd"><span>${esc(dayName)}</span><b>NB¥${price.toFixed(2)}</b>${day == null ? '' : `<span class="${cls(day)}">${arrow(day)} ${pct(day, 2)}</span>`}</div>`;
    const happened = (events[team] || {})[b.date];
    if (happened) h += `<div class="fv-tt-ev">${happened.map(esc).join('<br>')}</div>`;
    if (!p) return h + '<div class="fv-tt-note">Opening night</div>';
    const parts = moveParts(x, p);
    if (!parts.length) return h + `<div class="fv-tt-note">${happened ? 'No change in value' : 'No news, no change'}</div>`;
    const big = Math.max(...parts.map(q => Math.abs(q[1])));
    h += '<div class="fv-tt-why">' + parts.slice(0, 6).map(([label, v]) => `
      <span class="lbl">${esc(label)}</span>
      <span class="bar"><i class="${v > 0 ? 'up' : 'dn'}" style="width:${Math.max(4, Math.abs(v) / big * 100)}%"></i></span>
      <span class="val ${cls(v)}">${yenSh(v)}</span>`).join('') + '</div>';
    const dw = x.proj_w - p.proj_w;
    const extra = [Math.abs(dw) >= 0.1 ? `${dw > 0 ? '+' : ''}${dw.toFixed(1)} projected wins` : '',
                   x.payroll !== p.payroll ? `payroll ${signedYen(x.payroll - p.payroll)}` : ''].filter(Boolean);
    if (extra.length) h += `<div class="fv-tt-note">${extra.join(' · ')}</div>`;
    return h;
  }

  // A team's chart days stop at asOf, as Compare and the indexes do, so a day
  // the hourly run has priced before anyone played it isn't drawn.
  const chartDays = team => history.filter(d => d.teams[team] && (!asOf || d.date <= asOf));

  function drawChart(team) {
    const el = document.getElementById('fv-canvas');
    if (!el || typeof Chart === 'undefined') return;
    if (chart) chart.destroy();
    const days = chartDays(team);
    const prices = days.map(d => px(d.teams[team]));
    const up = prices[prices.length - 1] >= prices[0];
    const line = cssVar(up ? '--market-positive' : '--danger');
    const tt = document.getElementById('fv-tt');
    chart = new Chart(el, {
      type: 'line',
      data: {
        labels: days.map(d => shortDate(d.date)),
        datasets: [{
          data: prices, borderColor: line, borderWidth: 2, tension: 0.15,
          pointRadius: 0, pointHoverRadius: 4, pointHoverBackgroundColor: line,
          pointHoverBorderColor: cssVar('--bg-card'), pointHoverBorderWidth: 2,
          fill: 'start',
          backgroundColor: ({ chart: c }) => {
            const a = c.chartArea;
            if (!a) return 'transparent';
            const g = c.ctx.createLinearGradient(0, a.top, 0, a.bottom);
            g.addColorStop(0, rgba(line, 0.22));
            g.addColorStop(1, rgba(line, 0));
            return g;
          },
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        interaction: { mode: 'index', intersect: false, includeInvisible: true },
        plugins: {
          legend: { display: false },
          // The card is HTML beside the cursor: the reasons don't fit a canvas tooltip.
          tooltip: {
            enabled: false,
            external: ({ chart: c, tooltip: t }) => {
              if (!t.opacity || !t.dataPoints || !t.dataPoints.length) { tt.hidden = true; return; }
              const i = t.dataPoints[0].dataIndex;
              if (tt.dataset.i !== String(i)) { tt.innerHTML = tooltipHtml(team, days, i); tt.dataset.i = i; }
              tt.hidden = false;
              const a = c.chartArea, x = t.caretX;
              const w = tt.offsetWidth;
              tt.style.left = (x > (a.left + a.right) / 2 ? Math.max(0, x - w - 14) : Math.min(c.width - w, x + 14)) + 'px';
              tt.style.top = a.top + 'px';
            },
          },
        },
        scales: {
          x: { ticks: { color: cssVar('--text-dim'), maxTicksLimit: 6, maxRotation: 0, font: { size: 10 } }, grid: { display: false }, border: { display: false } },
          y: { position: 'right', ticks: { color: cssVar('--text-dim'), maxTicksLimit: 5, font: { size: 10 }, callback: v => 'NB¥' + Number(v).toFixed(Math.abs(v) < 20 ? 1 : 0) },
               grid: { color: cssVar('--border-subtle') }, border: { display: false } },
        },
      },
      plugins: [{
        id: 'fvCross',
        afterDatasetsDraw(c) {
          const act = c.getActiveElements()[0];
          if (!act) return;
          const { ctx, chartArea: a } = c;
          ctx.save();
          ctx.strokeStyle = cssVar('--text-muted');
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(act.element.x, a.top); ctx.lineTo(act.element.x, a.bottom); ctx.stroke();
          ctx.restore();
        },
      }],
    });
    el.addEventListener('mouseleave', () => { tt.hidden = true; });
  }

  // The mood's parts, in the order the tooltip and the detail list them.
  const MOOD_PARTS = [['news', 'news'], ['form', 'recent form'], ['streak', 'streak'], ['glow', "last season's finals"]];
  function renderHow() {
    const L = run.league;
    const rebuilt = history.filter(d => d.backfill).map(d => d.date);
    document.getElementById('how').innerHTML = `
      <p>Each franchise is priced as what its owner gets out of it: <b>profit</b> for this season and the next two, plus what the team would <b>sell for</b> at the end of the third. Both are discounted at ${(L.discount_rate * 100).toFixed(0)}% a season, back to opening night. The price is that value divided by ${(L.shares / 1e6).toFixed(0)}M shares.</p>
      <p><b>Revenue</b> uses the books' own formulas (the Books tab) (gate, playoff gate, merch, media, title bonus) on projected inputs: wins and playoff odds from the playoff odds simulator, and stars from the league's top 15 OVRs. This season's projection always gives the current roster at least half the weight, so a trade moves the price even late in the season.</p>
      <p><b>Market</b> is how much a city spends on its team, and it scales ticket prices, merchandise and local TV. It comes from the books, where winning grows it and losing shrinks it. Later seasons grow it from the simulated finish, so a playoff run is worth more than one season's revenue.</p>
      <p><b>Buzz</b> is a team's form over its last ten games: its margins, adjusted for how good each opponent is. It raises or cuts ticket prices and merchandise on top of the market. The rest of this season starts from today's buzz and settles at what the team's rating would sustain, so a hot streak pays now and a cold one costs now.</p>
      <p><b>Draft picks</b> count once the player is on the roster within the three projected seasons, so only the next two drafts matter. A pick's player is rated from where it is projected to land (a top pick is about 81 OVR, a late first about 70) and changes with age. Where a pick lands, and whose it is, come from a few hundred simulated draft orders (the 3-2-1 lottery drawn on each simulated season's standings and play-in, then everyone else worst first), each run through the same rules that settle the pick on draft night. So a top-4 protected pick on a playoff team counts as the other team's, and a swap counts by how often each side gets the better pick.</p>
      <p><b>Injuries</b> count against this season's strength. An Out player is missing until his expected return (the middle of 2K's estimate, from the report that set it), a Hurt one plays at his injured OVR, each for the share of the remaining games he misses.</p>
      <p><b>Ageing.</b> Players change with age the way NBN players have from one season to the next since 20-21: about +0.7 OVR a year up to 22, flat through the late 20s, about −0.5 a year in the early 30s and −1 past 34.</p>
      <p><b>Costs</b> are real money: contracts and dead cap, the ledger's tax, arena ops, and the cost of running the team, the same for everyone. The tax is paid out in equal shares to every team that paid none, as on the Books tab, so staying under it earns money too (the Tax column shows a payout with a +). In later seasons, each of a team's own free agents is re-signed with a chance, not a yes or no: it climbs with every OVR point, is higher when his hold is a good price for him and when the rest of the team is thin, falls the further he takes payroll past the second apron, and stops at the league hard cap. He counts for that share of himself, and the rest of him is in free agency. A later season's tax payout goes by the team's chance of staying under the tax line, since its payroll is only a projection.</p>
      <p><b>Free agency.</b> Everyone who leaves, across the league, is the free agent pool. Best first, each signs with whoever offers the most: cap room, else the mid-level exception the team's payroll allows. Between equal offers he picks the better team. His price is what this past summer's signings paid for his OVR (an 80 about NB¥11M, an 84 about NB¥18M, an 88 about NB¥30M), up to the max. He will take somewhat less rather than not sign, and he never goes back to the team that let him go. So cap room is worth something, but only when there is someone worth more than the mid-level to spend it on. Spots still empty are filled by a ${L.replacement_ovr} OVR player at ${yen(L.replacement_salary)}.</p>
      <p><b>Playoff edge.</b> Some front offices' teams do better in the playoffs than their regular season says they should, and keep doing it. Everyone on a team's staff (owner, GM or coach) carries a record from every playoff series they were on staff for: won or lost, against what the two teams' point differentials predicted. A short record counts for little; it grows with more series. A team's edge is the average of its current staff's, and it adds to the team in playoff series only, in every projected season. The best edge is about two points a game, which takes an even series to about 60%. Someone who changes teams takes their record along.</p>
      <p>The <b>sale price</b> is most of a franchise's value. ${Math.round((1 - L.sale_profit_weight) * 100)}% of it is the ledger's valuation (league multiple × average revenue over the projected seasons × title brand), and ${Math.round(L.sale_profit_weight * 100)}% prices the team's average projected profit instead, at a fixed multiple set so the average team sells for about the same. Every figure grows with the salary cap from 27-28, so revenue keeps pace with payroll. National TV is shared equally, as in the NBA, and every team pays the same to run itself, so a small market's profit is thin and swings hard. That share is how payroll reaches the sale: a team deep in the tax sells for less than one with the same crowds under the cap. A team losing money sells for less again, down to three quarters of what its revenue alone would fetch: a buyer would cut the payroll, not pay for the losses forever. The tax payout counts as profit here, not as revenue.</p>
      <p>Because every price is valued as of opening night, nothing drifts as the season goes by: a price moves only when something happens. At the start of a new season the valuation date moves a year on and every price steps up with it, so compare across seasons against the NBN 30. Hover a day on a team's chart to see what happened to it and which parts of the price moved. A day is the day its games were played: a box score posted the next morning moves its own day, not the next.</p>
      ${rebuilt.length ? `<p>The model started on 2026-10-24. Earlier days (${esc(rebuilt[0])} to ${esc(rebuilt[rebuilt.length - 1])}) were rebuilt afterwards from each day's games, with today's rosters and contracts. Nothing bigger than a depth signing changed in that window.</p>` : ''}
      <p><b>Price and fair value.</b> Fair value is what the franchise is worth, and it only moves when something happens. The price is what a share would trade at: fair value plus the market's mood, which is the market chasing what is recent. Every part of it comes from real results, nothing is random: <b>news</b> (a move in fair value, from a trade, an injury or a game, is overdone by 60% and given back over a few weeks), <b>form</b> (1% for each win in the last ten games above what the model expected going into them, up to 6%), a <b>streak</b> of four or more games (0.75% a game past three, up to 3%), and last season's finalists' <b>glow</b> (5% for the champion, 2% for the runner-up, gone by game 41). The whole mood is capped at 10% either way. So a day with no game and no news barely moves a price. Nothing here can be traded.</p>
      <p>The <b>NBN 30</b> is the average price of all 30 franchises, the league's index. The <b>Indexes</b> panel prices Wall Street's groups (each conference and division, Texas, California and the AA Group's teams) the way the NBN 30 is priced: each holds one share of each of its teams, so it moves with their combined value and a pricier team moves it more. Each starts at 100. Compare puts teams and indexes on one chart: the NBN 30 shares the price axis, and the other indexes, which start at 100, get their own axis on the left in NB¥ mode.</p>
      <p><b>What it adds to the value</b> splits each franchise's value against the average one's into five parts that add up to the difference: fans (tickets, concessions, merchandise), TV and sponsors, playoffs and titles, payroll, and the luxury tax. Each counts its line in the three seasons' profit and again in the sale price, so a cheap payroll shows green and a big tax bill shows red. Open a team for the reasons behind each.</p>
      <p><b>The columns</b></p>
      <dl class="fv-cols">${COLS.filter(c => c.tip).map(c => `<dt>${esc(c.label)}</dt><dd>${esc(c.tip)}</dd>`).join('')}</dl>
      <p class="muted">Model ${esc(run.model)}, computed ${esc(new Date(run.computed_at).toLocaleString())}.</p>`;
  }

  // Stock figures, from the run and the history: the NBN 30 (the average price,
  // one share of each team), each team's value drivers and its season range.
  let index = null;
  function stockStats() {
    const px = x => x.market ?? x.price;
    const days = history.filter(d => d.date < asOf).concat([{ date: asOf, teams: Object.fromEntries(run.teams.map(t => [t.team, { market: t.mkt }])) }]);
    const mean = d => { const v = Object.values(d.teams).map(px); return v.reduce((a, b) => a + b, 0) / v.length; };
    const level = days.map(mean);
    const prevAt = days.findIndex(d => d.date === prevDate);
    index = { level: level[level.length - 1], day: prevAt >= 0 ? (level[level.length - 1] / level[prevAt] - 1) * 100 : null };
    for (const t of run.teams) {
      const y = t.years[0];
      t.drv = drivers(t);
      const prices = days.map(d => d.teams[t.team] ? px(d.teams[t.team]) : null).filter(v => v != null);
      t.hi = Math.max(...prices); t.lo = Math.min(...prices);
    }
  }

  function renderChips() {
    document.getElementById('chips').innerHTML = `
      <span class="ui-chip ui-chip--warning">Shadow model · not tradable</span>
      <span class="ui-chip" title="Last priced ${esc(new Date(run.computed_at).toLocaleString())}">As of ${esc(shortDate(asOf))}${asOf === run.date ? `, ${esc(new Date(run.computed_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}` : ''}</span>
      ${index ? `<span class="ui-chip" title="The NBN 30: the average price of all 30 franchises">NBN 30 NB¥${index.level.toFixed(2)}${index.day == null ? '' : ` <span class="${cls(index.day)}">${arrow(index.day)} ${pct(index.day, 2)}</span>`}</span>` : ''}
      <a class="ui-chip" href="/invest/">Wall Street</a>`;
  }

  // What happened to each team each day, in words: its game, injury report
  // changes, and transactions. { ATL: { '2026-10-24': ['W by 8 v BOS', ...] } }
  async function loadEvents(games, since) {
    const get = u => fetch(u).then(x => x.ok ? x.json() : null).catch(() => null);
    const [injuries, ledger] = await Promise.all([
      get(`${API}/injuries/history?since=${encodeURIComponent(since)}`),
      get(`${API}/transactions?limit=300`),
    ]);
    const out = {};
    const add = (team, day, text) => {
      if (!team || !day || day < since || !text) return;
      ((out[team] ||= {})[day] ||= []).push(text);
    };
    for (const g of (games || [])) {
      if (g.gametype && g.gametype !== 'REG') continue;
      const diff = g.home_score - g.away_score;
      const res = n => n > 0 ? `W by ${n}` : `L by ${-n}`;
      add(g.home_team, g.date, `${res(diff)} v ${g.away_team}`);
      add(g.away_team, g.date, `${res(-diff)} @ ${g.home_team}`);
    }
    for (const e of [...(injuries || [])].reverse()) {
      const name = e.name || e.slug;
      if (e.kind === 'healed') add(e.team, e.date, `${name} back`);
      else if (e.after) add(e.team, e.date, `${name} ${/^out$/i.test(e.after.status || '') ? 'out' : 'hurt'}${e.after.duration ? ' ' + e.after.duration.toLowerCase() : ''}`);
    }
    const txns = ((ledger || {}).transactions || []).filter(t => !t.voided && (t.date || '') >= since);
    if (txns.length && window.FeedTypes) {
      const slugs = new Set();
      txns.forEach(t => {
        const d = t.details || {};
        if (d.player) slugs.add(d.player);
        (d.transfers || []).forEach(tr => (tr.assets || []).forEach(a => a.slug && slugs.add(a.slug)));
      });
      const bios = slugs.size ? (await get(`${API}/players?slugs=${encodeURIComponent([...slugs].join(','))}`)) || {} : {};
      const ctx = {
        esc: s => String(s ?? ''),
        name: slug => (bios[slug] || {}).name ? nbnPlayerName(bios[slug].name) : slug,
        team: abbr => abbr,
      };
      const text = html => { const el = document.createElement('div'); el.innerHTML = html; return el.textContent.trim(); };
      for (const t of [...txns].reverse()) {
        const h = FeedTypes.headline(t, ctx);
        if (!h) continue;
        const d = t.details || {};
        const teams = new Set([d.team, ...(Array.isArray(d.teams) ? d.teams : [])].filter(Boolean));
        teams.forEach(team => add(team, t.date, text(h.html)));
      }
    }
    return out;
  }

  let membersReady = Promise.resolve([]);
  async function init() {
    try {
      const [r, h] = await Promise.all([
        fetch(`${API}/fair-value`).then(x => x.ok ? x.json() : null),
        fetch(`${API}/fair-value/history`).then(x => x.ok ? x.json() : { days: [] }),
      ]);
      // Owner tenures, for the owners' index. Fetched now, used at the end.
      membersReady = fetch(`${API}/members/public`).then(x => x.ok ? x.json() : []).catch(() => []);
      const games = r ? await fetch(`${API}/boxscores/games?season=${encodeURIComponent(r.season)}`).then(x => x.ok ? x.json() : []).catch(() => []) : [];
      if (!r) {
        document.getElementById('tbody').innerHTML = `<tr><td class="ui-empty" colspan="14">No fair value has been computed yet. It runs hourly with the playoff odds.</td></tr>`;
        return;
      }
      run = r;
      history = h.days || [];
      if (history.length) events = await loadEvents(games, history[0].date);
      const played = (games || []).map(g => g.date).filter(d => d && d <= run.date).sort();
      const lastPlayed = played[played.length - 1];
      const newsToday = Object.values(events).some(byDay => byDay[run.date]);
      asOf = !newsToday && lastPlayed && history.some(d => d.date === lastPlayed) ? lastPlayed : run.date;
      const before = history.filter(d => d.date < asOf);
      const prevRow = before[before.length - 1];
      prevDate = prevRow ? prevRow.date : null;
      const openRow = history.find(d => d.season === run.season);
      const asOfRow = asOf === run.date ? null : history.find(d => d.date === asOf);
      for (const t of run.teams) {
        const a = asOfRow && asOfRow.teams[t.team];
        if (a) { t.price = a.price; t.market = a.market; }
        t.mkt = t.market ?? t.price;
        t.mcap = t.mkt * run.league.shares;
        const p = prevRow && prevRow.teams[t.team];
        const prev = p ? (p.market ?? p.price) : null;
        t.day = prev ? (t.mkt / prev - 1) * 100 : null;
        const o = openRow && openRow.teams[t.team];
        const open = o ? (o.market ?? o.price) : null;
        t.season = open ? (t.mkt / open - 1) * 100 : null;
      }
      stockStats();
      renderChips();
      renderHead();
      renderBody();
      renderHow();
      if (openTeam) drawChart(openTeam);
      const series = {};
      for (const day of history) {
        for (const [t, x] of Object.entries(day.teams)) (series[t] ||= []).push({ date: day.date, price: x.market ?? x.price });
      }
      FinHeatmap.mount(document.getElementById('market-map'), {
        end: asOf, series, notes: events,
        teams: run.teams.map(t => ({ team: t.team, mcap: t.mcap, price: t.mkt })),
        onPick: pickRow,
      });
      MarketSummary.mount(document.getElementById('market-summary'), { end: asOf, series, notes: events });
      const built = FinIndexes.build({ end: asOf, series, members: await membersReady });
      FinIndexes.mount(document.getElementById('indexes'), { end: asOf, series, notes: events, built, onPick: pickRow, onCompare: FinCompare.set });
      FinCompare.mount(document.getElementById('compare-wrap'), { teams: run.teams, history, events, indexes: built.rows, end: asOf, a: openTeam });
    } catch (e) {
      document.getElementById('tbody').innerHTML = `<tr><td class="ui-empty" colspan="14">Couldn't load the fair value.</td></tr>`;
    }
  }
  const SKELETON = `
    <p class="ui-subtitle fv-what">Estimated team value, not tradable. To buy shares in a team, go to <a href="/invest/">Wall Street</a>.</p>
        <div class="ui-header-actions fv-chips" id="chips"></div>
    <div id="market-map"></div>
    <div id="market-summary"></div>
    <div id="indexes"></div>
    <div class="fv-wrap"><div class="ui-table-wrap" id="wrap">
      <table class="ui-table ui-table--dense ui-table--sticky-first fv-table">
        <thead><tr id="thgroup"></tr><tr id="thead"></tr></thead>
        <tbody id="tbody"><tr><td class="ui-loading" colspan="14">Loading…</td></tr></tbody>
      </table>
    </div></div>
    <div id="compare-wrap"></div>
    <details class="fv-how">
      <summary>How the price is worked out</summary>
      <div class="ui-prose" id="how"></div>
    </details>`;

  // A tile on the market map opens that team's row and brings it into view.
  function pickRow(team) {
    if (openTeam !== team) { openTeam = team; onOpen(team); renderBody(); }
    const tr = document.querySelector(`#tbody tr.row[data-team="${team}"]`);
    if (tr) tr.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  let onOpen = () => {};
  function mount(root, opts = {}) {
    root.innerHTML = SKELETON;
    openTeam = opts.open || null;
    onOpen = opts.onOpen || onOpen;
    wrap = document.getElementById('wrap');
    wrap.addEventListener('scroll', fitDetail, { passive: true });
    window.addEventListener('resize', () => { fitDetail(); if (chart) chart.resize(); });
    document.getElementById('thead').addEventListener('click', e => {
      const th = e.target.closest('[data-sort]');
      if (!th) return;
      const k = th.dataset.sort;
      sortDir = sortKey === k ? -sortDir : (k === 'team' ? 1 : -1);
      sortKey = k;
      renderHead();
      renderBody();
    });
    document.getElementById('tbody').addEventListener('click', e => {
      const cmp = e.target.closest('[data-compare]');
      if (cmp) { e.preventDefault(); FinCompare.set(cmp.dataset.compare); return; }
      const tr = e.target.closest('tr.row');
      if (!tr) return;
      openTeam = openTeam === tr.dataset.team ? null : tr.dataset.team;
      onOpen(openTeam);
      renderBody();
    });
    init();
  }
  // Open one team's row (or close them all) without telling the page back.
  function open(team) {
    if (team === openTeam) return;
    openTeam = team || null;
    if (run) renderBody();
  }
  window.FinMarket = { mount, open };
})();
