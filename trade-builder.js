// trade-builder.js — the trade builder on /trade: pick teams, tick the players
// and picks that move, and read the verdict as you go. Every rule lives in
// the API: the verdict is POST /api/validate/trade (the same validator the
// office's submit path runs), and the page only lays it out.
//
// Layout (docs/pages.md § Trade builder): team cards on the left, a sticky
// "The Deal" panel on the right with who gets what, the verdict and the
// problems grouped by team. Under 1000px the cards become tabs (one team at a
// time) and the deal panel a bottom drawer.
//
// What it still does, unchanged from the simulator's trade mode it replaced:
// exceptions/TPE, sign-and-trade terms, pick swaps and new protections,
// sending a protection band, releases on the trade, .xlsx export, Google
// Sheets publish, and Propose trade (now the only main button; the rest sit
// in the ⋯ menu). Proposing asks the other teams to consent; the TRC sees the
// trade only once they all have.
//
// Up front it greys out what can't move today: players from
// GET /api/trade-locks (§ 4.5, the same helpers as the trade check) and
// frozen picks. A first the Stepien rule would block on its own gets a note,
// not a lock, since getting a first back in the same year clears it.
//
// The whole trade lives in the URL (?teams=WAS,BOS&d=…), so a link opens the
// same trade.
//
// Usage: TradeBuilder.mount(containerEl, { presetTeams: ['PHX'], syncUrl: true }).
// mount() resolves to { addAsset(team, {slug} | {year, round, orig}), summary() },
// which is how the trade hub on /trade drops a listing onto the workbench;
// opts.onChange(summary) hears every change.
// opts.counter = a trade request ({id, number, version, parties, trade}) turns
// the button into Send counter: the teams are fixed, and the trade starts as
// the request's unless opts.state has edits to it.
// Needs /league-time.js, /names.js, /picks-view.js and /transaction-sim/xlsx.js
// loaded first. One instance per page (fixed element ids).

