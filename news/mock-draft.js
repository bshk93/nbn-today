// Mock drafts: what the editor (news/new) and the published board (news/view)
// share. Two things live here:
//
//   MockDraft.teamPanel(team, opts)  — the context a pick is made in: record,
//     next season's roster and contracts, payroll against the cap and aprons,
//     depth by position, this summer's free agents, what the pick costs, and
//     the team's other picks on the board. Live as of today, not frozen.
//   MockDraft.prospectDialog(opts)   — add a prospect to a draft class, or edit
//     one (POST / PATCH /api/prospects). Any signed-in member may; the API
//     only lets it touch undrafted prospects' scouting fields.
//
// Needs nbn-data.js (NBN), league-time.js, names.js and contract.js loaded
// first. Classic script; exposes window.MockDraft.
(function (global) {
  'use strict';
  const esc = NBN.esc;
  const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'];
  const TAG = { PLAYER_OPT: 'PO', TEAM_OPT: 'TO', NON_GTD: 'NG' };
  const dollars = s => parseInt(String(s ?? '').replace(/[$,]/g, ''), 10) || 0;
  const fmtM = v => (v < 0 ? '−' : '') + '$' + (Math.abs(v) / 1e6).toFixed(1) + 'M';
  const pad = n => String(n % 100).padStart(2, '0');

  // The season a draft's rookies play their first year in: the 2027 draft → 27-28.
  const seasonAfter = year => `${pad(year)}-${pad(year + 1)}`;

  // Same reading as the League Rosters page: the frozen position record first,
  // then the bio's list.
  function primaryPos(bio) {
    const rec = bio.position;
    if (rec && POSITIONS.includes(rec.primary)) return rec.primary;
    return (bio.pos || []).find(p => POSITIONS.includes(p)) || '';
  }

  function ageOn(dob, day) {
    if (!/^\d{4}-\d\d-\d\d$/.test(dob || '')) return null;
    const [y, m, d] = dob.split('-').map(Number);
    const [ty, tm, td] = day.split('-').map(Number);
    return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
  }

  // ── Data ────────────────────────────────────────────────────────────────
  // League-wide sources once per page; each team's roster and dead cap on
  // first open, so a reader who opens one panel fetches one team.
  const json = u => fetch(u).then(r => (r.ok ? r.json() : Promise.reject(new Error(`${u} ${r.status}`))));
  let league = null;
  function loadLeague() {
    if (!league) {
      league = Promise.all([
        json('/api/players'),
        json('/api/ovr/current').catch(() => ({})),
        json('/api/cap-levels').catch(() => ({})),
        json('/api/playoff-odds').catch(() => null),
        json('/api/rookie-scale').catch(() => ({})),
      ]).then(([bios, ovr, capLevels, odds, rookie]) => ({ bios, ovr, capLevels, odds, rookie }));
      league.catch(() => { league = null; });
    }
    return league;
  }
  const teamCache = {};
  function loadTeam(t) {
    if (!teamCache[t]) {
      teamCache[t] = Promise.all([
        fetch(`/data/${t.toLowerCase()}-roster.csv`).then(r => (r.ok ? r.text() : '')),
        fetch(`/api/deadcap/${t}`).then(r => (r.ok ? r.json() : [])).catch(() => []),
      ]).then(([csv, dead]) => ({ slugs: csv ? NBN.parseCSV(csv).map(r => r.SLUG).filter(Boolean) : [], dead }));
      teamCache[t].catch(() => { delete teamCache[t]; });
    }
    return teamCache[t];
  }

  // Year 1 of the § 7.1 scale for a first-round pick. A draft with no scale
  // set yet borrows the latest one before it, and says so.
  function rookieYear1(rookie, year, pick) {
    const years = Object.keys(rookie || {}).map(Number).filter(y => y <= year).sort((a, b) => b - a);
    if (!years.length) return null;
    const row = (rookie[years[0]] || [])[pick - 1];
    return row ? { amount: row[0], scaleYear: years[0] } : null;
  }

  // ── Team panel ──────────────────────────────────────────────────────────
  // opts: { year, pick (overall), round, board: [{pick, team, orig, prospect}] }
  async function teamPanel(team, opts) {
    const year = +opts.year || new Date().getFullYear();
    const S = seasonAfter(year);
    const [L, T] = await Promise.all([loadLeague(), loadTeam(team)]);
    const { bios, ovr, capLevels, odds, rookie } = L;
    const ageDay = `${year}-10-01`;

    const signed = [], leaving = [], rights = [];
    for (const slug of T.slugs) {
      const bio = bios[slug] || {};
      if (bio.type === 'dead') continue;
      const name = nbnPlayerName(bio.name || slug);
      const row = { slug, name, pos: primaryPos(bio), ovr: ovr[slug] || null, age: ageOn(bio.dob, ageDay), bio };
      if (bio.type === 'draft-rights') { rights.push(row); continue; }
      const sal = dollars((bio.salaries || {})[S]);
      const tag = (bio.cap_holds || {})[S] || '';
      if (tag === 'UFA' || tag === 'RFA' || !sal) { leaving.push({ ...row, tag: tag || 'UFA' }); continue; }
      signed.push({ ...row, sal, tag: TAG[tag] || '', twoWay: bio.type === 'two-way' });
    }
    signed.sort((a, b) => (b.ovr || 0) - (a.ovr || 0) || b.sal - a.sal);
    leaving.sort((a, b) => (b.ovr || 0) - (a.ovr || 0));

    const standard = signed.filter(p => !p.twoWay);
    const dead = (T.dead || []).reduce((a, r) => a + dollars(r[S]), 0);
    const payroll = standard.reduce((a, p) => a + p.sal, 0) + dead;
    const cl = capLevels[S] || {};
    const scale = +opts.round === 1 ? rookieYear1(rookie, year, +opts.pick) : null;

    // Record and outlook, off the same playoff-odds run the standings use.
    const teams = (odds && odds.teams) || [];
    const me = teams.find(o => o.team === team);
    const pct = o => (o.w + o.l ? o.w / (o.w + o.l) : 0.5);
    const confRank = me ? teams.filter(o => o.conf === me.conf).sort((a, b) => pct(b) - pct(a)).indexOf(me) + 1 : 0;
    const ord = n => n + ((n % 100 >= 11 && n % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'));

    const depth = POSITIONS.map(p => {
      const n = standard.filter(x => x.pos === p).length;
      return `<span class="mdx-pos${n === 0 ? ' mdx-pos--none' : ''}">${p} <b>${n}</b></span>`;
    }).join('');

    const room = cl.cap ? cl.cap - payroll : null;
    const line = (label, v) => (v ? `<span>${label} ${fmtM(v)}</span>` : '');
    const stats = `
      <div class="ui-stats ui-stats--sm mdx-stats">
        <div class="ui-stat"><b>${fmtM(payroll)}</b><span>${S} payroll</span><small>${standard.length} under contract${dead ? `, ${fmtM(dead)} dead` : ''}</small></div>
        ${room != null ? `<div class="ui-stat${room > 0 ? ' ui-stat--good' : ''}"><b>${fmtM(Math.abs(room))}</b><span>${room >= 0 ? 'Cap room' : 'Over the cap'}</span><small>cap ${fmtM(cl.cap)}</small></div>` : ''}
        ${cl.apron1 ? `<div class="ui-stat${payroll > cl.apron1 ? ' ui-stat--warn' : ''}"><b>${fmtM(cl.apron1 - payroll)}</b><span>To 1st apron</span><small>2nd apron ${fmtM(cl.apron2)}</small></div>` : ''}
        <div class="ui-stat"><b>${scale ? fmtM(scale.amount) : '—'}</b><span>This pick</span><small>${scale
          ? `Year 1 of the ${scale.scaleYear} rookie scale${scale.scaleYear !== year ? ` (${year}'s isn't set yet)` : ''}`
          : (+opts.round === 2 ? 'Second round: no scale' : 'No scale on file')}</small></div>
      </div>`;

    const rows = signed.map(p => `<tr>
        <td><a href="/players/?p=${esc(p.slug)}">${esc(p.name)}</a>${p.twoWay ? ' <span class="mdx-tag">TW</span>' : ''}</td>
        <td>${esc(p.pos)}</td><td class="num">${p.age ?? ''}</td><td class="num">${p.ovr ?? ''}</td>
        <td class="num">${fmtM(p.sal)}${p.tag ? ` <span class="mdx-tag">${p.tag}</span>` : ''}</td>
        <td class="mdx-deal">${esc(summarizeContract(p.bio, S))}</td>
      </tr>`).join('');

    const others = (opts.board || []).filter(p => p.team === team && +p.pick !== +opts.pick);
    const fa = leaving.map(p => `${esc(p.name)} <span class="mdx-dim">${esc(p.pos)}${p.ovr ? ' ' + p.ovr : ''} · ${p.tag}</span>`).join(', ');

    return `<div class="mdx">
      <div class="mdx-head">
        <span>${me ? `<b>${me.w}-${me.l}</b>, ${ord(confRank)} in the ${esc(me.conf)} · ${Math.round(me.proj_w)} projected wins · ${me.playoffs < 0.005 && me.playoffs > 0 ? '<1' : Math.round(me.playoffs * 100)}% playoff odds` : ''}</span>
        <span class="mdx-links"><a href="/teams/${team}/">Team page</a> · <a href="/teams/rosters/#${team.toLowerCase()}">Rosters</a></span>
      </div>
      ${stats}
      <div class="mdx-label">${S} roster, before the draft <span class="mdx-depth">${depth}</span></div>
      ${rows ? `<div class="mdx-scroll"><table class="mdx-table">
        <thead><tr><th>Player</th><th>Pos</th><th class="num">Age</th><th class="num">OVR</th><th class="num">${S}</th><th>Contract from ${S}</th></tr></thead>
        <tbody>${rows}</tbody></table></div>` : '<p class="mdx-dim">Nobody under contract yet.</p>'}
      ${fa ? `<div class="mdx-label">Free agents this summer</div><p class="mdx-list">${fa}</p>` : ''}
      ${rights.length ? `<div class="mdx-label">Unsigned draft rights</div><p class="mdx-list">${rights.map(p => esc(p.name)).join(', ')}</p>` : ''}
      ${others.length ? `<div class="mdx-label">Their other picks in this mock</div><p class="mdx-list">${others.map(p =>
        `#${p.pick}${p.prospect ? ' ' + esc(p.prospect) : ''}`).join(', ')}</p>` : ''}
      <p class="mdx-foot">As of today. Ages on October 1, ${year}. Payroll counts option years and leaves out two-way deals and free-agent holds.</p>
    </div>`;
  }

  // ── Prospects ───────────────────────────────────────────────────────────
  const prospectCache = {};
  function prospects(year, fresh) {
    if (fresh || !prospectCache[year]) {
      prospectCache[year] = json(`/api/prospects?year=${encodeURIComponent(year)}`).then(d => d.prospects || []);
      prospectCache[year].catch(() => { delete prospectCache[year]; });
    }
    return prospectCache[year];
  }

  // The bio's "LAST, FIRST" back into the two boxes the form has.
  function splitName(card) {
    const parts = String(card.name || '').trim().split(/\s+/);
    return { first: parts.slice(0, -1).join(' ') || parts[0] || '', last: parts.length > 1 ? parts[parts.length - 1] : '' };
  }

  // Resolves to the saved prospect card, or null if cancelled.
  // opts: { year, prospect (a card, to edit), name (a typed name, to prefill) }
  function prospectDialog(opts) {
    const editing = opts.prospect || null;
    const pre = editing ? splitName(editing) : (() => {
      const parts = String(opts.name || '').trim().split(/\s+/).filter(Boolean);
      return { first: parts.slice(0, -1).join(' ') || '', last: parts.length > 1 ? parts[parts.length - 1] : parts[0] || '' };
    })();
    const v = editing || {};
    const posOpts = sel => '<option value="">—</option>' + POSITIONS.map(p => `<option${p === sel ? ' selected' : ''}>${p}</option>`).join('');
    const dlg = document.createElement('dialog');
    dlg.className = 'mdx-dialog';
    dlg.innerHTML = `<form method="dialog">
      <h3>${editing ? 'Edit prospect' : `Add a prospect to the ${esc(opts.year)} class`}</h3>
      <div class="mdx-form">
        <label>First name<input name="first" required maxlength="40" value="${esc(pre.first)}"></label>
        <label>Last name<input name="last" required maxlength="40" value="${esc(pre.last)}"></label>
        <label>Position<select name="pos1">${posOpts((v.pos || [])[0])}</select></label>
        <label>Second position<select name="pos2">${posOpts((v.pos || [])[1])}</select></label>
        <label>School or club<input name="college" maxlength="80" value="${esc(v.college || '')}"></label>
        <label>Country<input name="country" maxlength="60" value="${esc(v.country || '')}"></label>
        <label>Born<input name="dob" type="date" value="${esc(v.dob || '')}"></label>
        <label>Height<input name="height" maxlength="12" placeholder="6'8&quot;" value="${esc(v.height || '')}"></label>
        <label>Weight (lb)<input name="weight" type="number" min="100" max="400" value="${esc(v.weight ?? '')}"></label>
        <label>Wingspan<input name="wingspan" maxlength="12" placeholder="7'0&quot;" value="${esc(v.wingspan || '')}"></label>
        <label class="mdx-wide">Photo link<input name="photo_url" maxlength="500" placeholder="https://…" value="${esc(v.photo_url || '')}"></label>
      </div>
      <p class="mdx-dim">${editing ? '' : 'This makes a player profile in the draft class, so it shows up for every mock and on the draft board. '}Anyone signed in can fix a prospect's details until he is drafted.</p>
      <p class="mdx-err" hidden></p>
      <div class="mdx-actions">
        <button type="button" class="btn-secondary" value="cancel">Cancel</button>
        <button type="submit" class="btn-primary">${editing ? 'Save' : 'Add prospect'}</button>
      </div>
    </form>`;
    document.body.appendChild(dlg);
    return new Promise(resolve => {
      const form = dlg.querySelector('form'), err = dlg.querySelector('.mdx-err');
      const done = val => { dlg.close(); dlg.remove(); resolve(val); };
      dlg.querySelector('[value="cancel"]').onclick = () => done(null);
      dlg.addEventListener('cancel', e => { e.preventDefault(); done(null); });
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(form));
        const body = {
          first: f.first.trim(), last: f.last.trim(),
          pos: [f.pos1, f.pos2].filter((p, i, a) => p && a.indexOf(p) === i),
          college: f.college, country: f.country, dob: f.dob, height: f.height, wingspan: f.wingspan,
          photo_url: f.photo_url.trim(),
        };
        if (f.weight) body.weight = +f.weight;
        if (!editing) body.draft_year = +opts.year;
        const token = localStorage.getItem('nbn_token');
        try {
          const r = await fetch(editing ? `/api/prospects/${encodeURIComponent(editing.slug)}` : '/api/prospects', {
            method: editing ? 'PATCH' : 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify(body),
          });
          const out = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(typeof out.detail === 'string' ? out.detail : 'Could not save the prospect.');
          delete prospectCache[opts.year];
          done(out);
        } catch (ex) { err.textContent = ex.message; err.hidden = false; }
      });
      dlg.showModal();
    });
  }

  // ── Styles ──────────────────────────────────────────────────────────────
  const css = document.createElement('style');
  css.textContent = `
    .mdx { font-size: var(--text-sm); padding: 0.75rem 0 0.25rem; }
    .mdx-head { display: flex; flex-wrap: wrap; gap: 0.3rem 1rem; justify-content: space-between; color: var(--text-secondary); margin-bottom: 0.6rem; }
    .mdx-head b { color: var(--text-primary); }
    .mdx-links a, .mdx a { color: var(--link); text-decoration: none; }
    .mdx a:hover { text-decoration: underline; }
    .mdx-stats { margin-bottom: 0.7rem; }
    .mdx-label { font-family: var(--font-display); font-weight: 600; font-size: var(--text-xs); letter-spacing: 0.04em; text-transform: uppercase;
                 color: var(--text-secondary); margin: 0.8rem 0 0.35rem; display: flex; flex-wrap: wrap; gap: 0.3rem 0.8rem; align-items: baseline; }
    .mdx-depth { display: inline-flex; gap: 0.55rem; text-transform: none; letter-spacing: 0; font-family: inherit; font-weight: 400; color: var(--text-muted); }
    .mdx-pos b { color: var(--text-primary); }
    .mdx-pos--none, .mdx-pos--none b { color: var(--danger); }
    .mdx-scroll { overflow-x: auto; }
    .mdx-table { width: 100%; border-collapse: collapse; font-size: var(--text-xs); }
    .mdx-table th { text-align: left; font-weight: 600; color: var(--text-muted); padding: 0.3rem 0.45rem; border-bottom: 1px solid var(--border); white-space: nowrap; }
    .mdx-table td { padding: 0.3rem 0.45rem; border-bottom: 1px solid var(--bg-card); white-space: nowrap; }
    .mdx-table .num { text-align: right; font-variant-numeric: tabular-nums; }
    .mdx-deal { color: var(--text-muted); }
    .mdx-tag { font-size: var(--text-xs); font-weight: 700; color: var(--text-muted); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 0 0.2rem; }
    .mdx-list { margin: 0; line-height: 1.6; color: var(--text-secondary); }
    .mdx-dim { color: var(--text-dim); }
    .mdx-foot { margin: 0.7rem 0 0; font-size: var(--text-xs); color: var(--text-dim); }
    .mdx-dialog { border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-page); color: var(--text-primary);
                  width: min(34rem, calc(100vw - 32px)); padding: 1.1rem 1.2rem; }
    .mdx-dialog::backdrop { background: rgb(0 0 0 / 0.5); }
    .mdx-dialog h3 { margin: 0 0 0.8rem; font-size: var(--text-lg); }
    .mdx-form { display: grid; grid-template-columns: 1fr 1fr; gap: 0.55rem 0.8rem; }
    .mdx-form label { display: flex; flex-direction: column; gap: 0.2rem; font-size: var(--text-xs); color: var(--text-muted); }
    .mdx-form .mdx-wide { grid-column: 1 / -1; }
    .mdx-form input, .mdx-form select { background: var(--bg-card); border: 1px solid var(--border); color: var(--text-primary); border-radius: var(--radius-sm);
                                        padding: 0.45rem 0.6rem; font-size: var(--text-sm); font-family: inherit; }
    .mdx-dialog p { font-size: var(--text-xs); margin: 0.8rem 0 0; }
    .mdx-err { color: var(--danger); }
    .mdx-actions { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 1rem; }
    @media (max-width: 480px) { .mdx-form { grid-template-columns: 1fr; } }
  `;
  document.head.appendChild(css);

  global.MockDraft = { teamPanel, prospects, prospectDialog, seasonAfter, loadLeague };
})(window);
