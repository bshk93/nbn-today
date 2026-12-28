// A hub page: a ruled directory, one row per page in a NAV_SECTIONS section
// that has a `hub` (nav.js), so the sidebar's one row and this page are drawn
// from the same list. A row is the page's name, its `desc`, and where there is
// a cheap public answer, what is on it right now (FACTS).
// The page is a shell holding <div class="ui-hub"></div>; load this after nav.js.
// Role-gated pages stay hidden until this member is known to qualify, as in
// the sidebar.
(function () {
  const el = document.querySelector('.ui-hub');
  if (!el || typeof NAV_SECTIONS === 'undefined') return;
  const here = _normPath(location.pathname);
  const sec = NAV_SECTIONS.find(s => s.hub && _normPath(s.hub) === here);
  if (!sec) return;

  const cache = {};
  const get = url => cache[url] || (cache[url] = fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }));
  const name = raw => (typeof nbnPlayerName === 'function' ? nbnPlayerName(raw) : raw);
  const day = iso => new Date(iso.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  // href → [figure, what it is], or null for nothing to say. Small public
  // endpoints only: /api/news and /api/schedule are hundreds of KB, too much
  // for one line here.
  const FACTS = {
    '/perry/': async () => { const d = await get('/api/perry/today'); return [d.teams.length, 'teams to pick from today']; },
    '/poeltl/': async () => { const [d] = await get('/api/poeltl/history'); return [name(d.answer_name), 'last answer']; },
    '/trivia': async () => { const [d] = await get('/api/trivia/scores'); return [d.score, `high score, ${d.name}`]; },
    '/tetris/': async () => { const [d] = (await get('/api/tetris/leaderboard')).leaderboard; return [d.score.toLocaleString('en-US'), `high score, ${d.member}`]; },
    '/nbntv-classics': async () => {
      const d = await get('/api/game-highs?type=po&stat=GMSC&limit=1');
      const c = d.categories.find(x => x.key === 'GMSC'), r = c && c.rows[0];
      return r && [Number(r.value).toFixed(1), `best game score, ${name(r.player)}`];
    },
    '/nbnfl/': async () => {
      const all = await get('/api/nbnfl/games');
      const season = Math.max(...all.map(g => g.season));
      const rec = { W: 0, L: 0, T: 0 };
      all.filter(g => g.season === season).forEach(g => {
        const d = (g.home_score - g.away_score) * (g.home === 'CIN' ? 1 : -1);
        rec[d > 0 ? 'W' : d < 0 ? 'L' : 'T']++;
      });
      return [`${rec.W}–${rec.L}${rec.T ? `–${rec.T}` : ''}`, `Bengals, ${season}`];
    },
    '/members/': async () => [(await get('/api/members/public')).filter(m => m.tenures.some(t => !t.end)).length, 'on a team now'],
    '/join/': async () => {
      const owned = new Set((await get('/api/members/public')).flatMap(m => m.tenures)
        .filter(t => !t.end && t.position === 'owner').map(t => t.team));
      const open = 30 - owned.size;
      return open > 0 && [open, open === 1 ? 'team without an owner' : 'teams without an owner'];
    },
    '/cap-settings/': async () => {
      const [levels, year] = await Promise.all([get('/api/cap-levels'), get('/api/league-year')]);
      const c = levels[year.current_season];
      return c && c.cap && [`$${(c.cap / 1e6).toFixed(1)}M`, `cap, ${year.current_season}`];
    },
    '/proposals/': async () => {
      const n = (await get('/api/proposals')).proposals.filter(p => ['submitted', 'voting'].includes(p.status) && !p.outcome).length;
      return [n, n === 1 ? 'proposal open' : 'proposals open'];
    },
    '/suggestions/': async () => { const n = (await get('/api/suggestions')).filter(s => s.status === 'open').length; return [n, 'open']; },
    '/memos/': async () => {
      await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/memos/memos.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
      const m = window.MEMOS[0];
      return [m.number, `latest, ${day(m.date)}`];
    },
  };

  const gated = [];
  for (const p of sec.items) {
    if (p.searchOnly) continue;
    const a = document.createElement('a');
    a.className = 'ui-hub-row';
    a.href = p.href;
    if (!p.href.startsWith('/')) { a.target = '_blank'; a.rel = 'noopener'; }
    a.innerHTML = '<span class="ui-hub-title"></span><span class="ui-hub-desc"></span><span class="ui-hub-fact"></span>';
    a.querySelector('.ui-hub-title').textContent = p.title;
    a.querySelector('.ui-hub-desc').textContent = p.desc || '';
    if (p.roles) { a.hidden = true; gated.push([a, p]); }
    el.appendChild(a);
    if (FACTS[p.href]) {
      // A fact that can't load leaves its row as name and description.
      FACTS[p.href]().then(f => {
        if (!f) return;
        const b = document.createElement('b'), s = document.createElement('small');
        b.textContent = f[0]; s.textContent = f[1];
        a.querySelector('.ui-hub-fact').append(b, s);
      }).catch(() => {});
    }
  }
  if (gated.length) {
    _myRoles().then(roles => gated.forEach(([a, p]) => { a.hidden = !_qualifies(p, roles); }));
  }
})();