(function () {
  let stylesInjected = false;
  function injectStyles() {
    if (stylesInjected) return;
    stylesInjected = true;
    const style = document.createElement('style');
    style.textContent = `
      .tb { display: grid; grid-template-columns: minmax(0, 1fr) 23rem; gap: var(--space-5); align-items: start; }
      .tb-tabs { display: none; }
      .tb-teams { display: grid; grid-template-columns: repeat(auto-fit, minmax(20rem, 1fr)); gap: var(--space-4); align-items: start; }
      .tb-add { margin-top: var(--space-4); }

      /* A team: its band (the League Rosters band, smaller), then its assets. */
      .tb-team { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden; }
      .tb-band { position: relative; display: flex; align-items: center; gap: var(--space-3); padding: var(--space-3) var(--space-4);
        background: var(--team-primary, var(--bg-subtle)); color: white; }
      .tb-band::after { content: ''; position: absolute; inset: auto 0 0 0; height: 3px; background: var(--team-accent, var(--border)); }
      .tb-team:not([data-team]) .tb-band { color: var(--text-primary); }
      .tb-logo { width: 40px; height: 40px; flex: none; border-radius: 50%; background: white; padding: 4px; object-fit: contain; }
      .tb-team:not([data-team]) .tb-logo { visibility: hidden; }
      .tb-band select { flex: 1; min-width: 0; font-family: var(--font-display); font-size: var(--text-lg); font-weight: 700; text-transform: uppercase;
        letter-spacing: 0.01em; color: inherit; background-color: rgba(255,255,255,0.1); border-color: rgba(255,255,255,0.25); }
      .tb-team:not([data-team]) .tb-band select { background-color: var(--bg-page); border-color: var(--border); }
      .tb-band select option { color: var(--text-primary); background: var(--bg-card); text-transform: none; font-family: var(--font-body, inherit); }
      .tb-rm { flex: none; min-width: 2.25rem; min-height: 2.25rem; border: 0; border-radius: var(--radius-sm); background: none; color: inherit; opacity: 0.7; cursor: pointer; }
      .tb-rm:hover { opacity: 1; background: rgba(0,0,0,0.2); }
      .tb-exc { display: flex; align-items: center; gap: var(--space-2); padding: var(--space-2) var(--space-4); border-bottom: 1px solid var(--border); font-size: var(--text-xs); color: var(--text-muted); }
      .tb-exc select { flex: 1; min-width: 0; font-size: var(--text-sm); }
      .tb-exc.on select { color: var(--gold); }
      .tb [hidden] { display: none !important; }
      .tb-empty { padding: var(--space-6, 2rem) var(--space-4); text-align: center; font-size: var(--text-sm); color: var(--text-muted); }

      .tb-sec { display: grid; grid-template-columns: 1.5rem minmax(0, 1fr) 2.4rem 2.4rem 2rem 4.4rem; gap: var(--space-2); align-items: center; padding: var(--space-2) var(--space-4) var(--space-1); background: var(--bg-card); border-bottom: 1px solid var(--border-subtle);
        font-size: var(--text-xs); font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-dim); }
      .tb-sec span:nth-child(n+3) { text-align: right; }
      .tb-sec.picks { grid-template-columns: 1fr; }
      .tb-row { display: grid; grid-template-columns: 1.5rem minmax(0, 1fr) 2.4rem 2.4rem 2rem 4.4rem; gap: var(--space-2); align-items: center;
        min-height: 2.5rem; padding: var(--space-1) var(--space-4); cursor: pointer; border-bottom: 1px solid var(--border-subtle); }
      .tb-row.pick { grid-template-columns: 1.5rem minmax(0, 1fr); }
      .tb-row:hover { background: var(--bg-hover); }
      .tb-row input { width: 1rem; height: 1rem; margin: 0; accent-color: var(--accent); cursor: pointer; }
      .tb-row .nm { min-width: 0; font-size: var(--text-sm); color: var(--text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .tb-row.pick .nm { white-space: normal; }
      .tb-row .nm small { margin-left: var(--space-1); font-size: var(--text-xs); color: var(--text-muted); }
      .tb-row .nm small.hold { color: var(--gold); }
      .tb-row .c { text-align: right; font-size: var(--text-sm); color: var(--text-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
      .tb-row .c .ui-ovr { font-size: var(--text-xs); }
      .tb-row.on { background: color-mix(in srgb, var(--accent) 9%, transparent); }
      .tb-row.on .nm { color: var(--text-primary); font-weight: 600; }
      .tb-row.locked { cursor: default; }
      .tb-row.locked .nm, .tb-row.locked .c { opacity: 0.5; }
      .tb-row.locked:hover { background: none; }
      .tb-why { grid-column: 2 / -1; display: flex; align-items: center; gap: var(--space-1); margin-top: -0.2rem; font-size: var(--text-xs); color: var(--text-muted); white-space: normal; }
      .tb-why.warn { color: var(--gold); }
      .tb-why .ui-icon { flex: none; }

      /* What a ticked asset needs: where it goes, a protection, S&T terms. */
      .tb-opts { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-2); padding: var(--space-1) var(--space-4) var(--space-2) 3.5rem;
        background: color-mix(in srgb, var(--accent) 9%, transparent); border-bottom: 1px solid var(--border-subtle); font-size: var(--text-xs); color: var(--text-muted); }
      .tb-opts .lbl { color: var(--text-muted); }
      .tb-dest { min-height: 1.9rem; }
      .tb-opts.need .lbl { color: var(--gold); font-weight: 600; }
      .tb-link { border: 0; background: none; padding: 0.2rem 0; color: var(--link); font: inherit; font-size: var(--text-xs); cursor: pointer; }
      .tb-link:hover { text-decoration: underline; }
      .tb-protect { display: inline-flex; align-items: center; gap: var(--space-1); }
      .tb-protect input { width: 4.5rem; }
      .tb-note { flex-basis: 100%; color: var(--success); }

      .tb-swaps { padding: var(--space-2) var(--space-4); border-bottom: 1px solid var(--border-subtle); }
      .tb-swap { display: flex; flex-direction: column; gap: var(--space-1); margin: var(--space-1) 0 var(--space-2); padding: var(--space-2); border: 1px solid var(--border); border-radius: var(--radius-sm); }
      .tb-swap-head { display: flex; align-items: center; justify-content: space-between; font-size: var(--text-xs); font-weight: 600; color: var(--text-secondary); }
      .tb-swap-note { font-size: var(--text-xs); color: var(--text-muted); }
      .tb-swap select { font-size: var(--text-sm); }

      .tb-sat { flex-basis: 100%; display: flex; flex-direction: column; gap: var(--space-2); margin-top: var(--space-1); padding: var(--space-2) var(--space-3);
        border: 1px solid color-mix(in srgb, var(--gold) 40%, transparent); border-radius: var(--radius-sm); background: var(--bg-page); }
      .tb-sat-title { font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--gold); }
      .tb-sat-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-2); }
      .tb-sat-row select, .tb-sat-row input { font-size: var(--text-xs); }
      .tb-sat-row input { width: 7.5rem; }

      .tb-release > summary { cursor: pointer; padding: var(--space-3) var(--space-4); font-size: var(--text-xs); color: var(--text-muted); }
      .tb-release[open] > summary { color: var(--text-secondary); }
      .tb-release:empty { display: none; }
      .tb-release .tb-row.on { background: color-mix(in srgb, var(--danger) 9%, transparent); }
      .tb-release .tb-row input { accent-color: var(--danger); }

      /* The Deal */
      .tb-deal { position: sticky; top: var(--space-4); max-height: calc(100vh - 2rem); overflow-y: auto; background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius); }
      .tb-deal-bar { display: none; }
      .tb-deal h2 { margin: 0; padding: var(--space-4) var(--space-4) var(--space-2); font-family: var(--font-display); font-size: var(--text-xl); text-transform: uppercase; letter-spacing: 0.02em; }
      .tb-side { padding: var(--space-2) var(--space-4) var(--space-3); border-bottom: 1px solid var(--border-subtle); }
      .tb-side-h { display: flex; align-items: center; gap: var(--space-2); margin-bottom: var(--space-1); font-family: var(--font-display); font-weight: 700; font-size: var(--text-md); text-transform: uppercase; letter-spacing: 0.02em; }
      .tb-side-h img { width: 22px; height: 22px; object-fit: contain; }
      .tb-side-h small { margin-left: auto; font-family: var(--font-body, inherit); font-weight: 400; font-size: var(--text-xs); text-transform: none; letter-spacing: 0; color: var(--text-muted); }
      .tb-side ul { list-style: none; margin: 0; padding: 0; }
      .tb-side li { display: flex; gap: var(--space-2); padding: 0.15rem 0; font-size: var(--text-sm); color: var(--text-primary); }
      .tb-side li .k { flex: none; width: 3.4rem; font-size: var(--text-xs); font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--success); padding-top: 0.15rem; }
      .tb-side li.out .k { color: var(--text-muted); }
      .tb-side li.out { color: var(--text-secondary); }
      .tb-side li .from { color: var(--text-muted); font-size: var(--text-xs); }
      .tb-side .none { font-size: var(--text-sm); color: var(--text-muted); }

      .tb-verdict { display: flex; flex-direction: column; gap: 0.15rem; padding: var(--space-4); border-bottom: 1px solid var(--border-subtle); }
      .tb-verdict b { display: flex; align-items: center; gap: var(--space-2); font-family: var(--font-display); font-size: var(--text-2xl); text-transform: uppercase; line-height: 1; }
      .tb-verdict span { font-size: var(--text-sm); color: var(--text-muted); }
      .tb-verdict.legal b { color: var(--success); }
      .tb-verdict.warn b { color: var(--gold); }
      .tb-verdict.illegal b { color: var(--danger); }
      .tb-verdict.idle b, .tb-verdict.busy b { font-size: var(--text-lg); color: var(--text-secondary); }
      .tb-verdict.busy { opacity: 0.7; }

      .tb-issues { padding: var(--space-2) var(--space-4) var(--space-3); border-bottom: 1px solid var(--border-subtle); }
      .tb-issue-team { margin: var(--space-2) 0 var(--space-1); }
      .tb-issue { display: flex; gap: var(--space-2); padding: 0.2rem 0; font-size: var(--text-sm); line-height: 1.45; color: var(--text-secondary); }
      .tb-issue .ui-icon { flex: none; margin-top: 0.2rem; }
      .tb-issue.error .ui-icon { color: var(--danger); }
      .tb-issue.warning .ui-icon { color: var(--gold); }
      .tb-issue a { white-space: nowrap; color: var(--text-muted); text-decoration: underline; text-decoration-color: var(--border); text-underline-offset: 2px; }
      .tb-issue a:hover { color: var(--text-primary); text-decoration-color: currentColor; }
      .tb-passed > summary { cursor: pointer; padding: var(--space-2) var(--space-4); font-size: var(--text-xs); color: var(--text-muted); }
      .tb-passed .tb-issue { padding: 0.15rem var(--space-4); font-size: var(--text-xs); color: var(--text-muted); }
      .tb-passed .tb-issue .ui-icon { color: var(--success); margin-top: 0.1rem; }

      .tb-counter { padding: var(--space-4) var(--space-4) 0; font-size: var(--text-sm); color: var(--text-secondary); }
      .tb-locked .tb-rm, .tb-locked .tb-add, .tb-locked [data-add-team] { display: none; }
      .tb-ext { padding: var(--space-4) var(--space-4) 0; font-size: var(--text-sm); color: var(--text-secondary); }
      .tb-ext label { display: flex; gap: var(--space-2); align-items: flex-start; cursor: pointer; }
      .tb-ext label + label { margin-top: var(--space-2); }
      .tb-note { padding: var(--space-4) var(--space-4) 0; font-size: var(--text-sm); color: var(--text-secondary); }
      .tb-note[hidden] { display: none; }
      .tb-note span { color: var(--text-muted); }
      .tb-note textarea { display: block; width: 100%; margin-top: var(--space-1); resize: vertical; }
      .tb-actions { position: relative; display: flex; gap: var(--space-2); padding: var(--space-4); }
      .tb-actions .ui-btn--primary, .tb-actions #tb-img-btn { flex: 1; justify-content: center; }
      .tb-actions #tb-trc-btn:not([hidden]) ~ #tb-img-btn { flex: 0 0 auto; }
      .tb-more { position: absolute; right: var(--space-4); bottom: calc(100% - var(--space-3)); z-index: 5; min-width: 13rem; display: flex; flex-direction: column;
        padding: var(--space-1); background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow-overlay); }
      .tb-more[hidden] { display: none; }
      .tb-more button { display: flex; align-items: center; gap: var(--space-2); min-height: 2.5rem; padding: 0 var(--space-3); border: 0; border-radius: var(--radius-sm);
        background: none; color: var(--text-secondary); font: inherit; font-size: var(--text-sm); text-align: left; cursor: pointer; }
      .tb-more button:hover:not(:disabled) { background: var(--bg-hover); color: var(--text-primary); }
      .tb-more button:disabled { opacity: 0.45; cursor: default; }
      .tb-export-status { padding: 0 var(--space-4); font-size: var(--text-sm); color: var(--text-muted); }
      .tb-export-status:not(:empty) { padding-bottom: var(--space-4); }
      .tb-export-status.err { color: var(--danger); }

      @media (max-width: 1000px) {
        .tb { grid-template-columns: minmax(0, 1fr); padding-bottom: 5rem; }
        .tb-tabs { display: flex; flex-wrap: wrap; gap: var(--space-1); margin-bottom: var(--space-3); }
        .tb-teams { grid-template-columns: minmax(0, 1fr); }
        .tb-team:not(.active) { display: none; }
        .tb-add { display: none; }
        .tb-deal { position: fixed; left: 0; right: 0; bottom: 0; top: auto; z-index: 50; max-height: 3.75rem; overflow: hidden;
          border-radius: var(--radius) var(--radius) 0 0; border-bottom: 0; transition: max-height 0.2s; }
        .tb-deal.open { max-height: 85vh; overflow-y: auto; }
        .tb-deal-bar { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: var(--space-3); width: 100%; min-height: 3.75rem; padding: 0 var(--space-4);
          border: 0; border-bottom: 1px solid var(--border); background: var(--bg-card); color: var(--text-primary); font: inherit; text-align: left; cursor: pointer; }
        .tb-deal-bar b { font-family: var(--font-display); font-size: var(--text-lg); text-transform: uppercase; }
        .tb-deal-bar b.legal { color: var(--success); } .tb-deal-bar b.warn { color: var(--gold); } .tb-deal-bar b.illegal { color: var(--danger); }
        .tb-deal-bar span { flex: 1; min-width: 0; font-size: var(--text-sm); color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .tb-deal-bar .ui-icon { transition: transform 0.2s; transform: rotate(-90deg); }
        .tb-deal.open .tb-deal-bar .ui-icon { transform: rotate(90deg); }
        .tb-deal h2 { display: none; }
      }
      @media (max-width: 480px) {
        .tb-sec:not(.picks), .tb-row:not(.pick) { grid-template-columns: 1.25rem minmax(0, 1fr) 2.1rem 2.3rem 4rem; padding-left: var(--space-3); padding-right: var(--space-3); }
        .tb-sec .age, .tb-row .age { display: none; }
        .tb-opts { padding-left: var(--space-6, 2rem); }
      }
    `;
    document.head.appendChild(style);
  }

  const TEAMS = NBN.TEAMS;
  const esc = NBN.esc;
  const _FA_HOLD_TYPES = ['UFA', 'RFA'];
  const BLOCK_W = 5;
  const BLOCK_COL_W = [17, 11, 8, 12, 12];
  const HC_LABEL = { first_apron: 'First Apron', second_apron: 'Second Apron' };
  const EXC_META = {
    ntmle:          ['Non-Taxpayer MLE',    'ntmle_amount'],
    tmle:           ['Taxpayer MLE',        'tmle_amount'],
    room_exception: ['Room Exception',      'room_amount'],
    bae:            ['Bi-Annual Exception', 'bae_amount'],
  };
  const _THRU_FLAG = { PLAYER_OPT: 'PO', TEAM_OPT: 'TO', NON_GTD: 'NG' };
  const requestHref = r => `/trades/view/?id=${encodeURIComponent(r.id)}`;
  const ICON = k => `<i class="ui-icon ui-icon--${k}" aria-hidden="true"></i>`;

  async function mount(container, opts) {
    opts = opts || {};
    injectStyles();

    // ── Per-mount state ──────────────────────────────────────────────────────
    let allBios = {}, allOvr = {}, allPicks = [], tradeLocks = {};
    let rosterData = {}, picksData = {}, tpeData = {}, stepienData = {};
    let teamSlots = [];      // ordered slot ids, e.g. ['t1', 't2', 't3']
    let slotTeam = {};       // slotId -> abbr ('' if unset)
    let excBySlot = {};      // slotId -> '' | 'ntmle' | … | 'tpe:<id>'
    let nextSlotId = 1;
    let activeSlot = null;   // the team shown under 1000px
    let selections = {};     // slotId -> { players: Map<slug, destAbbr|null>, picks: Map<pickKey, destAbbr|null>, releases: Set<slug>,
                             //             protections: Map<pickKey, topN>, swaps: [{ mine: pickKey, dest: abbr|null, theirs: pickKey }] }
    let protectOpen = new Set(); // pick keys whose "+ protect" is expanded
    let releaseOpen = {};    // slotId -> whether its "Release someone on the trade" list is expanded
    let signTerms = {};      // slug -> { years, salaries: [y1,y2,...], birdType, method }
    let LEAGUE_YEAR = null;
    let lastResult = null;   // { abbrs, data, tradeBody, sig } of the last finished check
    let checkState = 'idle'; // idle | busy | done | error
    let checkMsg = '';
    let me = { name: null, roles: [], owner_of: [] };
    let validateTimer = null;
    let validateSeq = 0;
    let restoring = false;   // true while a URL's trade is being applied
    const counter = opts.counter || null;   // the trade request being countered
    const sendLabel = counter ? 'Send counter' : 'Propose trade';

    container.innerHTML = `
      <div class="tb${counter ? ' tb-locked' : ''}">
        <div class="tb-main">
          <div class="tb-tabs" id="tb-tabs" role="tablist" aria-label="Teams in this trade"></div>
          <div class="tb-teams" id="tb-teams"></div>
          <button type="button" class="ui-btn tb-add" id="tb-add-team-btn">${ICON('plus')} Add a team</button>
        </div>
        <aside class="tb-deal" id="tb-deal" aria-label="The deal">
          <button type="button" class="tb-deal-bar" id="tb-deal-bar" aria-expanded="false"></button>
          <h2>The Deal</h2>
          ${counter ? `<div class="tb-counter">Your counter to <a href="${requestHref(counter)}">Request #${esc(counter.number)}</a>. Every team has to consent again.</div>` : ''}
          <div id="tb-deal-sides"></div>
          <div id="tb-deal-verdict"></div>
          <div class="tb-ext" id="tb-ext" hidden></div>
          <div class="tb-note" id="tb-note-wrap" hidden>
            <label for="tb-note">Note <span>(optional, only the teams in the trade see it)</span></label>
            <textarea class="ui-textarea" id="tb-note" rows="2" maxlength="2000" placeholder="${counter ? 'What changed, and why' : 'What you’re after, or what you’d move on'}"></textarea>
          </div>
          <div class="tb-actions" id="tb-actions">
            <button type="button" class="ui-btn ui-btn--primary" id="tb-trc-btn" hidden>${ICON('send')} ${sendLabel}</button>
            <button type="button" class="ui-btn" id="tb-img-btn" disabled title="Copy a picture of this trade to paste into Discord">${ICON('image')} Copy image</button>
            <button type="button" class="ui-btn" id="tb-more-btn" aria-haspopup="true" aria-expanded="false" aria-label="More actions" title="More">⋯</button>
            <div class="tb-more" id="tb-more" role="menu" hidden>
              <button type="button" role="menuitem" id="tb-copy-btn">${ICON('link')} Copy link to this trade</button>
              <button type="button" role="menuitem" id="tb-imgdl-btn">${ICON('image')} Download image</button>
              <button type="button" role="menuitem" id="tb-export-btn">${ICON('clipboard')} Download .xlsx</button>
              <button type="button" role="menuitem" id="tb-sheet-btn">${ICON('bars')} Create Google Sheet</button>
            </div>
          </div>
          <div class="tb-export-status" id="tb-export-status" aria-live="polite"></div>
        </aside>
      </div>
    `;

    // ── Shared utilities ─────────────────────────────────────────────────────

    async function loadMe() {
      const token = localStorage.getItem('nbn_token');
      try {
        me = await fetch('/api/auth/me', {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }).then(r => r.json());
        me.roles = me.roles || [];
        me.owner_of = me.owner_of || [];
      } catch (e) {
        me = { name: null, roles: [], owner_of: [] };
      }
      renderDeal();
    }

    function parseSalaryNum(v) {
      if (!v) return 0;
      const n = parseFloat(String(v).replace(/[$,\s]/g, ''));
      return isNaN(n) ? 0 : Math.round(n);
    }

    function fmtM(n) {
      if (!n) return '$0';
      return '$' + (n / 1e6).toFixed(1) + 'M';
    }

    function displayName(raw) {
      return nbnPlayerName(raw);  // /names.js
    }

    function curYr() {
      if (LEAGUE_YEAR) return LEAGUE_YEAR;
      const now = new Date(), y = now.getFullYear() % 100, m = now.getMonth() + 1;
      return m < 7 ? `${String(y-1).padStart(2,'0')}-${String(y).padStart(2,'0')}` : `${String(y).padStart(2,'0')}-${String((y+1)%100).padStart(2,'0')}`;
    }

    function seasonAfter(s) {
      const [a, b] = s.split('-').map(Number);
      return `${String((a + 1) % 100).padStart(2, '0')}-${String((b + 1) % 100).padStart(2, '0')}`;
    }

    function ageOn(dob) {
      if (!dob) return null;
      const d = new Date(dob + 'T00:00:00'), t = new Date(nbnToday() + 'T00:00:00');
      if (isNaN(d)) return null;
      let a = t.getFullYear() - d.getFullYear();
      if (t.getMonth() < d.getMonth() || (t.getMonth() === d.getMonth() && t.getDate() < d.getDate())) a--;
      return a;
    }

    function primaryPos(bio) {
      const pos = bio.pos || [];
      return Array.isArray(pos) ? (pos[0] || '') : String(pos).split('/')[0];
    }

    function ovrBadge(ovr) {
      if (!ovr) return '';
      const heat = Math.max(0, Math.min(1, (ovr - 65) / 30)).toFixed(2);
      return `<span class="ui-ovr ui-heat" style="--heat:${heat}">${ovr}</span>`;
    }

    function typeTag(p) {
      if (p.capHold) return `<small class="hold">Cap hold · ${p.capHold}</small>`;
      if (p.type === 'two-way') return '<small>Two-way</small>';
      if (p.type === 'draft-rights') return '<small>Draft rights</small>';
      return '';
    }

    function parseCSV(text) {
      if (typeof window.parseCSV === 'function') return window.parseCSV(text);
      return NBN.parseCSV(text);
    }

    function el(html) {
      const t = document.createElement('template');
      t.innerHTML = html.trim();
      return t.content.firstElementChild;
    }

    // ── Team slots ───────────────────────────────────────────────────────────

    function emptySelection() {
      return { players: new Map(), picks: new Map(), releases: new Set(), protections: new Map(), swaps: [] };
    }

    function otherAssignedTeams(excludeSlotId) {
      return teamSlots
        .filter(id => id !== excludeSlotId && slotTeam[id])
        .map(id => slotTeam[id]);
    }

    function teamOptions(slotId) {
      const taken = new Set(otherAssignedTeams(slotId));
      const current = slotTeam[slotId] || '';
      return '<option value="">Choose a team…</option>' + Object.entries(TEAMS)
        .sort(([, a], [, b]) => a.localeCompare(b))
        .filter(([abbr]) => !taken.has(abbr) || abbr === current)
        .map(([abbr, name]) => `<option value="${abbr}" data-img="/logos/sm/logo-${abbr.toLowerCase()}.webp"${abbr === current ? ' selected' : ''}>${esc(name)}</option>`)
        .join('');
    }

    function rebuildTeamSelectOptions() {
      teamSlots.forEach(slotId => {
        const sel = document.getElementById(`tb-sel-${slotId}`);
        if (!sel) return;
        sel.innerHTML = teamOptions(slotId);
        sel.value = slotTeam[slotId] || '';
        sel.disabled = !!counter;
        if (window.UiSelect && UiSelect.refresh) UiSelect.refresh(sel);
      });
      const full = teamSlots.filter(id => slotTeam[id]).length >= Object.keys(TEAMS).length;
      document.getElementById('tb-add-team-btn').disabled = full;
      renderTabs();
    }

    function renderTabs() {
      const tabs = document.getElementById('tb-tabs');
      if (!teamSlots.includes(activeSlot)) activeSlot = teamSlots[0] || null;
      tabs.innerHTML = teamSlots.map(id => {
        const t = slotTeam[id];
        const n = selections[id] ? selections[id].players.size + selections[id].picks.size + selections[id].swaps.length : 0;
        return `<button type="button" class="ui-chip${t ? ' ui-chip--team' : ''}" role="tab" data-slot="${id}"${t ? ` data-team="${t}"` : ''}
          aria-pressed="${id === activeSlot}" aria-selected="${id === activeSlot}">${t || 'Team'}${n ? ` · ${n}` : ''}</button>`;
      }).join('') + `<button type="button" class="ui-chip" data-add-team>${ICON('plus')} Team</button>`;
      teamSlots.forEach(id => document.getElementById(`tb-panel-${id}`)?.classList.toggle('active', id === activeSlot));
    }

    function addTeamSlot(abbr) {
      const slotId = `t${nextSlotId++}`;
      teamSlots.push(slotId);
      slotTeam[slotId] = '';
      excBySlot[slotId] = '';
      selections[slotId] = emptySelection();

      const card = el(`
        <section class="tb-team" id="tb-panel-${slotId}">
          <div class="tb-band">
            <img class="tb-logo" id="tb-logo-${slotId}" src="/logos/sm/logo-atl.webp" alt="">
            <select id="tb-sel-${slotId}" aria-label="Team">${teamOptions(slotId)}</select>
            <button type="button" class="tb-rm" id="tb-rm-${slotId}" title="Remove this team" aria-label="Remove this team">${ICON('x')}</button>
          </div>
          <label class="tb-exc" id="tb-excrow-${slotId}" hidden>Exception
            <select id="tb-exc-${slotId}">
              <option value="">None used</option>
              <option value="ntmle">Non-Taxpayer MLE</option>
              <option value="tmle">Taxpayer MLE</option>
              <option value="room_exception">Room Exception</option>
              <option value="bae">Bi-Annual Exception</option>
            </select>
          </label>
          <div class="tb-body" id="tb-body-${slotId}"><div class="tb-empty">Choose a team to see its roster and picks.</div></div>
          <details class="tb-release" id="tb-rel-${slotId}"></details>
        </section>`);
      document.getElementById('tb-teams').appendChild(card);

      document.getElementById(`tb-sel-${slotId}`).addEventListener('change', e => loadTeam(slotId, e.target.value));
      document.getElementById(`tb-exc-${slotId}`).addEventListener('change', e => {
        excBySlot[slotId] = e.target.value;
        document.getElementById(`tb-excrow-${slotId}`).classList.toggle('on', !!e.target.value);
        changed();
      });
      document.getElementById(`tb-rm-${slotId}`).addEventListener('click', () => removeTeamSlot(slotId));

      updateRemoveButtons();
      const loaded = abbr ? loadTeam(slotId, abbr) : Promise.resolve();
      return { slotId, loaded };
    }

    function removeTeamSlot(slotId) {
      if (teamSlots.length <= 2) return;
      teamSlots = teamSlots.filter(id => id !== slotId);
      delete slotTeam[slotId];
      delete selections[slotId];
      delete excBySlot[slotId];
      document.getElementById(`tb-panel-${slotId}`)?.remove();
      if (activeSlot === slotId) activeSlot = teamSlots[0];
      updateRemoveButtons();
      rebuildTeamSelectOptions();
      renderAllPanels();
      changed();
    }

    function updateRemoveButtons() {
      const show = teamSlots.length > 2;
      teamSlots.forEach(slotId => {
        const btn = document.getElementById(`tb-rm-${slotId}`);
        if (btn) btn.hidden = !show;
      });
    }

    async function loadTeam(slotId, abbr) {
      const card = document.getElementById(`tb-panel-${slotId}`);
      const body = document.getElementById(`tb-body-${slotId}`);
      const logo = document.getElementById(`tb-logo-${slotId}`);
      const excRow = document.getElementById(`tb-excrow-${slotId}`);
      const exc = document.getElementById(`tb-exc-${slotId}`);
      exc.value = ''; excBySlot[slotId] = ''; excRow.classList.remove('on');
      slotTeam[slotId] = abbr || '';
      selections[slotId] = emptySelection();

      if (!abbr) {
        delete card.dataset.team;
        body.innerHTML = '<div class="tb-empty">Choose a team to see its roster and picks.</div>';
        excRow.hidden = true;
        rebuildTeamSelectOptions(); renderAllPanels(); changed();
        return;
      }

      card.dataset.team = abbr;
      logo.src = `/logos/sm/logo-${abbr.toLowerCase()}.webp`;
      logo.alt = '';
      excRow.hidden = false;
      body.innerHTML = '<div class="tb-empty">Loading…</div>';
      rebuildTeamSelectOptions();

      const yr = curYr();
      const [rosterText, picksJson, tpeJson] = await Promise.all([
        fetch(`/data/${abbr.toLowerCase()}-roster.csv`).then(r => r.ok ? r.text() : '').catch(() => ''),
        fetch(`/api/picks/${abbr}?claims=all`).then(r => r.ok ? r.json() : []).catch(() => []),
        fetch(`/api/trade-exceptions/${abbr}`).then(r => r.ok ? r.json() : []).catch(() => []),
      ]);
      if (slotTeam[slotId] !== abbr) return;   // the slot changed team while this loaded

      const roster = rosterText ? parseCSV(rosterText) : [];
      rosterData[abbr] = roster.map(r => {
        const bio = allBios[r.SLUG] || {};
        const sal = parseSalaryNum((bio.salaries || {})[yr]);
        const holdType = (bio.cap_holds || {})[yr];
        const capHold = _FA_HOLD_TYPES.includes(holdType) ? holdType : null;
        return {
          slug: r.SLUG, ovr: allOvr[r.SLUG] || 0, name: bio.name || r.SLUG, salary: sal, type: bio.type || 'player', capHold,
          pos: primaryPos(bio), age: ageOn(bio.dob), lock: tradeLocks[r.SLUG] || null,
        };
      }).filter(r => r.type !== 'dead')
        // Standard contracts first, then two-ways, then holds and rights; best first within each.
        .sort((a, b) => rank(a) - rank(b) || b.salary - a.salary || b.ovr - a.ovr);

      const picks = (Array.isArray(picksJson) ? picksJson : []).filter(p => !p.player && !p.legacy);
      picksData[abbr] = dedupeByGroup(picks, abbr).sort((a, b) => a.year - b.year || a.round - b.round);
      stepienData[abbr] = typeof computeStepienLocked === 'function' ? computeStepienLocked(picks, allPicks, abbr) : new Set();

      tpeData[abbr] = (Array.isArray(tpeJson) ? tpeJson : []).filter(e => !e.expired && e.remaining > 0);
      populateExceptionSelect(slotId, abbr);

      renderAllPanels();
      changed();
    }

    function rank(p) {
      if (p.capHold || p.type === 'draft-rights') return 2;
      return p.type === 'two-way' ? 1 : 0;
    }

    function populateExceptionSelect(slotId, abbr) {
      const sel = document.getElementById(`tb-exc-${slotId}`);
      Array.from(sel.options).forEach(o => { if (o.value.startsWith('tpe:')) o.remove(); });
      (tpeData[abbr] || []).forEach(e => {
        const opt = document.createElement('option');
        opt.value = `tpe:${e.id}`;
        opt.textContent = `Trade exception: ${fmtM(e.remaining)} (expires ${e.expires_date})`;
        sel.appendChild(opt);
      });
      if (window.UiSelect && UiSelect.refresh) UiSelect.refresh(sel);
    }

    function pickKey(p) { return `${p.year}-${p.round}-${p.orig}`; }

    function dedupeByGroup(picks, teamAbbr) {
      const groups = new Map();
      const out = [];
      picks.forEach(p => {
        if (!p.group_id) { out.push(p); return; }
        if (!groups.has(p.group_id)) groups.set(p.group_id, []);
        groups.get(p.group_id).push(p);
      });
      groups.forEach(members => {
        const leaves = members[0].leaves || [];
        const myLeafCount = leaves.filter(l => l.team === teamAbbr).length;
        if (myLeafCount > 1) { out.push(...members); return; }
        out.push(members.find(p => p.orig === teamAbbr) || members[0]);
      });
      return out;
    }

    // A pick the team holds outright: one owner, no swap, protection or ladder
    // on it. Only these can be swapped or newly protected; the API refuses
    // anything else (_pick_swap_problems), this just keeps the menus honest.
    function isOutright(p, abbr) {
      if (p.group_id || (p.leaves && p.leaves.length) || p.ladder || p.ladder_fallback_of) return false;
      return p.owner === abbr || (p.owner === '?' && p.orig === abbr);
    }

    function roundLabel(r) { return r === 1 ? '1st' : '2nd'; }

    // The one band of a protected pick this team holds, or null. A top-4
    // protected 1st is two bands: the protecting team's 1-4 and the
    // receiver's 5-60. Sending your band to the team with the rest removes
    // the protection; sending it with a smaller threshold lowers it.
    const BAND_RE = /^protected band (\d+)-(\d+)$/;
    function myBand(p, abbr) {
      const mine = (p.leaves || []).filter(l => l.team === abbr);
      const m = mine.length === 1 && BAND_RE.exec(mine[0].description || '');
      return m ? { min: +m[1], max: +m[2] } : null;
    }
    // The one team holding every other band, or null.
    function restHolder(p, abbr) {
      const others = new Set((p.leaves || []).filter(l => l.team !== abbr).map(l => l.team));
      return others.size === 1 ? [...others][0] : null;
    }
    // The protection this team holds on a pick it owes: a band, or a ladder
    // (keeps the pick if it lands in the top N, else owes a fallback). Null
    // when it holds neither. `rest`: the team the pick goes to otherwise.
    function myProtection(p, abbr) {
      const band = myBand(p, abbr);
      if (band) return { ...band, rest: restHolder(p, abbr) };
      const L = p.ladder;
      if (L && L.from === abbr && L.protect_top) return { min: p.round === 1 ? 1 : 31, max: L.protect_top, rest: L.to, ladder: true };
      return null;
    }
    // What sending this protection to `dest` does, in words, or '' if it's
    // just a band changing hands. Mirrors _describe_pick_claims in the API.
    function bandEffect(p, abbr, dest, top) {
      const band = myProtection(p, abbr);
      if (!band || !dest || band.rest !== dest) return '';
      if (!top) return 'Protection removed';
      return p.round === 1 && band.min === 1 ? `Protection lowered to top ${top}` : `Protection lowered to picks ${band.min}-${top}`;
    }

    function slotOf(abbr) { return teamSlots.find(id => slotTeam[id] === abbr); }

    function pickLeafId(p, teamAbbr) {
      const mine = (p.leaves || []).filter(l => l.team === teamAbbr);
      return mine.length === 1 ? mine[0].leaf_id : null;
    }

    function pickLabel(p, teamAbbr) {
      const rnd = p.round === 1 ? '1st' : '2nd';
      const base = `${p.year} ${rnd}`;
      const mine = (p.leaves || []).filter(l => l.team === teamAbbr);
      const band = myProtection(p, teamAbbr);
      if (band && band.rest && (band.ladder || band.min === 1 || band.min === 31)) {
        return `${base} (${p.orig}) · your protection, picks ${band.min}-${band.max} · rest is ${band.rest}'s`;
      }
      if (mine.length) {
        const desc = mine.map(l => l.description).join(' / ');
        return `${base} · ${p.orig} orig · ${desc}`;
      }
      if (p.orig !== teamAbbr) return `${base} · from ${p.orig}`;
      return base;
    }

    // The short form the deal panel uses: "2028 1st (BOS)".
    function pickShort(p, teamAbbr) {
      return `${p.year} ${roundLabel(p.round)}${p.orig !== teamAbbr ? ` (${p.orig})` : ''}`;
    }

    function defaultYear1(slug) {
      const bio = allBios[slug] || {};
      const seasons = Object.keys(bio.salaries || {}).filter(s => s < curYr()).sort();
      return seasons.length ? parseSalaryNum(bio.salaries[seasons[seasons.length - 1]]) : 3000000;
    }

    function ensureSignTerms(slug) {
      if (signTerms[slug]) return signTerms[slug];
      const y1 = defaultYear1(slug) || 3000000;
      const maxStep = Math.round(y1 * 0.05);
      signTerms[slug] = {
        years: 3,
        salaries: [y1, y1 + maxStep, y1 + 2 * maxStep],
        birdType: 'EQVFA',
        method: '',
      };
      return signTerms[slug];
    }

    function buildSignForm(slug, slotId, teamAbbr, yr) {
      const terms = ensureSignTerms(slug);
      const wrap = el(`<div class="tb-sat"><div class="tb-sat-title">Sign-and-trade terms</div></div>`);

      const row1 = el('<div class="tb-sat-row"></div>');
      const yrsSel = el(`<select aria-label="Years">${[3, 4].map(n => `<option value="${n}"${terms.years === n ? ' selected' : ''}>${n} years</option>`).join('')}</select>`);
      yrsSel.addEventListener('change', () => {
        const n = +yrsSel.value;
        const maxStep = Math.round(terms.salaries[0] * 0.05);
        while (terms.salaries.length < n) terms.salaries.push(terms.salaries[terms.salaries.length - 1] + maxStep);
        terms.salaries.length = n;
        terms.years = n;
        renderPanel(slotId, teamAbbr, yr);
        changed();
      });
      const birdSel = el(`<select aria-label="Bird rights">${[['EQVFA', 'Early Bird (EQVFA)'], ['QVFA', 'Full Bird (QVFA)']]
        .map(([v, t]) => `<option value="${v}"${terms.birdType === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`);
      birdSel.addEventListener('change', () => { terms.birdType = birdSel.value; changed(); });
      const methodSel = el(`<select aria-label="Funded by">${[['', 'Cap space'], ['room_exception', 'Room Exception'], ['bae', 'Bi-Annual Exception']]
        .map(([v, t]) => `<option value="${v}"${terms.method === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`);
      methodSel.addEventListener('change', () => { terms.method = methodSel.value; changed(); });
      row1.append(yrsSel, birdSel, 'Funded by', methodSel);
      wrap.appendChild(row1);

      const row2 = el('<div class="tb-sat-row"></div>');
      let season = yr;
      for (let i = 0; i < terms.years; i++) {
        const input = el(`<input type="number" class="ui-input" step="1000" aria-label="${season} salary" value="${terms.salaries[i] || 0}">`);
        const idx = i;
        input.addEventListener('input', () => { terms.salaries[idx] = +input.value || 0; changed(); });
        row2.append(season, input);
        season = seasonAfter(season);
      }
      wrap.appendChild(row2);
      wrap.addEventListener('click', e => e.stopPropagation());
      return wrap;
    }

    function renderAllPanels() {
      teamSlots.forEach(slotId => {
        const abbr = slotTeam[slotId];
        if (abbr && rosterData[abbr]) renderPanel(slotId, abbr, curYr());
      });
    }

    // Where a ticked asset goes. With two teams it's the other one, and
    // nothing is shown; with three or more it's a required choice.
    function buildDestSelect(slotId, others, selMap, key) {
      if (others.length <= 1) {
        selMap.set(key, others[0] || null);
        return null;
      }
      if (selMap.get(key) && !others.includes(selMap.get(key))) selMap.set(key, null);
      const dest = el(`<select class="tb-dest" aria-label="Send to">
        <option value="">Choose…</option>
        ${others.map(ab => `<option value="${ab}" data-img="/logos/sm/logo-${ab.toLowerCase()}.webp">${ab}</option>`).join('')}
      </select>`);
      dest.value = selMap.get(key) || '';
      dest.addEventListener('change', () => {
        selMap.set(key, dest.value || null);
        // A pick's destination decides what sending a protection band does.
        renderAllPanels();
        changed();
      });
      return dest;
    }

    function optsRow(need) {
      const row = el(`<div class="tb-opts${need ? ' need' : ''}"></div>`);
      row.addEventListener('click', e => e.stopPropagation());
      return row;
    }

    function renderPanel(slotId, abbr, yr) {
      const body = document.getElementById(`tb-body-${slotId}`);
      const scroll = body.scrollTop;
      body.innerHTML = '';
      const roster = rosterData[abbr] || [];
      const picks = picksData[abbr] || [];
      const others = otherAssignedTeams(slotId);
      const sel = selections[slotId];

      if (!roster.length && !picks.length) { body.innerHTML = '<div class="tb-empty">No roster data.</div>'; return; }

      if (roster.length) {
        body.appendChild(el(`<div class="tb-sec"><span></span><span>Players</span><span>Pos</span><span>OVR</span><span class="age">Age</span><span>${esc(yr)}</span></div>`));
        roster.forEach(p => {
          const on = sel.players.has(p.slug);
          const locked = !!p.lock && !on;
          const row = el(`<label class="tb-row${on ? ' on' : ''}${locked ? ' locked' : ''}">
            <input type="checkbox"${on ? ' checked' : ''}${locked ? ' disabled' : ''}>
            <span class="nm">${esc(displayName(p.name))}${typeTag(p)}</span>
            <span class="c">${esc(p.pos || '')}</span>
            <span class="c">${ovrBadge(p.ovr)}</span>
            <span class="c age">${p.age ?? ''}</span>
            <span class="c">${p.salary ? fmtM(p.salary) : '—'}</span>
            ${p.lock ? `<span class="tb-why">${ICON('lock')} ${esc(p.lock.reason)}</span>` : ''}
          </label>`);
          row.querySelector('input').addEventListener('change', e => {
            if (e.target.checked) sel.players.set(p.slug, sel.players.get(p.slug) || null);
            else sel.players.delete(p.slug);
            renderAllPanels();
            changed();
          });
          body.appendChild(row);

          if (on) {
            const dest = buildDestSelect(slotId, others, sel.players, p.slug);
            if (dest || p.capHold) {
              const o = optsRow(dest && !sel.players.get(p.slug));
              if (dest) o.append(el('<span class="lbl">Send to</span>'), dest);
              if (p.capHold) o.appendChild(buildSignForm(p.slug, slotId, abbr, yr));
              body.appendChild(o);
            }
          }
        });
      }

      if (picks.length) {
        body.appendChild(el('<div class="tb-sec picks"><span>Draft picks</span></div>'));
        const stepien = stepienData[abbr] || new Set();
        picks.forEach(p => {
          const key = pickKey(p);
          const on = sel.picks.has(key);
          const frozen = !!p.frozen && !on;
          const stepienNote = !on || p.round !== 1 ? '' : stepien.has(`${p.round}:${p.year}:${p.orig}`)
            ? `Stepien rule: ${abbr} needs a ${p.year} 1st back, or this fails` : '';
          const frozenWhy = String(p.frozen_reason || '').replace(/\s*\(§[^)]*\)/g, '').trim() || 'Frozen';
          const row = el(`<label class="tb-row pick${on ? ' on' : ''}${frozen ? ' locked' : ''}">
            <input type="checkbox"${on ? ' checked' : ''}${frozen ? ' disabled' : ''}>
            <span class="nm">${esc(pickLabel(p, abbr))}</span>
            ${window.PickHistory ? PickHistory.button(p.year, p.round, p.orig) : ''}
            ${p.frozen ? `<span class="tb-why">${ICON('lock')} ${esc(frozenWhy)}</span>` : ''}
            ${stepienNote ? `<span class="tb-why warn">${ICON('warning')} ${esc(stepienNote)}</span>` : ''}
          </label>`);
          row.querySelector('input').addEventListener('change', e => {
            if (e.target.checked) sel.picks.set(key, sel.picks.get(key) || null);
            else { sel.picks.delete(key); sel.protections.delete(key); protectOpen.delete(key); }
            renderAllPanels();
            changed();
          });
          body.appendChild(row);

          if (on) {
            const dest = buildDestSelect(slotId, others, sel.picks, key);
            const band = myProtection(p, abbr);
            const canProtect = band || (p.round === 1 && isOutright(p, abbr));
            if (!dest && !canProtect) return;
            const o = optsRow(dest && !sel.picks.get(key));
            if (dest) o.append(el('<span class="lbl">Send to</span>'), dest);
            if (canProtect) {
              if (protectOpen.has(key) || sel.protections.has(key)) {
                o.appendChild(buildProtectInput(sel, key, band));
                const effect = band && bandEffect(p, abbr, sel.picks.get(key), sel.protections.get(key));
                if (effect) o.appendChild(el(`<span class="tb-note">${esc(effect)}: ${sel.picks.get(key)} ${sel.protections.get(key) ? 'gets more of' : 'gets'} this pick${sel.protections.get(key) ? '' : ' unprotected'}</span>`));
              } else {
                const add = el(`<button type="button" class="tb-link">+ ${band ? 'keep part of your protection' : 'protect'}</button>`);
                add.addEventListener('click', () => { protectOpen.add(key); renderPanel(slotId, abbr, yr); });
                o.appendChild(add);
              }
            }
            body.appendChild(o);
          }
        });
      }

      renderSwaps(body, slotId, abbr, others);
      body.scrollTop = scroll;
    }

    // `band`: the team is sending its band of a protected pick, and may keep
    // the top of it. The threshold must fall inside the band.
    function buildProtectInput(sel, key, band) {
      const lo = band ? band.min : 1, hi = band ? band.max - 1 : 29;
      const wrap = el(`<label class="tb-protect">${band ? `Keep picks ${lo} through` : 'Protected top'}
        <input type="number" class="ui-input" min="${lo}" max="${hi}" placeholder="${band ? 'all' : 'none'}" value="${sel.protections.get(key) || ''}"></label>`);
      const input = wrap.querySelector('input');
      // A band re-renders its note, which would steal focus mid-typing.
      input.addEventListener(band ? 'change' : 'input', () => {
        const n = parseInt(input.value, 10);
        if (n >= lo && n <= hi) sel.protections.set(key, n); else sel.protections.delete(key);
        if (band) renderAllPanels();
        changed();
      });
      return wrap;
    }

    // ── Pick swaps ───────────────────────────────────────────────────────────
    // This team gives another the right to swap picks: its pick against theirs,
    // same year and round. The other team ends with the better of the two.
    // Neither pick moves now, so a swap is its own asset, not a checked pick.

    function swapPickOptions(abbr, exclude, match) {
      return (picksData[abbr] || []).filter(p =>
        isOutright(p, abbr) && !p.frozen && !exclude.has(pickKey(p))
        && (!match || (p.year === match.year && p.round === match.round)));
    }

    function takenBySlot(slotId, skipSwap) {
      const sel = selections[slotId];
      const taken = new Set(sel ? sel.picks.keys() : []);
      if (sel) sel.swaps.forEach(sw => { if (sw !== skipSwap && sw.mine) taken.add(sw.mine); });
      teamSlots.forEach(id => {
        (selections[id] ? selections[id].swaps : []).forEach(sw => {
          if (sw !== skipSwap && sw.theirs && sw.dest === slotTeam[slotId]) taken.add(sw.theirs);
        });
      });
      return taken;
    }

    function pickSelect(options, value, placeholder, onChange, labelFor) {
      const s = el(`<select aria-label="${esc(placeholder)}"><option value="">${esc(placeholder)}</option>
        ${options.map(p => `<option value="${pickKey(p)}">${esc(labelFor(p))}</option>`).join('')}</select>`);
      s.value = options.some(p => pickKey(p) === value) ? value : '';
      s.addEventListener('change', () => onChange(s.value || ''));
      return s;
    }

    function renderSwaps(body, slotId, abbr, others) {
      const sel = selections[slotId];
      if (!others.length) { sel.swaps = []; return; }
      sel.swaps.forEach(sw => {
        if (sw.dest && !others.includes(sw.dest)) { sw.dest = null; sw.theirs = ''; }
        if (!sw.dest && others.length === 1) sw.dest = others[0];
      });
      if (!sel.swaps.length && !swapPickOptions(abbr, new Set()).length) return;

      const wrap = el('<div class="tb-swaps"></div>');
      const rerender = () => { renderAllPanels(); changed(); };

      sel.swaps.forEach(sw => {
        const box = el(`<div class="tb-swap"><div class="tb-swap-head"><span>${sw.dest ? `${sw.dest} gets the right to swap` : 'Swap rights'}</span>
          <button type="button" class="tb-rm" aria-label="Remove swap" title="Remove swap">${ICON('x')}</button></div></div>`);
        box.querySelector('button').addEventListener('click', () => { sel.swaps = sel.swaps.filter(x => x !== sw); rerender(); });

        const mineOpts = swapPickOptions(abbr, takenBySlot(slotId, sw));
        box.appendChild(pickSelect(mineOpts, sw.mine, `${abbr}'s pick…`, v => {
          sw.mine = v;
          const m = mineOpts.find(p => pickKey(p) === v);
          const t = sw.dest && (picksData[sw.dest] || []).find(p => pickKey(p) === sw.theirs);
          if (!m || !t || t.year !== m.year || t.round !== m.round) sw.theirs = '';
          rerender();
        }, p => pickLabel(p, abbr)));

        if (others.length > 1) {
          const dest = el(`<select aria-label="Swap with"><option value="">Swap with which team…</option>
            ${others.map(ab => `<option value="${ab}">${esc(TEAMS[ab] || ab)}</option>`).join('')}</select>`);
          dest.value = sw.dest || '';
          dest.addEventListener('change', () => { sw.dest = dest.value || null; sw.theirs = ''; rerender(); });
          box.appendChild(dest);
        }

        const mine = mineOpts.find(p => pickKey(p) === sw.mine);
        if (sw.dest && mine) {
          const destSlot = slotOf(sw.dest);
          const theirOpts = swapPickOptions(sw.dest, destSlot ? takenBySlot(destSlot, sw) : new Set(), mine);
          if (theirOpts.length) {
            box.appendChild(pickSelect(theirOpts, sw.theirs, `for ${sw.dest}'s ${mine.year} ${roundLabel(mine.round)}…`,
              v => { sw.theirs = v; rerender(); }, p => pickLabel(p, sw.dest)));
          } else {
            sw.theirs = '';
          }
          box.appendChild(el(`<div class="tb-swap-note">${esc(theirOpts.length
            ? `${sw.dest} ends with the better of the two picks, ${abbr} with the worse.`
            : `${sw.dest} holds no ${mine.year} ${roundLabel(mine.round)} outright, so there's nothing to swap against.`)}</div>`));
        }
        wrap.appendChild(box);
      });

      const add = el('<button type="button" class="tb-link">+ swap: give a pick swap</button>');
      add.addEventListener('click', () => {
        sel.swaps.push({ mine: '', dest: others.length === 1 ? others[0] : null, theirs: '' });
        rerender();
      });
      wrap.appendChild(add);
      body.appendChild(wrap);
    }

    function swapPicks(slotId, sw) {
      const abbr = slotTeam[slotId];
      const mine = (picksData[abbr] || []).find(p => pickKey(p) === sw.mine);
      const theirs = sw.dest && (picksData[sw.dest] || []).find(p => pickKey(p) === sw.theirs);
      return mine && theirs ? { mine, theirs } : null;
    }

    // ── Releases on the trade (§ 5.1) ────────────────────────────────────────
    // A player the team has and keeps out of the deal is released just before
    // the trade; one it receives here, right after, and only if it has room for
    // him first (the API's check says so when it doesn't). Each is an ordinary
    // release (normal payment schedule).

    function releasablePlayers(slotId) {
      const abbr = slotTeam[slotId];
      const sel = selections[slotId];
      // Only players under contract: draft rights and cap holds have nothing to release.
      const releasable = p => !p.capHold && p.type !== 'draft-rights';
      const incoming = [];
      teamSlots.forEach(other => {
        const from = slotTeam[other];
        if (other === slotId || !from) return;
        selections[other].players.forEach((dest, slug) => {
          if (dest !== abbr) return;
          const p = (rosterData[from] || []).find(x => x.slug === slug);
          if (!p || !releasable(p)) return;
          incoming.push({ slug, name: p.name, salary: p.salary, from });
        });
      });
      const kept = (rosterData[abbr] || []).filter(p => !sel.players.has(p.slug) && releasable(p))
        .map(p => ({ slug: p.slug, name: p.name, salary: p.salary, from: null }));
      return incoming.concat(kept);
    }

    function renderReleaseSections() {
      teamSlots.forEach(slotId => {
        const det = document.getElementById(`tb-rel-${slotId}`);
        if (!det) return;
        if (!slotTeam[slotId] || !rosterData[slotTeam[slotId]]) { det.innerHTML = ''; return; }
        const players = releasablePlayers(slotId);
        const rel = selections[slotId].releases;
        if (!restoring) rel.forEach(slug => { if (!players.some(p => p.slug === slug)) rel.delete(slug); });

        det.innerHTML = '';
        det.open = !!releaseOpen[slotId] || rel.size > 0;
        det.appendChild(el(`<summary>${rel.size ? `Release on the trade (${rel.size})` : 'Release someone on the trade'}</summary>`));
        det.ontoggle = () => { releaseOpen[slotId] = det.open; };
        players.forEach(p => {
          const on = rel.has(p.slug);
          const row = el(`<label class="tb-row${on ? ' on' : ''}">
            <input type="checkbox"${on ? ' checked' : ''}>
            <span class="nm">${esc(displayName(p.name))}${p.from ? `<small>from ${p.from}, if there's room</small>` : ''}</span>
            <span class="c"></span><span class="c"></span><span class="c age"></span>
            <span class="c">${p.salary ? fmtM(p.salary) : '—'}</span>
          </label>`);
          row.querySelector('input').addEventListener('change', e => {
            if (e.target.checked) rel.add(p.slug); else rel.delete(p.slug);
            releaseOpen[slotId] = true;
            changed();
          });
          det.appendChild(row);
        });
      });
    }

    function buildReleases() {
      const out = {};
      teamSlots.forEach(slotId => {
        const abbr = slotTeam[slotId];
        const rel = selections[slotId] && selections[slotId].releases;
        if (abbr && rel && rel.size) out[abbr] = Array.from(rel);
      });
      return out;
    }

    // ── The trade body ───────────────────────────────────────────────────────

    function buildTransfers() {
      const grouped = new Map();
      const push = (key, asset) => { if (!grouped.has(key)) grouped.set(key, []); grouped.get(key).push(asset); };
      teamSlots.forEach(slotId => {
        const from = slotTeam[slotId];
        if (!from) return;
        const sel = selections[slotId];
        sel.players.forEach((destAbbr, slug) => {
          if (destAbbr) push(`${from}→${destAbbr}`, { type: 'player', slug });
        });
        sel.picks.forEach((destAbbr, pkey) => {
          if (!destAbbr) return;
          const p = (picksData[from] || []).find(x => pickKey(x) === pkey);
          if (!p) return;
          const asset = { type: 'pick', year: p.year, round: p.round, orig: p.orig };
          const leafId = pickLeafId(p, from);
          if (leafId) asset.leaf_id = leafId;
          const top = sel.protections.get(pkey);
          if (top && ((p.round === 1 && isOutright(p, from)) || myProtection(p, from))) asset.protection = top;
          push(`${from}→${destAbbr}`, asset);
        });
        sel.swaps.forEach(sw => {
          const pair = swapPicks(slotId, sw);
          if (pair) push(`${from}→${sw.dest}`, { type: 'swap', year: pair.mine.year, round: pair.mine.round,
                                                 orig: pair.mine.orig, swap_orig: pair.theirs.orig });
        });
      });
      return Array.from(grouped.entries()).map(([key, assets]) => {
        const [from_team, to_team] = key.split('→');
        return { from_team, to_team, assets };
      });
    }

    function unassignedCount() {
      let n = 0;
      teamSlots.forEach(slotId => {
        if (!slotTeam[slotId]) return;
        const sel = selections[slotId];
        sel.players.forEach(dest => { if (!dest) n++; });
        sel.picks.forEach(dest => { if (!dest) n++; });
        sel.swaps.forEach(sw => { if (!swapPicks(slotId, sw)) n++; });
      });
      return n;
    }

    function buildTradeBody() {
      const exceptions = {};
      const tpe_usage = {};
      teamSlots.forEach(slotId => {
        const abbr = slotTeam[slotId];
        const val = excBySlot[slotId];
        if (!abbr || !val) return;
        if (val.startsWith('tpe:')) tpe_usage[abbr] = val.slice(4);
        else exceptions[abbr] = val;
      });

      const sign_and_trade_players = [];
      const sign_and_trade_signings = [];
      teamSlots.forEach(slotId => {
        const abbr = slotTeam[slotId];
        if (!abbr) return;
        (rosterData[abbr] || []).forEach(p => {
          if (!p.capHold || !selections[slotId].players.has(p.slug)) return;
          const terms = ensureSignTerms(p.slug);
          const salaries = {};
          let season = curYr();
          for (let i = 0; i < terms.years; i++) { salaries[season] = `$${terms.salaries[i] || 0}`; season = seasonAfter(season); }
          sign_and_trade_players.push(p.slug);
          sign_and_trade_signings.push({
            player: p.slug, team: abbr,
            contract: { type: 'player', salaries },
            signing_method: terms.method || null,
            bird_rights_type: terms.birdType,
          });
        });
      });
      return {
        transfers: buildTransfers(), exceptions, tpe_usage,
        is_sign_and_trade: sign_and_trade_players.length > 0, sign_and_trade_players, sign_and_trade_signings,
        releases: buildReleases(),
      };
    }

    // ── Live check ───────────────────────────────────────────────────────────

    // Every edit lands here: the cards' side effects, the URL, the deal panel,
    // then (debounced) the check.
    function changed() {
      if (restoring) return;
      const trc = document.getElementById('tb-trc-btn');
      if (trc.dataset.submitted === '1') {   // a different trade now: it can be proposed
        trc.dataset.submitted = '';
        trc.innerHTML = `${ICON('send')} ${sendLabel}`;
      }
      renderReleaseSections();
      renderTabs();
      syncUrl();
      if (opts.onChange) opts.onChange(summary());
      clearTimeout(validateTimer);
      const abbrs = teamSlots.map(id => slotTeam[id]).filter(Boolean);
      const missing = unassignedCount();
      if (abbrs.length < 2) idle('Pick two teams', 'Choose the teams in this trade.');
      else if (missing) idle('Not finished', `${missing} ticked item${missing > 1 ? 's need' : ' needs'} a team to go to, or both picks of a swap.`);
      else if (!buildTransfers().length) idle('Nothing moving yet', 'Tick a player or pick to send.');
      else {
        checkState = 'busy';
        validateTimer = setTimeout(runCheck, 250);
      }
      renderDeal();
    }

    function idle(title, msg) {
      checkState = 'idle';
      checkMsg = [title, msg];
      validateSeq++;   // drop any check still in flight
    }

    async function runCheck() {
      const abbrs = teamSlots.map(id => slotTeam[id]).filter(Boolean);
      const tradeBody = buildTradeBody();
      const seq = ++validateSeq;
      try {
        const res = await fetch('/api/validate/trade', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(tradeBody),
        });
        if (seq !== validateSeq) return;
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          checkState = 'error';
          checkMsg = ["Couldn't check", `The validator answered: ${typeof d.detail === 'string' ? d.detail : 'HTTP ' + res.status}`];
        } else {
          lastResult = { abbrs, data: await res.json(), tradeBody };
          checkState = 'done';
        }
      } catch (e) {
        if (seq !== validateSeq) return;
        checkState = 'error';
        checkMsg = ["Couldn't check", 'Network error: could not reach the validator.'];
      }
      renderDeal();
    }

    // ── The deal panel ───────────────────────────────────────────────────────

    // Who gets what: per team, what comes in and what goes out.
    function dealSides() {
      const sides = {};
      teamSlots.forEach(id => { if (slotTeam[id]) sides[slotTeam[id]] = { gets: [], sends: [] }; });
      const add = (from, to, text, player) => {
        if (to && sides[to]) sides[to].gets.push({ text, other: from, player });
        if (sides[from]) sides[from].sends.push({ text, other: to || '', player });
      };
      teamSlots.forEach(slotId => {
        const from = slotTeam[slotId];
        if (!from) return;
        const sel = selections[slotId];
        sel.players.forEach((dest, slug) => {
          const p = (rosterData[from] || []).find(x => x.slug === slug);
          if (p) add(from, dest, displayName(p.name) + (p.capHold ? ' (sign-and-trade)' : ''), p);
        });
        sel.picks.forEach((dest, key) => {
          const p = (picksData[from] || []).find(x => pickKey(x) === key);
          if (!p) return;
          const top = sel.protections.get(key);
          const effect = bandEffect(p, from, dest, top);
          add(from, dest, pickShort(p, from) + (effect ? ` · ${effect.toLowerCase()}` : top ? ` · top-${top} protected` : ''));
        });
        sel.swaps.forEach(sw => {
          const pair = swapPicks(slotId, sw);
          if (pair) add(from, sw.dest, `Right to swap ${pair.mine.year} ${roundLabel(pair.mine.round)}s`);
        });
      });
      return sides;
    }

    // The exception a team is absorbing salary into, in words ('' for none).
    function excLabel(t) {
      const slotId = slotOf(t);
      const exc = slotId ? excBySlot[slotId] : '';
      return !exc ? '' : exc.startsWith('tpe:') ? 'a trade exception' : (EXC_META[exc] || [exc])[0];
    }
    // Who a team cuts to make room, as display names.
    function cutNames(t) {
      const slotId = slotOf(t);
      return (slotId ? [...selections[slotId].releases] : []).map(slug => displayName((allBios[slug] || {}).name || slug));
    }

    function sidesHtml() {
      const sides = dealSides();
      const abbrs = Object.keys(sides);
      if (!abbrs.length) return '<div class="tb-side"><p class="none">Choose two teams to start.</p></div>';
      return abbrs.map(t => {
        const s = sides[t];
        const excName = excLabel(t);
        const relNames = cutNames(t);
        const li = (cls, k, x) => `<li class="${cls}"><span class="k">${k}</span><span>${esc(x.text)} <span class="from">${x.other ? `${cls === 'out' ? 'to' : 'from'} ${x.other}` : 'to: choose a team'}</span></span></li>`;
        const items = s.gets.map(x => li('in', 'Gets', x)).join('') + s.sends.map(x => li('out', 'Sends', x)).join('')
          + relNames.map(n => `<li class="out"><span class="k">Cuts</span><span>${esc(n)}</span></li>`).join('');
        return `<div class="tb-side" data-team="${t}">
          <div class="tb-side-h"><img src="/logos/sm/logo-${t.toLowerCase()}.webp" alt="">${esc(TEAMS[t] || t)}${excName ? `<small>using ${esc(excName)}</small>` : ''}</div>
          ${items ? `<ul>${items}</ul>` : '<p class="none">Nothing yet.</p>'}
        </div>`;
      }).join('');
    }

    // A check belongs to the team its id ends in (salary_matching_bos), the
    // team of the player it ends in (fa_signing_trade_freeze_<slug>), or the
    // team its message opens with. Anything else is about the whole trade.
    function teamOfCheck(c, abbrs, slugTeam) {
      const id = c.check || '';
      const m = /_([a-z]{3})$/.exec(id);
      if (m && abbrs.includes(m[1].toUpperCase())) return m[1].toUpperCase();
      for (const slug in slugTeam) if (id.endsWith('_' + slug)) return slugTeam[slug];
      const lead = /^([A-Z]{3})\b/.exec(c.message || '');
      if (lead && abbrs.includes(lead[1])) return lead[1];
      return '';
    }

    const SEC_RE = /§\s*(\d+)\.(\d+)([a-z]?)/;
    // The plain words for one check: the message with its § citation lifted
    // out (sec), slugs turned into names, and salary matching reworded off
    // the fact sheet. Shared by the deal panel and the trade image.
    function issueText(c, team, fs, slugNames) {
      let msg = String(c.message || '');
      const sec = SEC_RE.exec(msg);
      const t = (fs.teams || {})[team];
      if (!c.passed && (c.check || '').startsWith('salary_matching_') && t && t.max_incoming != null) {
        const over = fmtM(t.incoming_salary - t.max_incoming);
        msg = t.outgoing_salary
          ? `${team} takes in ${fmtM(t.incoming_salary)} but can take in at most ${fmtM(t.max_incoming)} for the ${fmtM(t.outgoing_salary)} it sends: ${over} over.`
          : `${team} takes in ${fmtM(t.incoming_salary)} and sends no salary back, so it can take in at most ${fmtM(t.max_incoming)}: ${over} over. Send salary back, or use an exception.`;
      } else {
        if (team) msg = msg.replace(new RegExp(`^${team}:\\s*`), '');
        msg = msg.replace(/\s*\(§\s*[\d.a-z/ ,§]+\)/g, '');
        for (const slug in slugNames) if (msg.includes(slug)) msg = msg.split(slug).join(slugNames[slug]);
      }
      return { msg, sec };
    }
    function issueHtml(c, team, fs, slugNames, kind) {
      const { msg, sec } = issueText(c, team, fs, slugNames);
      const link = sec ? ` <a href="/rulebook/#s${sec[1]}-${sec[2]}${sec[3]}" target="_blank" rel="noopener">Rule ${sec[1]}.${sec[2]}${sec[3]}</a>` : '';
      const icon = kind === 'pass' ? 'check' : kind === 'warning' ? 'warning' : 'x';
      return `<div class="tb-issue ${kind}">${ICON(icon)}<span>${esc(msg)}${link}</span></div>`;
    }

    function verdictParts() {
      if (checkState === 'idle') return { cls: 'idle', title: checkMsg[0], sub: checkMsg[1] };
      if (checkState === 'error') return { cls: 'illegal', title: checkMsg[0], sub: checkMsg[1] };
      if (checkState === 'busy' || !lastResult) return { cls: 'busy', title: 'Checking…', sub: 'Running the office’s trade checks.' };
      const checks = lastResult.data.checks || [];
      const errors = checks.filter(c => !c.passed && c.level !== 'warning').length;
      const warns = checks.filter(c => !c.passed && c.level === 'warning').length;
      if (!lastResult.data.legal || errors) return { cls: 'illegal', title: 'Not legal', sub: `${errors || 'A'} problem${errors === 1 ? '' : 's'} to fix${warns ? `, ${warns} warning${warns > 1 ? 's' : ''}` : ''}.` };
      if (warns) return { cls: 'warn', title: 'Legal', sub: `With ${warns} warning${warns > 1 ? 's' : ''} for the office to look at.` };
      return { cls: 'legal', title: 'Legal', sub: 'Every check the office runs passes.' };
    }

    function renderDeal() {
      document.getElementById('tb-deal-sides').innerHTML = sidesHtml();
      const v = verdictParts();
      const icon = v.cls === 'legal' ? ICON('check') : v.cls === 'illegal' && checkState === 'done' ? ICON('x') : v.cls === 'warn' ? ICON('warning') : '';
      let html = `<div class="tb-verdict ${v.cls}" aria-live="polite"><b>${icon}${esc(v.title)}</b><span>${esc(v.sub)}</span></div>`;

      if (checkState === 'done' && lastResult) {
        const { abbrs, data } = lastResult;
        const fs = data.fact_sheet || {};
        const slugTeam = {}, slugNames = {};
        abbrs.forEach(t => (rosterData[t] || []).forEach(p => { slugTeam[p.slug] = t; slugNames[p.slug] = displayName(p.name); }));
        const groups = new Map();
        const passed = [];
        (data.checks || []).forEach(c => {
          if (c.passed) { passed.push(c); return; }
          const t = teamOfCheck(c, abbrs, slugTeam);
          if (!groups.has(t)) groups.set(t, []);
          groups.get(t).push(c);
        });
        if (groups.size) {
          const order = [...groups.keys()].sort((a, b) => (a === '') - (b === '') || abbrs.indexOf(a) - abbrs.indexOf(b));
          html += '<div class="tb-issues">' + order.map(t => {
            const head = t ? `<div class="tb-issue-team"><span class="ui-chip ui-chip--sm ui-chip--team" data-team="${t}">${t}</span></div>`
                           : '<div class="tb-issue-team"><span class="ui-chip ui-chip--sm">Whole trade</span></div>';
            return head + groups.get(t).map(c => issueHtml(c, t, fs, slugNames, c.level === 'warning' ? 'warning' : 'error')).join('');
          }).join('') + '</div>';
        }
        if (passed.length) {
          html += `<details class="tb-passed"><summary>${passed.length} check${passed.length > 1 ? 's' : ''} passed</summary>`
            + passed.map(c => issueHtml(c, teamOfCheck(c, abbrs, slugTeam), fs, slugNames, 'pass')).join('') + '</details>';
        }
      }
      document.getElementById('tb-deal-verdict').innerHTML = html;

      // The drawer's bar, under 1000px.
      const abbrs = teamSlots.map(id => slotTeam[id]).filter(Boolean);
      const moving = teamSlots.reduce((n, id) => n + (slotTeam[id] ? selections[id].players.size + selections[id].picks.size + selections[id].swaps.length : 0), 0);
      document.getElementById('tb-deal-bar').innerHTML = `<b class="${v.cls}">${esc(checkState === 'done' ? v.title : checkState === 'busy' ? 'Checking…' : 'The deal')}</b>`
        + `<span>${esc(abbrs.join(' ⇄ ') || 'No teams yet')}${moving ? ` · ${moving} moving` : ''}</span>${ICON('chevron')}`;

      // Proposing is for a front office in the deal (any role for a party team,
      // the same check POST /api/trade-requests makes); hidden for anyone else.
      const roles = me.roles || [];
      const party = abbrs.some(ab => roles.includes('admin') || roles.includes(ab.toLowerCase()));
      const trc = document.getElementById('tb-trc-btn');
      if (trc.dataset.submitted !== '1') {
        trc.hidden = !party && !counter;
        trc.disabled = checkState !== 'done';
      }
      document.getElementById('tb-note-wrap').hidden = trc.hidden || trc.dataset.submitted === '1';
      abbrs.filter(ab => roles.includes('admin') || roles.includes(ab.toLowerCase())).forEach(loadExtDrafts);
      renderExt();
      const ready = checkState === 'done' && !!lastResult;
      document.getElementById('tb-export-btn').disabled = !ready;
      document.getElementById('tb-sheet-btn').disabled = !ready;
      document.getElementById('tb-img-btn').disabled = !ready;
      document.getElementById('tb-imgdl-btn').disabled = !ready;
    }

    // ── The trade in the URL ─────────────────────────────────────────────────

    function b64url(s) { return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
    function unb64url(s) { return decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))); }

    function serialize() {
      const s = [];
      const st = {};
      let any = false;
      teamSlots.forEach(id => {
        const t = slotTeam[id];
        if (!t) return;
        const sel = selections[id];
        const o = { t };
        if (excBySlot[id]) { o.x = excBySlot[id]; any = true; }
        if (sel.players.size) o.p = [...sel.players].map(([k, v]) => [k, v || '']);
        if (sel.picks.size) o.k = [...sel.picks].map(([k, v]) => [k, v || '', sel.protections.get(k) || 0]);
        if (sel.swaps.length) o.w = sel.swaps.map(w => [w.mine, w.dest || '', w.theirs]);
        if (sel.releases.size) o.r = [...sel.releases];
        if (o.p || o.k || o.w || o.r) any = true;
        (o.p || []).forEach(([slug]) => { if (signTerms[slug] && (rosterData[t] || []).some(p => p.slug === slug && p.capHold)) st[slug] = signTerms[slug]; });
        s.push(o);
      });
      return any ? { s, st } : null;
    }

    function syncUrl() {
      if (!opts.syncUrl || restoring) return;
      const teams = teamSlots.map(id => slotTeam[id]).filter(Boolean);
      const d = serialize();
      const q = new URLSearchParams();
      if (teams.length) q.set('teams', teams.join(','));
      if (d) q.set('d', b64url(JSON.stringify(d)));
      // The version too: edits to terms that have since changed are not reused.
      if (counter) { q.set('counter', counter.id); q.set('v', counter.version || 1); }
      const url = location.pathname + (q.toString() ? '?' + q.toString().replace(/%2C/g, ',') : '') + location.hash;
      if (url !== location.pathname + location.search + location.hash) history.replaceState(null, '', url);
    }

    // A trade request's trade in the same shape serialize() makes.
    function stateOfTrade(trade, parties) {
      const st = {};
      (trade.sign_and_trade_signings || []).forEach(x => {
        const sal = (x.contract || {}).salaries || {};
        const salaries = Object.keys(sal).sort().map(y => parseSalaryNum(sal[y]));
        st[x.player] = { years: salaries.length, salaries, birdType: x.bird_rights_type || 'EQVFA', method: x.signing_method || '' };
      });
      const s = parties.map(t => {
        const tpe = (trade.tpe_usage || {})[t];
        const o = { t, x: tpe ? `tpe:${tpe}` : (trade.exceptions || {})[t] || '', p: [], k: [], w: [],
                    r: ((trade.releases || {})[t] || []).slice() };
        (trade.transfers || []).filter(tr => tr.from_team === t).forEach(tr => tr.assets.forEach(a => {
          if (a.type === 'player') o.p.push([a.slug, tr.to_team]);
          else if (a.type === 'swap') o.w.push([pickKey(a), tr.to_team, pickKey({ ...a, orig: a.swap_orig })]);
          else o.k.push([pickKey(a), tr.to_team, a.protection || 0]);
        }));
        return o;
      });
      return { s, st };
    }

    function restore(d) {
      if (!d || !Array.isArray(d.s)) return;
      restoring = true;
      Object.assign(signTerms, d.st || {});
      d.s.forEach(o => {
        const id = slotOf(o.t);
        if (!id) return;
        const sel = selections[id];
        const roster = rosterData[o.t] || [], picks = picksData[o.t] || [];
        if (o.x) {
          const ex = document.getElementById(`tb-exc-${id}`);
          if ([...ex.options].some(op => op.value === o.x)) {
            ex.value = o.x; excBySlot[id] = o.x;
            document.getElementById(`tb-excrow-${id}`).classList.add('on');
            if (window.UiSelect && UiSelect.refresh) UiSelect.refresh(ex);
          }
        }
        (o.p || []).forEach(([slug, dest]) => { if (roster.some(p => p.slug === slug)) sel.players.set(slug, dest || null); });
        (o.k || []).forEach(([key, dest, top]) => {
          if (!picks.some(p => pickKey(p) === key)) return;
          sel.picks.set(key, dest || null);
          if (top) sel.protections.set(key, top);
        });
        (o.w || []).forEach(([mine, dest, theirs]) => sel.swaps.push({ mine, dest: dest || null, theirs }));
        (o.r || []).forEach(slug => sel.releases.add(slug));
      });
      restoring = false;
      renderAllPanels();
      changed();
      const count = o => ['p', 'k', 'w', 'r'].reduce((n, k) => n + (o[k] || []).length, 0);
      const wanted = d.s.reduce((n, o) => n + count(o), 0);
      const now = serialize();
      const got = now ? now.s.reduce((n, o) => n + count(o), 0) : 0;
      if (counter && got < wanted) setExportStatus('Something in this trade has moved since it was proposed, so it was left out here.', true);
    }

    // ── Actions ──────────────────────────────────────────────────────────────

    function closeMore() {
      document.getElementById('tb-more').hidden = true;
      document.getElementById('tb-more-btn').setAttribute('aria-expanded', 'false');
    }

    async function copyLink() {
      closeMore();
      syncUrl();
      try {
        await navigator.clipboard.writeText(location.href);
        setExportStatus('Link copied. Anyone who opens it sees this trade.');
      } catch (e) {
        setExportStatus(`Copy this link: <a href="${esc(location.href)}">${esc(location.href)}</a>`);
      }
    }

    // ── Extend-and-trade (§ 6.2) ─────────────────────────────────────────────

    // A team's extend-and-trade drafts that no trade uses yet, by team. A trade
    // sending one of those players can be made to depend on him agreeing.
    const extDrafts = {};
    let extOff = new Set();   // proposal ids the member unticked

    function loadExtDrafts(ab) {
      if (extDrafts[ab]) return;
      extDrafts[ab] = [];
      const token = localStorage.getItem('nbn_token');
      if (!token) return;
      fetch(`/api/poext/proposals?team=${ab}&status=draft`, { headers: { Authorization: `Bearer ${token}` } })
        .then(r => (r.ok ? r.json() : []))
        .then(ps => { extDrafts[ab] = ps.filter(p => p.kind === 'extend_and_trade' && !p.trade); renderExt(); })
        .catch(() => { delete extDrafts[ab]; });
    }

    // One extension to a trade, so ticking one unticks the rest.
    // A counter can't tie one on: the request already has its extension, or none.
    function extOffers() {
      if (counter) return [];
      return teamSlots.flatMap(id => (slotTeam[id] ? (extDrafts[slotTeam[id]] || []).filter(p => selections[id].players.has(p.player)) : []));
    }
    function chosenExt() { return extOffers().find(p => !extOff.has(p.id)) || null; }

    function renderExt() {
      const box = document.getElementById('tb-ext');
      const offers = extOffers(), chosen = chosenExt();
      box.hidden = !offers.length;
      box.innerHTML = offers.map(p => `<label><input type="checkbox" data-ext="${esc(p.id)}"${p === chosen ? ' checked' : ''}>
        <span>Only if ${esc(nbnPlayerName(allBios[p.player]?.name || p.player))} agrees to this extension: ${esc(summarizeContract(p.contract))}</span></label>`).join('');
      box.querySelectorAll('[data-ext]').forEach(cb => cb.addEventListener('change', () => {
        extOff = new Set(offers.map(p => p.id));
        if (cb.checked) extOff.delete(cb.dataset.ext);
        changed();
      }));
    }

    function onSubmitClick() {
      if (!lastResult) return;
      const { data, tradeBody } = lastResult;
      const checks = data.checks || [];
      const badReleases = checks.filter(c => !c.passed && (c.check || '').startsWith('trade_release_'));
      if (badReleases.length) {
        alert(`A release in this trade can't happen, so it could never be finalized:\n\n${badReleases.map(c => `• ${c.message}`).join('\n')}\n\nFix or remove the release first.`);
        return;
      }
      if (!data.legal) {
        const failedMsgs = checks.filter(c => !c.passed && c.level !== 'warning').map(c => `• ${c.message}`).join('\n')
          || '(no specific check message; see the problems listed)';
        const ok = confirm(`This trade fails legality checks and could not be applied as-is:\n\n${failedMsgs}\n\n${counter ? 'Send it' : 'Propose it'} anyway?`);
        if (!ok) return;
      }
      const ext = chosenExt();
      propose(ext ? { ...tradeBody, extension_proposal_id: ext.id } : tradeBody);
    }

    // ── Spreadsheet export (unchanged) ───────────────────────────────────────

    function contractThru(slug, yr, satTerms) {
      if (satTerms) {
        let s = yr;
        for (let i = 1; i < satTerms.years; i++) s = seasonAfter(s);
        return s;
      }
      const bio = allBios[slug] || {};
      const seasons = Object.keys(bio.salaries || {})
        .filter(s => s >= yr && parseSalaryNum(bio.salaries[s]) > 0)
        .sort();
      if (!seasons.length) return '';
      const last = seasons[seasons.length - 1];
      const flag = _THRU_FLAG[(bio.cap_holds || {})[last]];
      return flag ? `${last} ${flag}` : last;
    }

    function collectExportBlocks() {
      const yr = curYr();
      const blocks = teamSlots.filter(id => slotTeam[id]).map(slotId => {
        const abbr = slotTeam[slotId];
        const sel = selections[slotId];

        const players = (rosterData[abbr] || [])
          .filter(p => sel.players.has(p.slug))
          .map(p => ({
            name: displayName(p.name) + (p.capHold ? ' (S&T)' : ''),
            to: sel.players.get(p.slug) || '?',
            salary: p.capHold ? ((signTerms[p.slug] || {}).salaries || [])[0] || 0 : p.salary,
            thru: contractThru(p.slug, yr, p.capHold ? signTerms[p.slug] : null),
          }));

        const picks = (picksData[abbr] || [])
          .filter(p => sel.picks.has(pickKey(p)))
          .map(p => {
            const mine = (p.leaves || []).filter(l => l.team === abbr);
            return {
              label: `${p.year} ${p.round === 1 ? '1st' : '2nd'}` + (p.orig !== abbr ? ` (${p.orig})` : ''),
              to: sel.picks.get(pickKey(p)) || '?',
              protections: bandEffect(p, abbr, sel.picks.get(pickKey(p)), sel.protections.get(pickKey(p)))
                           || mine.map(l => l.description).join(' / ')
                           || (sel.protections.get(pickKey(p)) ? `Top ${sel.protections.get(pickKey(p))} protected` : '')
                           || (p.protected ? `Top ${p.protected} protected` : ''),
            };
          });
        sel.swaps.forEach(sw => {
          const pair = swapPicks(slotId, sw);
          if (!pair) return;
          picks.push({
            label: `${pair.mine.year} ${roundLabel(pair.mine.round)} swap rights`,
            to: sw.dest,
            protections: `${sw.dest} gets the better of ${abbr}'s pick (${pair.mine.orig}) and ${sw.dest}'s (${pair.theirs.orig})`,
          });
        });

        const excVal = excBySlot[slotId] || '';
        const exceptions = [];
        if (excVal.startsWith('tpe:')) {
          const tpe = (tpeData[abbr] || []).find(e => String(e.id) === excVal.slice(4));
          if (tpe) exceptions.push({ label: `Trade Exception (exp. ${tpe.expires_date})`, amount: tpe.remaining });
        } else if (EXC_META[excVal]) {
          exceptions.push({ label: EXC_META[excVal][0], key: EXC_META[excVal][1] });
        }

        return { abbr, players, picks, exceptions, playersIn: [], picksIn: [] };
      });

      const byAbbr = Object.fromEntries(blocks.map(b => [b.abbr, b]));
      blocks.forEach(src => {
        src.players.forEach(p => {
          byAbbr[p.to]?.playersIn.push({ name: p.name, from: src.abbr, salary: p.salary, thru: p.thru });
        });
        src.picks.forEach(p => {
          byAbbr[p.to]?.picksIn.push({ label: p.label, from: src.abbr, protections: p.protections });
        });
      });
      return blocks;
    }

    function checkVerdict(checks) {
      const S = window.XLSXMini.S;
      if (checks.some(c => !c.passed && (c.level || 'error') === 'error')) return ['INVALID', S.INVALID];
      if (checks.some(c => !c.passed || c.level === 'warning')) return ['WARNING', S.WARN];
      return ['VALID', S.VALID];
    }

    function buildTradeWorkbook() {
      if (!lastResult) return null;
      const { data } = lastResult;
      const S = window.XLSXMini.S, ref = window.XLSXMini.cellRef;
      const fs = data.fact_sheet || {}, cl = fs.cap_levels || {};
      const season = fs.season || curYr();
      const allChecks = data.checks || [];

      const blocks = collectExportBlocks();
      const nB = blocks.length;
      const lastCol = nB * BLOCK_W - 1;

      const rows = [], merges = [], rowHeights = {};
      const cols = [];
      for (let b = 0; b < nB; b++) cols.push(...BLOCK_COL_W);

      const put = (r, c, v, s) => {
        while (rows.length <= r) rows.push([]);
        rows[r][c] = { v: v === undefined || v === null ? '' : v, s };
      };
      const band = (r, c0, c1, v, s) => {
        for (let c = c0; c <= c1; c++) put(r, c, c === c0 ? v : '', s);
        if (c1 > c0) merges.push(`${ref(r, c0)}:${ref(r, c1)}`);
      };
      const bandRect = (r0, r1, c0, c1, v, s) => {
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) put(r, c, (r === r0 && c === c0) ? v : '', s);
        merges.push(`${ref(r0, c0)}:${ref(r1, c1)}`);
      };

      const [verdictText, verdictStyle] = data.legal ? ['VALID', S.VALID] : ['INVALID', S.INVALID];
      bandRect(0, 2, 0, 1, verdictText, verdictStyle);
      bandRect(0, 2, 2, lastCol, 'NBN TRADE MACHINE', S.TITLE);
      [0, 1, 2].forEach(r => { rowHeights[r] = 22; });

      band(3, 0, lastCol,
           `${season} season · ${blocks.map(b => b.abbr).join(' / ')} · generated ${window.nbnFormatDateTime(new Date())}`,
           S.TEXT_CENTER);

      const nOut     = Math.max(1, ...blocks.map(b => b.players.length));
      const nIn      = Math.max(1, ...blocks.map(b => b.playersIn.length));
      const nPickOut = Math.max(1, ...blocks.map(b => b.picks.length));
      const nPickIn  = Math.max(1, ...blocks.map(b => b.picksIn.length));
      const nExc     = Math.max(1, ...blocks.map(b => b.exceptions.length));

      const teamNotes = {};
      blocks.forEach(b => {
        const suffix = '_' + b.abbr.toLowerCase();
        teamNotes[b.abbr] = allChecks
          .filter(c => (c.check || '').endsWith(suffix))
          .filter(c => !c.passed || c.level === 'warning')
          .map(c => c.message);
      });
      const nNotes = Math.max(1, ...Object.values(teamNotes).map(n => n.length));

      const R_TEAM    = 5;
      const R_OUT     = R_TEAM + 1;
      const R_IN      = R_OUT     + 1 + nOut     + 1;
      const R_PICKOUT = R_IN      + 1 + nIn      + 1;
      const R_PICKIN  = R_PICKOUT + 1 + nPickOut + 1;
      const R_EXC     = R_PICKIN  + 1 + nPickIn  + 1;
      const R_SUM     = R_EXC     + 1 + nExc     + 1;

      const exHolds = t => t.projected_salary_ex_holds ?? t.projected_salary;

      const SUMMARY = [
        ['Total Outgoing',  t => [t.outgoing_salary, S.MONEY]],
        ['Unaggregated',    t => [t.unaggregated_outgoing, S.MONEY]],
        ['Total Incoming',  t => [t.incoming_salary, S.MONEY]],
        ['Change',          t => [t.incoming_salary - t.outgoing_salary, S.MONEY]],
        ['Max Incoming',    t => t.max_incoming == null ? ['n/a', S.TEXT_CENTER] : [t.max_incoming, S.MONEY]],
        ['Need Aggregate',  t => [t.needs_aggregation ? 'Yes' : 'No', t.needs_aggregation ? S.WARN : S.TEXT_CENTER]],
        null,
        ['Current Salary',  t => [t.current_salary, S.MONEY]],
        ['New Salary',      t => [t.projected_salary, S.MONEY_BOLD]],
        ['Roster After',    t => [`${t.standard_count_after} / 15`, S.TEXT_CENTER]],
        ['Hard Capped At',  t => [HC_LABEL[t.hard_cap_level] || 'None', S.TEXT_CENTER]],
        ['Apron (Post)',    t => [HC_LABEL[t.apron_after] || 'None', S.TEXT_CENTER]],
        ['Cap Space',       t => cl.cap    == null ? ['n/a', S.TEXT_CENTER] : [cl.cap - t.projected_salary, S.MONEY]],
        ['Apron 1 Space',   t => cl.apron1 == null ? ['n/a', S.TEXT_CENTER] : [cl.apron1 - exHolds(t), S.MONEY]],
        ['Apron 2 Space',   t => cl.apron2 == null ? ['n/a', S.TEXT_CENTER] : [cl.apron2 - exHolds(t), S.MONEY]],
        null,
      ];

      blocks.forEach((blk, bi) => {
        const c0 = bi * BLOCK_W, cEnd = c0 + BLOCK_W - 1;
        const t = (fs.teams || {})[blk.abbr];
        const hasFacts = !!t;

        band(R_TEAM, c0, cEnd, `${blk.abbr} — ${TEAMS[blk.abbr] || blk.abbr}`, S.TEAM);
        rowHeights[R_TEAM] = 20;

        const playerSection = (rowAt, title, dirLabel, list, n) => {
          band(rowAt, c0, c0 + 1, title, S.SECTION);
          put(rowAt, c0 + 2, dirLabel, S.COL_HEAD);
          put(rowAt, c0 + 3, 'Salary', S.COL_HEAD);
          put(rowAt, c0 + 4, 'Thru', S.COL_HEAD);
          for (let i = 0; i < n; i++) {
            const r = rowAt + 1 + i, p = list[i];
            band(r, c0, c0 + 1, p ? p.name : '—', p ? S.TEXT : S.PLACEHOLDER);
            put(r, c0 + 2, p ? (p.to || p.from) : '', p ? S.TEXT_CENTER : S.PLACEHOLDER);
            put(r, c0 + 3, p ? p.salary : '', p ? S.MONEY : S.PLACEHOLDER);
            put(r, c0 + 4, p ? (p.thru || '—') : '', p ? S.TEXT_CENTER : S.PLACEHOLDER);
          }
        };
        playerSection(R_OUT, 'Players Out', 'To',   blk.players,   nOut);
        playerSection(R_IN,  'Players In',  'From', blk.playersIn, nIn);

        const pickSection = (rowAt, title, dirLabel, list, n) => {
          band(rowAt, c0, c0 + 1, title, S.SECTION);
          put(rowAt, c0 + 2, dirLabel, S.COL_HEAD);
          band(rowAt, c0 + 3, cEnd, 'Protections (if any)', S.COL_HEAD);
          for (let i = 0; i < n; i++) {
            const r = rowAt + 1 + i, p = list[i];
            band(r, c0, c0 + 1, p ? p.label : '—', p ? S.TEXT : S.PLACEHOLDER);
            put(r, c0 + 2, p ? (p.to || p.from) : '', p ? S.TEXT_CENTER : S.PLACEHOLDER);
            band(r, c0 + 3, cEnd, p ? (p.protections || 'None') : '', p ? S.TEXT : S.PLACEHOLDER);
          }
        };
        pickSection(R_PICKOUT, 'Picks Out', 'To',   blk.picks,   nPickOut);
        pickSection(R_PICKIN,  'Picks In',  'From', blk.picksIn, nPickIn);

        band(R_EXC, c0, c0 + 1, 'Trade Exceptions', S.SECTION);
        put(R_EXC, c0 + 2, '', S.COL_HEAD);
        band(R_EXC, c0 + 3, cEnd, 'Amount', S.COL_HEAD);
        for (let i = 0; i < nExc; i++) {
          const r = R_EXC + 1 + i, e = blk.exceptions[i];
          band(r, c0, c0 + 1, e ? e.label : '—', e ? S.TEXT : S.PLACEHOLDER);
          put(r, c0 + 2, '', e ? S.TEXT_CENTER : S.PLACEHOLDER);
          const amt = e ? (e.amount ?? cl[e.key]) : null;
          band(r, c0 + 3, cEnd, e ? (amt ?? 'n/a') : '', e ? (amt == null ? S.TEXT_CENTER : S.MONEY) : S.PLACEHOLDER);
        }

        SUMMARY.forEach((entry, i) => {
          const r = R_SUM + i;
          if (!entry) { band(r, c0, cEnd, '', S.DEFAULT); return; }
          const [label, valueOf] = entry;
          band(r, c0, c0 + 2, label, S.LABEL);
          const [v, st] = hasFacts ? valueOf(t) : ['—', S.PLACEHOLDER];
          band(r, c0 + 3, cEnd, v === undefined || v === null || Number.isNaN(v) ? '—' : v, st);
        });

        const suffix = '_' + blk.abbr.toLowerCase();
        const mine = allChecks.filter(c => (c.check || '').endsWith(suffix));
        const bucket = pre => mine.filter(c => pre.some(p => (c.check || '').startsWith(p)));
        const verdicts = [
          ['Salary Match', checkVerdict(bucket(['salary_matching_', 'apron2_aggregation_', 'apron1_contagion_']))],
          ['Hard Cap',     checkVerdict(bucket(['hard_cap_']))],
          ['Roster',       checkVerdict(bucket(['empty_roster_charge_', 'roster_']))],
          [`${blk.abbr} Result`, checkVerdict(mine)],
        ];
        verdicts.forEach(([label, [text, style]], i) => {
          const r = R_SUM + SUMMARY.length + i;
          band(r, c0, c0 + 2, label, S.LABEL);
          band(r, c0 + 3, cEnd, text, style);
        });

        const notes = teamNotes[blk.abbr] || [];
        const rNotesHead = R_SUM + SUMMARY.length + verdicts.length + 1;
        band(rNotesHead, c0, cEnd, 'Notes', S.SECTION);
        for (let i = 0; i < nNotes; i++) {
          const r = rNotesHead + 1 + i, msg = notes[i];
          band(r, c0, cEnd, msg || (i === 0 ? 'No constraints triggered.' : ''),
               msg ? S.NOTE : S.PLACEHOLDER);
          if (msg) {
            const lines = Math.max(1, Math.ceil(msg.length / 66));
            rowHeights[r] = Math.max(rowHeights[r] || 0, lines * 14 + 4);
          }
        }
      });

      const tradeSheet = { name: 'Trade', cols, rows, merges, rowHeights, freeze: 4 };

      const vRows = [
        [{ v: 'Validation checks', s: S.NOTE_HEAD }],
        [{ v: `${season} · ${data.legal ? 'LEGAL' : 'NOT LEGAL'} · generated ${window.nbnFormatDateTime(new Date())}`, s: S.TEXT }],
        [],
        [{ v: 'Result', s: S.COL_HEAD }, { v: 'Check', s: S.COL_HEAD }, { v: 'Detail', s: S.COL_HEAD }],
      ];
      (allChecks.length ? allChecks : [{ check: '—', passed: true, message: 'No constraints triggered.' }])
        .forEach(c => {
          const kind = c.level === 'warning' ? ['WARNING', S.WARN]
                     : c.passed ? ['PASS', S.VALID] : ['FAIL', S.INVALID];
          vRows.push([{ v: kind[0], s: kind[1] }, { v: c.check || '', s: S.TEXT }, { v: c.message || '', s: S.NOTE }]);
        });
      const validationSheet = { name: 'Validation', cols: [12, 34, 110], rows: vRows, merges: [], freeze: 4 };

      const money = n => (n == null ? 'not set' : '$' + n.toLocaleString());
      // § 4.2's middle-tier amount; the tier cutoffs are where its three formulas meet.
      const matchAmt = fs.salary_match_amount;
      const rRows = [
        [{ v: `NBN salary-matching rules — ${season}`, s: S.NOTE_HEAD }],
        [{ v: 'Generated from the league rulebook (nbn.today/rulebook) and the live cap levels. Article/section numbers refer to the rulebook.', s: S.NOTE }],
        [],
        [{ v: 'Cap levels', s: S.COL_HEAD }, { v: 'Amount', s: S.COL_HEAD }],
        [{ v: 'Salary Cap', s: S.TEXT }, { v: money(cl.cap), s: S.TEXT }],
        [{ v: 'First Apron (§ 1.5)', s: S.TEXT }, { v: money(cl.apron1), s: S.TEXT }],
        [{ v: 'Second Apron (§ 1.5)', s: S.TEXT }, { v: money(cl.apron2), s: S.TEXT }],
        [{ v: 'League Hard Cap (§ 1.3)', s: S.TEXT }, { v: money(cl.hard_cap), s: S.TEXT }],
        [{ v: 'Non-Taxpayer MLE', s: S.TEXT }, { v: money(cl.ntmle_amount), s: S.TEXT }],
        [{ v: 'Taxpayer MLE', s: S.TEXT }, { v: money(cl.tmle_amount), s: S.TEXT }],
        [{ v: 'Room Exception', s: S.TEXT }, { v: money(cl.room_amount), s: S.TEXT }],
        [{ v: 'Bi-Annual Exception', s: S.TEXT }, { v: money(cl.bae_amount), s: S.TEXT }],
        [],
        [{ v: 'Below the First Apron — tiered matching (§ 4.2)', s: S.COL_HEAD }, { v: 'Max incoming', s: S.COL_HEAD }],
        [{ v: `Outgoing up to ${money(matchAmt - 250000)}`, s: S.TEXT }, { v: '200% of outgoing + $250,000', s: S.TEXT }],
        [{ v: `Outgoing above that, up to ${money(4 * (matchAmt - 250000))}`, s: S.TEXT }, { v: `Outgoing + ${money(matchAmt)}`, s: S.TEXT }],
        [{ v: `Outgoing above ${money(4 * (matchAmt - 250000))}`, s: S.TEXT }, { v: '125% of outgoing + $250,000', s: S.TEXT }],
        [],
        [{ v: 'At or above the First Apron (§ 4.3)', s: S.TEXT }, { v: 'Outgoing + $250,000; no tiered matching', s: S.TEXT }],
        [{ v: 'At or above the Second Apron (§ 4.4)', s: S.TEXT }, { v: 'Outgoing + $250,000, and salaries may not be aggregated', s: S.TEXT }],
        [],
        [{ v: 'Contagion (§ 4.3 / § 4.4)', s: S.COL_HEAD }, { v: '', s: S.COL_HEAD }],
        [{ v: 'Below the First Apron, incoming > outgoing + $250,000', s: S.TEXT }, { v: 'Legal, but hard-caps the team at the First Apron for the rest of the season', s: S.NOTE }],
        [{ v: 'Below the Second Apron, aggregating two or more outgoing salaries', s: S.TEXT }, { v: 'Legal, but hard-caps the team at the Second Apron for the rest of the season', s: S.NOTE }],
        [],
        [{ v: 'Reading this sheet', s: S.COL_HEAD }, { v: '', s: S.COL_HEAD }],
        [{ v: 'Salary', s: S.TEXT }, { v: `Current-season (${season}) salary — the only figure the trade rules judge.`, s: S.NOTE }],
        [{ v: 'Thru', s: S.TEXT }, { v: 'Last season the player is under contract for. PO = that year is a player option, TO = team option, NG = non-guaranteed. Not part of any cap test; shown because an expiring deal and a long one at the same salary are very different assets.', s: S.NOTE }],
        [{ v: 'Notes', s: S.TEXT }, { v: 'Why a team’s verdict above is not a clean pass. The Validation tab lists every check, including the ones that passed.', s: S.NOTE }],
        [{ v: 'Unaggregated', s: S.TEXT }, { v: 'The largest single outgoing salary — what the team could send without combining salaries.', s: S.NOTE }],
        [{ v: 'Need Aggregate', s: S.TEXT }, { v: 'Yes when no single outgoing salary covers the incoming total on its own (§ 4.4).', s: S.NOTE }],
        [{ v: 'Cap Space', s: S.TEXT }, { v: 'Salary Cap minus projected salary, counting free-agent cap holds.', s: S.NOTE }],
        [{ v: 'Apron 1 / Apron 2 Space', s: S.TEXT }, { v: 'Apron minus projected salary excluding free-agent cap holds (§ 1.3/1.4), including any Empty Roster Charge (§ 2.1a).', s: S.NOTE }],
      ];
      const rulesSheet = { name: 'Rules', cols: [42, 72], rows: rRows, merges: [] };

      return {
        name: `NBN Trade — ${blocks.map(b => b.abbr).join(' / ')} — ${window.nbnToday()}`,
        filename: `NBN-Trade-${blocks.map(b => b.abbr).join('-')}-${window.nbnToday()}.xlsx`,
        sheets: [tradeSheet, validationSheet, rulesSheet],
      };
    }

    function setExportStatus(html, isErr) {
      const el = document.getElementById('tb-export-status');
      if (!el) return;
      el.className = 'tb-export-status' + (isErr ? ' err' : '');
      el.innerHTML = html;
    }

    // ── The trade as an image ────────────────────────────────────────────────
    // A card of the deal, drawn on a canvas, to paste into Discord when the
    // two front offices talk it over: who gets what (with position, OVR and
    // salary for players), then the verdict and what fails. Colours come off
    // the theme and the team tokens, so it is the page's own palette.

    const LOGO_SRC = t => `/logos/sm/logo-${t.toLowerCase()}.webp`;

    function loadImg(src) {
      return new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
    }
    function wrapText(ctx, text, maxW) {
      const words = String(text).split(/\s+/), lines = [];
      let line = '';
      words.forEach(w => {
        const tryLine = line ? line + ' ' + w : w;
        if (line && ctx.measureText(tryLine).width > maxW) { lines.push(line); line = w; } else line = tryLine;
      });
      if (line) lines.push(line);
      return lines;
    }

    async function renderTradeImage() {
      if (!lastResult) return null;
      const root = document.querySelector('.tb') || document.body;
      const cs = getComputedStyle(root);
      const v = name => cs.getPropertyValue(name).trim();
      const C = {
        page: v('--bg-page'), card: v('--bg-card'), line: v('--border'), ink: v('--text-primary'),
        mute: v('--text-muted'), ok: v('--success'), bad: v('--danger'), warn: v('--gold'),
      };
      const DISPLAY = v('--font-display') || 'sans-serif', BODY = v('--font-sans') || 'sans-serif';
      await Promise.all([document.fonts.load(`700 40px ${DISPLAY}`), document.fonts.load(`600 18px ${BODY}`), document.fonts.load(`400 16px ${BODY}`)]).catch(() => {});

      const sides = dealSides();
      const abbrs = Object.keys(sides);
      const teamColor = {};
      abbrs.forEach(t => {
        const el = document.createElement('i');
        el.dataset.team = t; el.hidden = true; root.appendChild(el);
        teamColor[t] = getComputedStyle(el).getPropertyValue('--team-primary').trim() || C.line;
        el.remove();
      });
      const logos = {};
      await Promise.all(abbrs.map(async t => { logos[t] = await loadImg(LOGO_SRC(t)); }));

      const multi = abbrs.length > 2;
      const W = 1200, PAD = 40, GAP = 20;
      const perRow = abbrs.length === 4 ? 2 : Math.min(abbrs.length, 3);
      const colW = (W - PAD * 2 - GAP * (perRow - 1)) / perRow;
      const IN = 20;   // inner padding of a team card
      const scratch = document.createElement('canvas').getContext('2d');

      // Each team card as a list of draw ops, measured once, drawn once.
      function teamOps(t) {
        const s = sides[t], ops = [];
        let y = 76;   // under the band
        const text = (str, font, color, x, lh) => { scratch.font = font; wrapText(scratch, str, colW - IN * 2 - (x - IN)).forEach(l => { ops.push({ k: 't', str: l, font, color, x, y: y + lh * 0.75 }); y += lh; }); };
        const label = (str, color) => { y += 14; ops.push({ k: 't', str, font: `700 15px ${DISPLAY}`, color, x: IN, y: y + 12, sp: 2 }); y += 24; };
        const exc = excLabel(t);
        if (exc) { y += 10; text(`Using ${exc}`, `italic 400 14px ${BODY}`, C.mute, IN, 20); }
        label('GETS', C.ok);
        if (!s.gets.length) text('Nothing', `400 16px ${BODY}`, C.mute, IN, 22);
        s.gets.forEach(g => {
          text(g.text, `600 18px ${BODY}`, C.ink, IN, 24);
          const bits = [];
          if (g.player) { if (g.player.pos) bits.push(g.player.pos); if (g.player.ovr) bits.push(`${g.player.ovr} OVR`); if (g.player.salary) bits.push(fmtM(g.player.salary)); }
          if (multi && g.other) bits.push(`from ${g.other}`);
          if (bits.length) text(bits.join('  ·  '), `400 14px ${BODY}`, C.mute, IN, 20);
          y += 8;
        });
        if (s.sends.length) {
          label('SENDS', C.mute);
          s.sends.forEach(x => text(x.text + (multi && x.other ? `  → ${x.other}` : ''), `400 15px ${BODY}`, C.mute, IN, 21));
        }
        const cuts = cutNames(t);
        if (cuts.length) { label('CUTS', C.bad); cuts.forEach(n => text(n, `400 15px ${BODY}`, C.mute, IN, 21)); }
        return { ops, h: y + IN };
      }
      const cards = abbrs.map(t => ({ t, ...teamOps(t) }));
      const rows = [];
      for (let i = 0; i < cards.length; i += perRow) rows.push(cards.slice(i, i + perRow));
      const rowH = rows.map(r => Math.max(...r.map(c => c.h)));

      // The verdict and up to four problems.
      const { data } = lastResult;
      const fs = data.fact_sheet || {};
      const slugTeam = {}, slugNames = {};
      abbrs.forEach(t => (rosterData[t] || []).forEach(p => { slugTeam[p.slug] = t; slugNames[p.slug] = displayName(p.name); }));
      const vp = verdictParts();
      const vColor = vp.cls === 'legal' ? C.ok : vp.cls === 'warn' ? C.warn : C.bad;
      const fails = (data.checks || []).filter(c => !c.passed);
      scratch.font = `400 16px ${BODY}`;
      const issueLines = [];
      fails.slice(0, 4).forEach(c => {
        const team = teamOfCheck(c, abbrs, slugTeam);
        const { msg } = issueText(c, team, fs, slugNames);
        wrapText(scratch, (team && !msg.startsWith(team) ? team + ': ' : '') + msg, W - PAD * 2 - 60).forEach((l, i) => issueLines.push({ l, first: i === 0, warn: c.level === 'warning' }));
      });
      const more = fails.length - Math.min(fails.length, 4);
      const verdictH = 96 + issueLines.length * 24 + (more ? 26 : 0) + (issueLines.length ? 12 : 0);

      const HEAD = 120;
      const H = HEAD + rowH.reduce((a, b) => a + b, 0) + GAP * (rows.length - 1) + 24 + verdictH + 56;
      const DPR = 2;
      const cv = document.createElement('canvas');
      cv.width = W * DPR; cv.height = H * DPR;
      const ctx = cv.getContext('2d');
      ctx.scale(DPR, DPR);
      const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); };

      ctx.fillStyle = C.page; ctx.fillRect(0, 0, W, H);
      // Header
      ctx.fillStyle = C.mute; ctx.font = `700 16px ${DISPLAY}`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = '3px';
      ctx.fillText('NBN TRADE PROPOSAL', PAD, 50);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      ctx.fillStyle = C.ink; ctx.font = `700 46px ${DISPLAY}`;
      ctx.fillText(abbrs.join('  ⇄  '), PAD, 96);
      ctx.fillStyle = C.mute; ctx.font = `400 16px ${BODY}`; ctx.textAlign = 'right';
      ctx.fillText(`${nbnToday()}  ·  ${curYr()} salaries`, W - PAD, 50);
      ctx.textAlign = 'left';

      // Team cards
      let y0 = HEAD;
      rows.forEach((row, ri) => {
        row.forEach((c, ci) => {
          const x0 = PAD + ci * (colW + GAP);
          ctx.save();
          rr(x0, y0, colW, rowH[ri], 12); ctx.fillStyle = C.card; ctx.fill();
          ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.stroke();
          ctx.clip();
          ctx.fillStyle = teamColor[c.t]; ctx.fillRect(x0, y0, colW, 64);
          ctx.fillStyle = 'white';
          ctx.beginPath(); ctx.arc(x0 + IN + 20, y0 + 32, 21, 0, Math.PI * 2); ctx.fill();
          if (logos[c.t]) ctx.drawImage(logos[c.t], x0 + IN + 4, y0 + 16, 32, 32);
          ctx.font = `700 26px ${DISPLAY}`;
          let name = (TEAMS[c.t] || c.t).toUpperCase();
          const room = colW - IN * 2 - 56;
          while (ctx.measureText(name).width > room && name.length > 4) name = name.slice(0, -2) + '…';
          ctx.fillText(name, x0 + IN + 54, y0 + 41);
          c.ops.forEach(o => {
            ctx.font = o.font; ctx.fillStyle = o.color;
            if (o.sp && 'letterSpacing' in ctx) ctx.letterSpacing = o.sp + 'px';
            ctx.fillText(o.str, x0 + o.x, y0 + o.y);
            if (o.sp && 'letterSpacing' in ctx) ctx.letterSpacing = '0px';
          });
          ctx.restore();
        });
        y0 += rowH[ri] + GAP;
      });

      // Verdict
      y0 += 4;
      ctx.save();
      rr(PAD, y0, W - PAD * 2, verdictH, 12); ctx.fillStyle = C.card; ctx.fill(); ctx.strokeStyle = C.line; ctx.stroke();
      ctx.clip(); ctx.fillStyle = vColor; ctx.fillRect(PAD, y0, 6, verdictH); ctx.restore();
      ctx.fillStyle = vColor;
      ctx.font = `700 40px ${DISPLAY}`; ctx.fillText(vp.title.toUpperCase(), PAD + 30, y0 + 54);
      const tw = ctx.measureText(vp.title.toUpperCase()).width;
      ctx.fillStyle = C.mute; ctx.font = `400 17px ${BODY}`; ctx.fillText(vp.sub, PAD + 30 + tw + 18, y0 + 52);
      let iy = y0 + 92;
      issueLines.forEach(o => {
        if (o.first) { ctx.fillStyle = o.warn ? C.warn : C.bad; ctx.font = `700 16px ${BODY}`; ctx.fillText(o.warn ? '!' : '×', PAD + 32, iy); }
        ctx.fillStyle = C.ink; ctx.font = `400 16px ${BODY}`; ctx.fillText(o.l, PAD + 58, iy);
        iy += 24;
      });
      if (more) { ctx.fillStyle = C.mute; ctx.fillText(`and ${more} more`, PAD + 58, iy); }

      // Footer
      ctx.fillStyle = C.mute; ctx.font = `400 14px ${BODY}`; ctx.textAlign = 'right';
      ctx.fillText('Checked by the office’s own rules  ·  nbn.today/trade', W - PAD, H - 24);
      ctx.textAlign = 'left';
      return cv;
    }

    function tradeImageName() {
      return `NBN-Trade-${Object.keys(dealSides()).join('-')}-${nbnToday()}.png`;
    }
    function downloadBlob(blob, name) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }

    // Copy to the clipboard, ready to paste into Discord. Where the browser
    // won't (an older Firefox, an iframe), share it on a phone or download it.
    async function copyTradeImage() {
      closeMore();
      const btn = document.getElementById('tb-img-btn');
      btn.disabled = true;
      try {
        const blobP = renderTradeImage().then(cv => new Promise(res => cv.toBlob(res, 'image/png')));
        if (navigator.clipboard && window.ClipboardItem) {
          try {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobP })]);
            setExportStatus('Image copied. Paste it into Discord.');
            return;
          } catch (e) { /* fall through */ }
        }
        const blob = await blobP;
        const file = new File([blob], tradeImageName(), { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
          try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
        }
        downloadBlob(blob, tradeImageName());
        setExportStatus('Couldn’t copy here, so the image downloaded instead.');
      } catch (e) {
        setExportStatus('Couldn’t make the image.', true);
      } finally {
        btn.disabled = !(checkState === 'done' && lastResult);
      }
    }
    async function downloadTradeImage() {
      closeMore();
      const cv = await renderTradeImage();
      if (cv) cv.toBlob(b => downloadBlob(b, tradeImageName()), 'image/png');
    }

    async function downloadTradeSheet() {
      const wb = buildTradeWorkbook();
      if (wb) await window.XLSXMini.download(wb.filename, wb.sheets);
    }

    // promptForToken() is nav.js's — the header's own Sign in dialog.
    async function publishTradeSheet() {
      const wb = buildTradeWorkbook();
      if (!wb) return;

      let token = localStorage.getItem('nbn_token');
      if (!token) {
        token = await promptForToken();
        if (!token) return;
      }

      const btn = document.getElementById('tb-sheet-btn');
      btn.disabled = true;
      setExportStatus('Creating Google Sheet…');

      try {
        const form = new FormData();
        form.append('file', await window.XLSXMini.build(wb.sheets), wb.filename);
        form.append('name', wb.name);

        const res = await fetch('/api/trade-sheet', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
        if (res.status === 401) {
          localStorage.removeItem('nbn_token');
          setExportStatus('That token was rejected — click again to re-enter it.', true);
          return;
        }
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          setExportStatus(`Could not create the Sheet — ${d.detail || 'HTTP ' + res.status}. Use the .xlsx download instead.`, true);
          return;
        }
        const { url } = await res.json();
        setExportStatus(`Google Sheet created — <a href="${url}" target="_blank" rel="noopener">open it</a> · <span style="color:var(--text-dim)">anyone with the link can view</span>`);
        window.open(url, '_blank', 'noopener');
      } catch (e) {
        setExportStatus('Network error creating the Sheet. Use the .xlsx download instead.', true);
      } finally {
        btn.disabled = false;
      }
    }

    // Submits exactly the tradeBody /api/validate/trade was just called with —
    // no second construction of the payload — as a trade request, or as a
    // counter to one. A request can be withdrawn, so this itself has no confirm
    // step; the illegal-trade confirm (if any) happens in the caller, before
    // this runs (§ trc-trade-pipeline.md decision 11).
    async function propose(tradeBody) {
      let token = localStorage.getItem('nbn_token');
      if (!token) {
        token = await promptForToken();
        if (!token) return;
      }

      const btn = document.getElementById('tb-trc-btn');
      btn.disabled = true;
      setExportStatus(counter ? 'Sending the counter…' : 'Proposing the trade…');
      let submitted = false;
      const noteBox = document.getElementById('tb-note');
      const note = noteBox.value.trim();
      const sent = note ? { ...tradeBody, note } : tradeBody;

      try {
        const res = await fetch(counter ? `/api/trade-requests/${encodeURIComponent(counter.id)}/counter` : '/api/trade-requests', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(counter ? { ...sent, base_version: counter.version || 1 } : sent),
        });
        if (res.status === 401) {
          localStorage.removeItem('nbn_token');
          setExportStatus('That token was rejected. Click again to re-enter it.', true);
          return;
        }
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          const detail = typeof d.detail === 'string' ? d.detail : (d.detail?.message || `HTTP ${res.status}`);
          setExportStatus(`Could not ${counter ? 'send the counter' : 'propose the trade'}: ${esc(detail)}`
            + (counter && res.status === 409 ? ` <a href="${requestHref(counter)}">Open the trade</a>` : ''), true);
          return;
        }
        const req = await res.json();
        const others = req.parties.filter(p => !(me.roles || []).includes(p.toLowerCase()));
        const names = others.length > 1 ? `${others.slice(0, -1).join(', ')} and ${others[others.length - 1]}` : others.join('');
        const yours = others.length < req.parties.length ? ', yours included,' : '';
        setExportStatus(`${counter ? 'Counter sent' : 'Proposed'} to ${names}. Every team has to consent${yours} before the TRC votes. `
          + `<a href="${requestHref(req)}">${yours ? 'Review and consent' : 'Open the trade'}</a>`
          + (req.extension ? ' · Submit the extension once every team consents.' : ''));
        if (counter) { counter.version = req.version || 1; syncUrl(); }
        if (req.extension) { const drafts = extDrafts[req.extension.team]; if (drafts) extDrafts[req.extension.team] = drafts.filter(p => p.id !== req.extension.proposal_id); }
        btn.dataset.submitted = '1';
        btn.innerHTML = `${ICON('check')} ${counter ? 'Counter sent' : 'Proposed'}`;
        submitted = true;
        noteBox.value = '';
        document.getElementById('tb-note-wrap').hidden = true;
        if (typeof opts.onSubmitted === 'function') opts.onSubmitted(req);
      } catch (e) {
        setExportStatus('Network error. Nothing was sent.', true);
      } finally {
        if (!submitted) btn.disabled = false;
      }
    }

    // ── Boot ─────────────────────────────────────────────────────────────────

    const json = (u, fallback) => fetch(u).then(r => (r.ok ? r.json() : fallback)).catch(() => fallback);
    let leagueYearJson, locksJson;
    [allBios, allOvr, leagueYearJson, locksJson, allPicks] = await Promise.all([
      json('/api/players', {}),
      json('/api/ovr/current', {}),
      json('/api/league-year', null),
      json('/api/trade-locks', {}),
      json('/api/picks', []),
    ]);
    if (leagueYearJson?.current_season) LEAGUE_YEAR = leagueYearJson.current_season;
    tradeLocks = (locksJson && locksJson.players) || {};
    if (!Array.isArray(allPicks)) allPicks = [];
    loadMe();   // fire-and-forget: it only decides whether the propose button shows

    const addTeam = () => {
      const { slotId } = addTeamSlot(null);
      activeSlot = slotId;
      rebuildTeamSelectOptions();
      changed();
    };
    document.getElementById('tb-add-team-btn').addEventListener('click', addTeam);
    document.getElementById('tb-tabs').addEventListener('click', e => {
      if (e.target.closest('[data-add-team]')) { addTeam(); return; }
      const b = e.target.closest('[data-slot]');
      if (b) { activeSlot = b.dataset.slot; renderTabs(); }
    });
    const deal = document.getElementById('tb-deal');
    document.getElementById('tb-deal-bar').addEventListener('click', () => {
      const open = deal.classList.toggle('open');
      document.getElementById('tb-deal-bar').setAttribute('aria-expanded', String(open));
    });
    document.getElementById('tb-more-btn').addEventListener('click', e => {
      e.stopPropagation();
      const menu = document.getElementById('tb-more');
      menu.hidden = !menu.hidden;
      e.currentTarget.setAttribute('aria-expanded', String(!menu.hidden));
    });
    document.addEventListener('click', e => { if (!e.target.closest('#tb-more')) closeMore(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMore(); });
    document.getElementById('tb-copy-btn').addEventListener('click', copyLink);
    document.getElementById('tb-img-btn').addEventListener('click', copyTradeImage);
    document.getElementById('tb-imgdl-btn').addEventListener('click', downloadTradeImage);
    document.getElementById('tb-export-btn').addEventListener('click', () => { closeMore(); downloadTradeSheet(); });
    document.getElementById('tb-sheet-btn').addEventListener('click', () => { closeMore(); publishTradeSheet(); });
    document.getElementById('tb-trc-btn').addEventListener('click', onSubmitClick);

    let state = null;
    const preload = (counter ? counter.parties : opts.presetTeams || []).filter(t => TEAMS[t]).filter((t, i, a) => a.indexOf(t) === i);
    if (opts.state) {
      try { state = JSON.parse(unb64url(opts.state)); } catch (e) { state = null; }
      (state && state.s || []).forEach(o => { if (TEAMS[o.t] && !preload.includes(o.t)) preload.push(o.t); });
    }
    if (counter && !state) state = stateOfTrade(counter.trade, counter.parties);
    while (preload.length < 2) preload.push(null);
    const slots = preload.map(abbr => addTeamSlot(abbr));
    activeSlot = slots[0].slotId;
    rebuildTeamSelectOptions();
    changed();
    await Promise.all(slots.map(s => s.loaded));
    if (state) restore(state);

    // The teams in the trade and how many assets each sends.
    function summary() {
      const teams = teamSlots.map(id => slotTeam[id]).filter(Boolean);
      const assets = teamSlots.reduce((n, id) => n + (selections[id]
        ? selections[id].players.size + selections[id].picks.size + selections[id].swaps.length : 0), 0);
      return { teams, assets };
    }

    // Put a team's player ({slug}) or pick ({year, round, orig}) into the trade:
    // the team takes an empty slot, or a new one, if it isn't in it yet.
    async function addAsset(abbr, asset) {
      if (!TEAMS[abbr]) return false;
      let id = slotOf(abbr);
      if (!id && counter) return false;
      if (!id) {
        id = teamSlots.find(s => !slotTeam[s]);
        if (id) await loadTeam(id, abbr);
        else { const r = addTeamSlot(abbr); id = r.slotId; await r.loaded; }
      }
      const sel = selections[id];
      let ok = false;
      if (asset && asset.slug) {
        const p = (rosterData[abbr] || []).find(r => r.slug === asset.slug);
        if (p && !p.lock) { if (!sel.players.has(p.slug)) sel.players.set(p.slug, null); ok = true; }
      } else if (asset && asset.year) {
        const p = (picksData[abbr] || []).find(k => k.year === +asset.year && k.round === +asset.round && k.orig === asset.orig);
        if (p && !p.frozen) { const key = pickKey(p); if (!sel.picks.has(key)) sel.picks.set(key, null); ok = true; }
      }
      activeSlot = id;
      renderAllPanels();
      changed();
      return ok;
    }

    return { addAsset, summary };
  }

  window.TradeBuilder = { mount };
})();
