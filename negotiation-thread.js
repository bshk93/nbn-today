// Negotiation threads: one chat per FA offer, extension proposal and proposed
// trade (docs/negotiation-threads-spec.md). Loaded by /free-agency,
// /extensions, /committees/pdc and /trades/view.
//
//   NegotiationThread.open(kind, id)        the thread window ('offer' | 'extension')
//   NegotiationThread.mount(el, kind, id, opts)   the thread in the page ('trade')
//   NegotiationThread.mountList(el, opts)   the Negotiations list a member is party to
//   NegotiationThread.button(kind, id)      a "Thread" button for an offer card
//   NegotiationThread.autoOpen()            opens ?thread=kind:id, the inbox link
//
// What a reader may see is the API's call (`routers/negotiation.py`): a
// stranger gets a 404 and the window says so. Nothing is hidden here.
(function () {
  const ROLE_LABEL = { agent: 'Agent', committee: 'Committee', head: 'Head' };
  const POLL_MS = 20000;
  let MINE = null;          // last GET /api/fa/threads/mine, for the dots
  const listeners = [];     // mounted lists, redrawn when a thread closes

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // Same as the pages' own helper: the session cookie covers /api/fa/*, and a
  // stored token wins where there is one.
  async function api(path, opts) {
    const o = Object.assign({ credentials: 'same-origin' }, opts || {});
    o.headers = Object.assign({}, o.headers || {});
    let t = null;
    try { t = localStorage.getItem('nbn_token'); } catch {}
    if (t) o.headers.Authorization = 'Bearer ' + t;
    if (o.body && typeof o.body !== 'string') {
      o.headers['Content-Type'] = 'application/json';
      o.body = JSON.stringify(o.body);
    }
    const res = await fetch('/api' + path, o);
    let data = null;
    try { data = await res.json(); } catch {}
    if (!res.ok) {
      const d = data && data.detail;
      const err = new Error((d && (d.detail || (typeof d === 'string' ? d : null))) || res.statusText);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function when(ts) {
    const d = new Date(ts);
    if (isNaN(d)) return '';
    return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  function money(s) {
    const n = Number(String(s || '').replace(/[$,\s]/g, ''));
    if (!n) return '—';
    return '$' + (n / 1e6).toFixed(n >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M';
  }

  // One line per contract: the shorthand when contract.js is on the page,
  // then each year. A trailing UFA/RFA year is the hold, not a contract year.
  function termsLine(terms, prev) {
    if (!terms) return null;
    const sal = terms.salaries || {}, caps = terms.cap_holds || {};
    const years = Object.keys(sal).filter(y => /^\d{2}-\d{2}$/.test(y) && sal[y]).sort();
    const box = el('div', 'nt-terms');
    if (typeof summarizeContract === 'function') {
      try { box.appendChild(el('b', null, summarizeContract(terms))); } catch {}
    }
    const psal = prev ? (prev.salaries || {}) : null;
    const pcaps = prev ? (prev.cap_holds || {}) : {};
    const short = t => t === 'PLAYER_OPT' ? 'PO' : t === 'TEAM_OPT' ? 'TO' : t === 'NON_GTD' ? 'NG' : t;
    years.forEach(y => {
      const tag = caps[y];
      if (tag === 'UFA' || tag === 'RFA') return;
      const part = el('span', 'nt-year');
      part.appendChild(el('span', 'nt-yr', y));
      const changed = psal && psal[y] !== sal[y];
      if (changed && psal[y]) part.appendChild(el('s', null, money(psal[y])));
      const now = el('span', changed ? 'nt-changed' : null, money(sal[y]));
      part.appendChild(now);
      // An option or guarantee that came off since the last version is shown
      // struck through, so "drop the option" reads as done.
      const ptag = psal ? pcaps[y] : undefined;
      if (ptag && ptag !== tag && ptag !== 'UFA' && ptag !== 'RFA') part.appendChild(el('s', 'nt-tag', short(ptag)));
      if (tag) part.appendChild(el('span', 'nt-tag' + (psal && ptag !== tag ? ' nt-changed' : ''), short(tag)));
      box.appendChild(part);
    });
    if (psal) Object.keys(psal).filter(y => !sal[y] && /^\d{2}-\d{2}$/.test(y)).sort().forEach(y => {
      const part = el('span', 'nt-year');
      part.appendChild(el('span', 'nt-yr', y));
      part.appendChild(el('s', null, money(psal[y])));
      box.appendChild(part);
    });
    return box;
  }

  function roleChip(item, thread) {
    const role = item.role;
    if (!role) return null;
    if (role === 'team') {
      // A trade has several teams, so its messages carry their own.
      const chips = document.createDocumentFragment();
      (item.teams || [thread.team]).forEach(team => {
        const c = el('span', 'ui-chip ui-chip--sm ui-chip--team', team);
        c.dataset.team = team;
        chips.appendChild(c);
      });
      return chips;
    }
    return el('span', 'ui-chip ui-chip--sm' + (role === 'head' ? ' ui-chip--accent' : ''), ROLE_LABEL[role] || role);
  }

  // A trade's terms: the deal as first proposed, then what each counter moved.
  function dealLines(item) {
    if (!item.deal) return null;
    const box = el('div', 'nt-deal');
    if (item.changes) item.changes.forEach(c =>
      box.appendChild(el('div', c.sign === '-' ? 'nt-out' : c.sign === '+' ? 'nt-in' : null,
        (c.sign === '-' ? 'Out: ' : c.sign === '+' ? 'In: ' : '') + c.text)));
    else item.deal.forEach(line => box.appendChild(el('div', null, line)));
    return box;
  }

  // ── the window ──────────────────────────────────────────────────────────────

  async function open(kind, id) {
    document.querySelectorAll('.nt-scrim').forEach(s => s.remove());
    const scrim = el('div', 'nt-scrim');
    const panel = el('div', 'nt-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    scrim.appendChild(panel);
    document.body.appendChild(scrim);

    const url = new URL(location.href);
    url.searchParams.set('thread', kind + ':' + id);
    history.replaceState(history.state, '', url);

    const close = () => {
      view.stop();
      scrim.remove();
      document.removeEventListener('keydown', onKey);
      const u = new URL(location.href);
      u.searchParams.delete('thread');
      history.replaceState(history.state, '', u);
      refreshLists();
    };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    scrim.addEventListener('click', e => { if (e.target === scrim) close(); });

    const view = threadView(panel, kind, id, { close });
    await view.reload();
  }

  // The thread as a section of the page, for a member who is in it. Answers
  // null, and leaves the host hidden, for anyone who isn't. `opts.onEvent`
  // runs when something other than a message arrives.
  async function mount(host, kind, id, opts) {
    const view = threadView(host, kind, id, { onEvent: (opts || {}).onEvent });
    host.classList.add('nt-inline');
    const ok = await view.reload();
    host.hidden = ok === false;   // null is a failed load, which says so
    if (!ok) { view.stop(); return null; }
    return view;
  }

  // Draws one thread into `panel` and keeps it fresh. With `close` it is the
  // window; without, a section of the page.
  function threadView(panel, kind, id, { close, onEvent }) {
    let thread = null, firstUnreadAt = undefined, draft = '', events = null;
    const inline = !close;

    panel.appendChild(el('div', 'ui-loading', 'Loading the thread'));

    async function load() {
      try {
        const t = await api(`/fa/threads/${kind}/${id}`);
        const grew = !thread || t.items.length !== thread.items.length;
        const n = t.items.filter(i => i.type !== 'message').length;
        const moved = events !== null && n !== events;
        events = n;
        if (firstUnreadAt === undefined) firstUnreadAt = t.last_read;
        thread = t;
        if (grew) draw();
        if (t.my_role && t.unread) api(`/fa/threads/${kind}/${id}/read`, { method: 'POST' }).catch(() => {});
        if (moved && onEvent) onEvent();
        return true;
      } catch (e) {
        // A dropped poll leaves an open thread as it was, draft and all.
        if (thread && e.status !== 404) return true;
        stop();
        panel.innerHTML = '';
        panel.appendChild(header(null));
        panel.appendChild(el('div', 'ui-empty', e.status === 404
          ? 'This thread doesn’t exist, or you aren’t one of its parties. Sign in if you are.'
          : 'Couldn’t load the thread: ' + e.message));
        return e.status === 404 ? false : null;
      }
    }

    function header(t) {
      const h = el('div', 'nt-head');
      if (inline) {
        h.appendChild(el('h2', 'ui-section-title', 'Negotiation'));
        return h;
      }
      const title = el('div', 'nt-title');
      title.appendChild(el('h3', null, t ? t.title : 'Negotiation'));
      if (t) {
        const meta = el('div', 'nt-meta');
        meta.appendChild(el('span', 'ui-chip ui-chip--sm ' + statusTone(t.status), statusWord(t.status)));
        if (kind !== 'trade') meta.appendChild(el('span', null, t.agent ? 'Agent: ' + t.agent : 'No agent yet'));
        if (t.published) meta.appendChild(el('span', 'ui-chip ui-chip--sm', 'Published'));
        title.appendChild(meta);
      }
      h.appendChild(title);
      // An icon, not the word "Close": beside a negotiation's title the word
      // read as closing the deal itself (2026-12-21).
      const x = el('button', 'ui-btn ui-btn--ghost ui-btn--sm');
      x.innerHTML = '<i class="ui-icon ui-icon--x" aria-hidden="true"></i>';
      x.setAttribute('aria-label', 'Close this window');
      x.title = 'Close this window (the negotiation stays as it is)';
      x.addEventListener('click', close);
      h.appendChild(x);
      return h;
    }

    function draw() {
      const t = thread;
      const keepScroll = panel.querySelector('.nt-items');
      const atBottom = !keepScroll || keepScroll.scrollHeight - keepScroll.scrollTop - keepScroll.clientHeight < 40;
      const ta = panel.querySelector('textarea');
      const typing = !!ta && document.activeElement === ta;
      const caret = typing ? [ta.selectionStart, ta.selectionEnd] : null;
      if (ta) draft = ta.value;
      panel.innerHTML = '';
      panel.appendChild(header(t));

      const list = el('div', 'nt-items');
      let lastTerms = null, marked = false;
      t.items.forEach(item => {
        if (!marked && firstUnreadAt && item.at > firstUnreadAt && item.by !== MEname()) {
          list.appendChild(el('div', 'nt-new', 'New'));
          marked = true;
        }
        list.appendChild(itemRow(item, t, lastTerms));
        if (item.terms) lastTerms = item.terms;
      });
      if (!t.items.length) list.appendChild(el('div', 'ui-empty', 'Nothing here yet.'));
      panel.appendChild(list);

      if (t.can_post) {
        const form = el('form', 'nt-compose');
        const box = el('textarea', 'ui-textarea');
        box.rows = 3;
        box.maxLength = 2000;
        box.placeholder = kind === 'trade' ? 'Write to ' + others(t) + '.' + (t.status === 'awaiting_consent' ? ' Terms change only by a counter.' : '')
          : 'Write to the ' + (t.my_role === 'team' ? 'agent and committee' : 'team') + '. Terms change only by resubmitting.';
        box.value = draft;
        box.addEventListener('keydown', e => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); }
        });
        const send = el('button', 'ui-btn ui-btn--primary', 'Send');
        send.type = 'submit';
        const err = el('div', 'nt-err');
        form.appendChild(box);
        const row = el('div', 'nt-compose-row');
        row.appendChild(el('span', 'nt-hint', kind === 'trade' ? 'Only the teams in this trade can read this. The TRC can’t.' : 'Everyone in this negotiation reads it.'));
        row.appendChild(send);
        form.appendChild(row);
        form.appendChild(err);
        form.addEventListener('submit', async e => {
          e.preventDefault();
          const text = box.value.trim();
          if (!text) return;
          send.disabled = true;
          err.textContent = '';
          try {
            await api(`/fa/threads/${kind}/${id}/messages`, { method: 'POST', body: { text } });
            draft = '';
            box.value = '';
            firstUnreadAt = null;
            thread = null;
            sent = true;
            await load();
          } catch (ex) {
            err.textContent = ex.message;
          } finally {
            send.disabled = false;
          }
        });
        panel.appendChild(form);
      } else {
        panel.appendChild(el('div', 'nt-closed', t.my_role
          ? (kind === 'trade' ? 'This trade is decided, so the chat is closed.' : 'This negotiation is over, so the thread is closed.')
          : 'Published by the head after the decision.'));
      }

      if (t.can_publish) {
        const pub = el('button', 'ui-btn ui-btn--ghost ui-btn--sm', t.published ? 'Make private again' : 'Publish this thread');
        pub.title = t.published ? 'Only its parties will read it' : 'Anyone will be able to read it, except hidden messages';
        pub.addEventListener('click', async () => {
          if (!t.published && !confirm('Publish this negotiation? Anyone will be able to read it.')) return;
          try {
            await api(`/fa/threads/${kind}/${id}/publish?published=${!t.published}`, { method: 'POST' });
            thread = null;
            await load();
          } catch (ex) { alert(ex.message); }
        });
        const foot = el('div', 'nt-foot');
        foot.appendChild(pub);
        panel.appendChild(foot);
      }

      const items = panel.querySelector('.nt-items');
      if (atBottom) items.scrollTop = items.scrollHeight;
      const nb = panel.querySelector('textarea');
      if (nb && (typing || sent || (!inline && !draft))) {
        nb.focus({ preventScroll: true });
        if (caret && !sent) nb.setSelectionRange(caret[0], caret[1]);
      }
      sent = false;
    }

    function itemRow(item, t, prevTerms) {
      const me = item.by && item.by === MEname();
      if (item.type === 'message' || item.type === 'remand') {
        const row = el('div', 'nt-msg' + (me ? ' nt-mine' : '') + (item.type === 'remand' ? ' nt-remand' : ''));
        const top = el('div', 'nt-by');
        top.appendChild(el('b', null, item.by || '?'));
        if (item.type === 'remand') top.appendChild(el('span', 'ui-chip ui-chip--sm ui-chip--warning', 'Sent back'));
        else { const c = roleChip(item, t); if (c) top.appendChild(c); }
        top.appendChild(el('span', 'nt-when', when(item.at)));
        if (item.type === 'message' && t.can_moderate) {
          const hide = el('button', 'nt-link', item.hidden ? 'Show' : 'Hide');
          hide.addEventListener('click', async () => {
            try {
              await api(`/fa/threads/${kind}/${id}/messages/${item.id}/hide?hidden=${!item.hidden}`, { method: 'POST' });
              thread = null;
              await load();
            } catch (ex) { alert(ex.message); }
          });
          top.appendChild(hide);
        }
        row.appendChild(top);
        if (item.hidden && item.text == null) row.appendChild(el('div', 'nt-hidden', 'Hidden by the head.'));
        else {
          row.appendChild(el('div', 'nt-text', item.text));
          if (item.hidden) row.appendChild(el('div', 'nt-hidden', 'Hidden from everyone but the head.'));
        }
        return row;
      }
      const row = el('div', 'nt-event nt-event--' + item.type);
      const line = el('div');
      line.appendChild(el('span', 'nt-ev-text', item.text));
      if (item.by) line.appendChild(el('span', 'nt-when', item.by + ' · ' + when(item.at)));
      else line.appendChild(el('span', 'nt-when', when(item.at)));
      row.appendChild(line);
      const terms = termsLine(item.terms, item.type === 'submitted' ? null : prevTerms);
      if (terms) row.appendChild(terms);
      const deal = dealLines(item);
      if (deal) row.appendChild(deal);
      return row;
    }

    function others(t) {
      const mine = (window.NegotiationThread || {}).roles || [];
      const out = t.teams.filter(x => !mine.includes(x.toLowerCase()));
      return out.length ? out.join(' and ') : 'the other teams';
    }

    let sent = false;
    const timer = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    function stop() { clearInterval(timer); }
    return { reload: load, stop };
  }

  function MEname() {
    return (window.NegotiationThread && window.NegotiationThread.me) || null;
  }

  function statusWord(s) {
    return { submitted: 'In negotiation', returned: 'Sent back', voided: 'Voided',
             agreed: 'Agreed', rejected: 'Rejected' }[s] || s;
  }
  function statusTone(s) {
    return { submitted: 'ui-chip--accent', returned: 'ui-chip--warning', voided: 'ui-chip--danger',
             agreed: 'ui-chip--success', rejected: 'ui-chip--danger' }[s] || '';
  }

  // ── the list ────────────────────────────────────────────────────────────────

  async function fetchMine() {
    try { MINE = await api('/fa/threads/mine'); } catch { MINE = null; }
    return MINE;
  }

  // opts.kinds: which kinds to list (default both). opts.title: the heading.
  // opts.published: also list threads a head published, for anyone.
  async function mountList(host, opts) {
    opts = opts || {};
    const entry = { host, opts };
    listeners.push(entry);
    await drawList(entry);
  }

  async function drawList({ host, opts }) {
    const kinds = opts.kinds || ['offer', 'extension'];
    const [mine, pub] = await Promise.all([
      fetchMine(),
      opts.published ? api('/fa/threads/published').catch(() => []) : Promise.resolve([]),
    ]);
    host.innerHTML = '';
    const rows = (mine || []).filter(t => kinds.includes(t.kind));
    const seen = new Set(rows.map(t => t.kind + t.id));
    const published = (pub || []).filter(t => kinds.includes(t.kind) && !seen.has(t.kind + t.id));
    if (!rows.length && !published.length) { host.hidden = true; return; }
    host.hidden = false;
    if (rows.length) {
      host.appendChild(el('h2', 'ui-section-title', opts.title || 'Negotiations'));
      host.appendChild(listTable(rows));
    }
    if (published.length) {
      host.appendChild(el('h2', 'ui-section-title', 'Published negotiations'));
      host.appendChild(listTable(published));
    }
    document.dispatchEvent(new CustomEvent('negotiation-threads', { detail: MINE || [] }));
  }

  function listTable(rows) {
    const wrap = el('div', 'nt-list');
    rows.forEach(t => {
      const row = el('button', 'nt-row' + (t.unread ? ' nt-row--unread' : ''));
      row.type = 'button';
      const dot = el('span', 'nt-dot');
      dot.setAttribute('aria-label', t.unread ? t.unread + ' unread' : '');
      row.appendChild(dot);
      const main = el('span', 'nt-row-main');
      main.appendChild(el('b', null, t.title));
      const last = t.last;
      if (last) {
        const s = (last.by ? last.by + ': ' : '') + (last.text || (last.type === 'message' ? 'Hidden message' : ''));
        main.appendChild(el('span', 'nt-row-last', s));
      }
      row.appendChild(main);
      const side = el('span', 'nt-row-side');
      side.appendChild(el('span', 'ui-chip ui-chip--sm ' + statusTone(t.status), t.open ? statusWord(t.status) : t.status === 'submitted' || t.status === 'returned' ? 'Decided' : statusWord(t.status)));
      if (t.unread) side.appendChild(el('span', 'nt-count', String(t.unread)));
      if (last) side.appendChild(el('span', 'nt-when', when(last.at)));
      row.appendChild(side);
      row.addEventListener('click', () => open(t.kind, t.id));
      wrap.appendChild(row);
    });
    return wrap;
  }

  function refreshLists() {
    listeners.forEach(entry => drawList(entry));
    if (!listeners.length) fetchMine().then(m =>
      document.dispatchEvent(new CustomEvent('negotiation-threads', { detail: m || [] })));
  }

  // A "Thread" button for an offer or proposal card, with the unread count
  // once the member's list has loaded. Every button is repainted from the one
  // listener below, so a card redrawn a hundred times leaves no listeners.
  function button(kind, id, label) {
    const b = el('button', 'ui-btn ui-btn--ghost ui-btn--sm nt-btn', label || 'Thread');
    b.type = 'button';
    b.dataset.thread = kind + ':' + id;
    paintButton(b, MINE);
    b.addEventListener('click', e => { e.stopPropagation(); open(kind, id); });
    return b;
  }

  function paintButton(b, list) {
    const t = (list || []).find(x => x.kind + ':' + x.id === b.dataset.thread);
    b.querySelectorAll('.nt-count').forEach(n => n.remove());
    if (t && t.unread) b.appendChild(el('span', 'nt-count', String(t.unread)));
  }

  document.addEventListener('negotiation-threads', e =>
    document.querySelectorAll('.nt-btn[data-thread]').forEach(b => paintButton(b, e.detail)));

  function autoOpen() {
    const v = new URLSearchParams(location.search).get('thread');
    const m = v && /^(offer|extension):([\w-]+)$/.exec(v);
    if (m) open(m[1], m[2]);
  }

  // ── styles ──────────────────────────────────────────────────────────────────

  const css = `
  .nt-scrim { position: fixed; inset: 0; background: var(--overlay-scrim); z-index: 10002;
    display: flex; justify-content: flex-end; }
  .nt-panel { background: var(--bg-card); border-left: 1px solid var(--border); width: 560px; max-width: 100%;
    height: 100%; display: flex; flex-direction: column; box-shadow: var(--shadow-overlay); }
  .nt-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem;
    padding: 1rem 1.1rem 0.75rem; border-bottom: 1px solid var(--border); }
  .nt-head h3 { font-size: var(--text-md); margin: 0; }
  .nt-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin-top: 0.35rem;
    font-size: var(--text-xs); color: var(--text-muted); }
  .nt-items { flex: 1; overflow-y: auto; padding: 0.75rem 1.1rem; display: flex; flex-direction: column; gap: 0.6rem; }
  .nt-msg { padding: 0.5rem 0.65rem; background: var(--bg-hover); border-radius: var(--radius-sm); }
  .nt-msg.nt-mine { box-shadow: inset 3px 0 0 var(--accent); }
  .nt-msg.nt-remand { background: color-mix(in srgb, var(--warning) 12%, transparent); box-shadow: inset 3px 0 0 var(--warning); }
  .nt-by { display: flex; align-items: center; flex-wrap: wrap; gap: 0.45rem; font-size: var(--text-sm); }
  .nt-text { white-space: pre-wrap; overflow-wrap: anywhere; font-size: var(--text-sm); line-height: 1.5; margin-top: 0.25rem; }
  .nt-hidden { font-size: var(--text-xs); color: var(--text-muted); font-style: italic; margin-top: 0.25rem; }
  .nt-when { font-size: var(--text-xs); color: var(--text-muted); margin-left: auto; }
  .nt-event { font-size: var(--text-sm); color: var(--text-secondary); padding: 0.15rem 0.1rem; }
  .nt-event > div:first-child { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: baseline; }
  .nt-event--result .nt-ev-text { color: var(--text-primary); font-weight: 700; }
  .nt-event--voided .nt-ev-text { color: var(--danger); }
  .nt-terms { display: flex; flex-wrap: wrap; gap: 0.3rem 0.75rem; font-size: var(--text-xs); margin-top: 0.2rem;
    font-variant-numeric: tabular-nums; color: var(--text-secondary); }
  .nt-deal { font-size: var(--text-xs); margin-top: 0.2rem; line-height: 1.5; color: var(--text-secondary); }
  .nt-out { color: var(--text-muted); }
  .nt-in { color: var(--gold); font-weight: 600; }
  .nt-inline { margin-top: 1.5rem; }
  .nt-inline .nt-head { padding: 0; border-bottom: none; }
  .nt-inline .nt-items { max-height: 60vh; padding: 0.75rem 0; }
  .nt-inline .nt-compose, .nt-inline .nt-closed { padding: 0.75rem 0; }
  .nt-year { display: inline-flex; gap: 0.3rem; align-items: baseline; }
  .nt-yr { color: var(--text-muted); }
  .nt-year s { color: var(--text-muted); }
  .nt-changed { color: var(--gold); font-weight: 700; }
  .nt-tag { color: var(--gold-dim); }
  .nt-new { font-family: var(--font-display); text-transform: uppercase; font-size: var(--text-xs);
    color: var(--accent); border-top: 1px solid var(--accent); padding-top: 0.2rem; letter-spacing: 0.05em; }
  .nt-compose { border-top: 1px solid var(--border); padding: 0.75rem 1.1rem; display: flex; flex-direction: column; gap: 0.45rem; }
  .nt-compose textarea { width: 100%; resize: vertical; min-height: 4rem; }
  .nt-compose-row { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
  .nt-hint { font-size: var(--text-xs); color: var(--text-muted); }
  .nt-err { font-size: var(--text-xs); color: var(--danger); }
  .nt-err:empty { display: none; }
  .nt-closed { border-top: 1px solid var(--border); padding: 0.75rem 1.1rem; font-size: var(--text-sm); color: var(--text-muted); }
  .nt-foot { padding: 0 1.1rem 0.75rem; }
  .nt-link { background: none; border: none; padding: 0; color: var(--link); cursor: pointer; font-size: var(--text-xs); }
  .nt-list { display: flex; flex-direction: column; border-top: 2px solid var(--text-primary); margin-bottom: 1.25rem; }
  .nt-row { display: flex; align-items: center; gap: 0.6rem; width: 100%; text-align: left; background: none;
    border: none; border-bottom: 1px solid var(--border); padding: 0.55rem 0.25rem; color: inherit; font: inherit; cursor: pointer; }
  .nt-row:hover { background: var(--bg-hover); }
  .nt-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
  .nt-row--unread .nt-dot { background: var(--accent); }
  .nt-row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.1rem; font-size: var(--text-sm); }
  .nt-row-last { color: var(--text-muted); font-size: var(--text-xs); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .nt-row-side { display: flex; align-items: center; gap: 0.45rem; flex: none; }
  .nt-row-side .nt-when { margin-left: 0; }
  .nt-count { display: inline-block; min-width: 1.3em; padding: 0 0.3em; border-radius: var(--radius-sm); background: var(--accent-fill);
    color: var(--text-on-accent); font-size: var(--text-xs); text-align: center; margin-left: 0.3rem; }
  .offer-head .nt-btn, .section .nt-btn { margin-left: auto; }
  @media (max-width: 600px) { .nt-row-side .nt-when { display: none; } }
  `;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  window.NegotiationThread = { open, mount, mountList, button, autoOpen, refresh: refreshLists, me: null, roles: [] };

  // Who "me" is, for marking one's own messages. Best effort: a signed-out
  // reader of a published thread has none.
  api('/auth/me').then(m => {
    window.NegotiationThread.me = m && m.name;
    window.NegotiationThread.roles = (m && m.roles) || [];
  }).catch(() => {});
})();
