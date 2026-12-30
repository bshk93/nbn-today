// =============================================================================
// FUNCTION INDEX (teams/team.js) — names only; grep for the symbol. Line numbers
// were dropped because they had drifted by thousands of lines.
// =============================================================================
// Constants & boot
//   TEAMS                        abbr → full team name
//   RETIRED_JERSEYS              per-team retired number records
//   ratingsPopupReady            resolves once /ratings-popup.js has loaded
//   namesReady                   resolves once /names.js has loaded
//   lineupReady                  resolves once /teams/lineup.js has loaded
//   contractReady                resolves once /contract.js has loaded
//   glossaryReady                resolves once /glossary.js (cap-term definitions) has loaded
//   releaseTermsReady            resolves once /release-terms.js has loaded
//   picksViewReady               resolves once /picks-view.js (computeStepienLocked) has loaded
//   nbnDataReady                 resolves once /nbn-data.js (NBN.*) has loaded
//   capHealthReady               resolves once /cap-health.js has loaded
//   coachingConfigReady          resolves once /coaching-config.js has loaded
//   radarReady                   resolves once /radar.js has loaded
//   CAP_HOLD_CSS                 cap-hold type → td class
//   CAP_HOLD_LABELS              cap-hold type → legend label
//   SWATCH_COLORS                cap-hold type → legend swatch color
//   CAP_HOLD_COLORS              cap-hold type → text color
//   PO_CLASS                     playoff result → css class
//
// Parsing & formatting utilities
//   parseCSV                     CSV text → array of row objects
//   parseLine                    handles quoted fields
//   fmtPct                       decimal → "56.1%"
//   fmtSigned                    signed decimal with +/- prefix
//   sv                           safe numeric value from row field
//   formatSalary                 "$37,000,000" display
//   displayNameFromBio           "LAST, FIRST" → "First Last"
//   calcAge                      ISO dob → age string
//   fmtDate                      ISO date → short display date
//   parseCapHolds                cap-holds string → object
//   currentSeasonYr              infers current season year
//   parseSalaryNum               "$37,000,000" → 37000000
//   fmtDollars                   number → "$37.0M"
//
// Tooltips
//   _ttShow                      shows the shared tooltip element
//   _ttHide                      hides the shared tooltip element
//   attachTooltip                attaches a hover/focus tooltip to an element
//
// Cap & roster logic
//   computeMleType               determines MLE type from team salary
//   mleTypeLabel                 MLE type → display label
//   renderHardCapBanner          What-If Mode's hard cap banner
//   countRosterSlots             roster rows → standard / two-way slot counts
//   renderCapHealth              injects the Cap Health card
//   renderExceptionsSection      renders MLE/BAE exceptions panel
//   renderTradeExceptionsSection renders the trade exceptions (TPE) panel
//   buildNonGtdTip               builds the non-guaranteed salary tooltip text
//
// Table builders
//   buildTable                   generic sortable table (owners/index.html has its own copy of the same shape)
//   enableRangeSum               Sheets-style drag/shift/ctrl-click column sum + floating bar
//   copyTableToClipboard         copies a table as TSV + HTML for pasting into Sheets
//   attachCopyBtn                adds the "Copy" button next to a section title
//   computeStartingFive          best PG/SG/SF/PF/C lineup for the Overview mode
//                                     — lives in teams/lineup.js, loaded above
//   buildRosterTable             renders the Roster section with salary/cap data
//   buildPicksTable              renders the Draft Picks section (future picks only, no player yet)
//   makeSeasonRenderCell         season history cell renderer (badges, playoff coloring)
//   buildTimeline                season timeline component
//   buildPersonnelSection        franchise personnel history (tenures + records)
//   buildHistoricalRoster        renders an all-time roster table for a past season
//
// Player cell rendering
//   playerSlug                   name → slug
//   makePlayerRenderCell         renders player name/photo/pos badge cell + on-roster dot
//   applyCapHoldColor            colors cap-hold cells by type
//
// Edit mode & auth
//   getToken                     reads the stored bearer token
//   hasAuthRole                  true if the signed-in member holds a role
//   canEditRosters               true if the member may edit this team
//   canEditTeamSettings          true only for the team's own role (jersey/secondary pos)
//   canEditCoachingSettings      true only for the team's own role (2K coach profile)
//   promptToken                  modal to enter/store bearer token
//   withToken                    wraps fn with stored token
//   makeSelect                   <select> helper
//   nextSalaryYear               "25-26" → "26-27"
//   prevSalaryYear               "26-27" → "25-26"
//   makeEditCell                 creates editable cell (text/select/salary/cap-hold)
//   buildEditableGrid            full in-place editable table grid
//   rosterCellConfig             cell config map for roster editing
//   enterEditMode                swaps read view for edit grid
//   setupPicksEditable           wires edit mode for picks table
//   setupTeamSettingsTab         wires the Team Settings section (jersey #, secondary pos)
//   setupCoachingSettingsTab     wires the Coaching Settings section (2K coach profile) — schema-driven off /coaching-config.js
//                                     Both sections share the Coaching tab (#tab-coaching), folded together 2026-09-04.
//   setupEditable                wires edit mode for roster table
//   setupDeadCapEditable         wires edit mode for the dead cap table
// =============================================================================

const TEAMS = {
  ATL: "Atlanta Hawks",
  BKN: "Brooklyn Nets",
  BOS: "Boston Celtics",
  CHA: "Charlotte Hornets",
  CHI: "Chicago Bulls",
  CLE: "Cleveland Cavaliers",
  DAL: "Dallas Mavericks",
  DEN: "Denver Nuggets",
  DET: "Detroit Pistons",
  GSW: "Golden State Warriors",
  HOU: "Houston Rockets",
  IND: "Indiana Pacers",
  LAC: "LA Clippers",
  LAL: "Los Angeles Lakers",
  MEM: "Memphis Grizzlies",
  MIA: "Miami Heat",
  MIL: "Milwaukee Bucks",
  MIN: "Minnesota Timberwolves",
  NOP: "New Orleans Pelicans",
  NYK: "New York Knicks",
  OKC: "Oklahoma City Thunder",
  ORL: "Orlando Magic",
  PHI: "Philadelphia 76ers",
  PHX: "Phoenix Suns",
  POR: "Portland Trail Blazers",
  SAC: "Sacramento Kings",
  SAS: "San Antonio Spurs",
  TOR: "Toronto Raptors",
  UTA: "Utah Jazz",
  WAS: "Washington Wizards",
};

const RETIRED_JERSEYS = {
  HOU: [{ no: 13, player: 'James Harden',        date: '2024-02-09' }],
  LAC: [{ no: 15, player: 'Cam Payne',            date: '2024-02-08' }],
  SAC: [{ no: 17, player: 'Aleksej Pokusevski',   date: '2024-02-10' }],
};

const abbr = location.pathname.replace(/\/$/, "").split("/").pop().toUpperCase();
const TEAM_ABBRS = Object.keys(TEAMS);
const _teamIdx = TEAM_ABBRS.indexOf(abbr);
const prevAbbr = _teamIdx >= 0 ? TEAM_ABBRS[(_teamIdx - 1 + TEAM_ABBRS.length) % TEAM_ABBRS.length] : null;
const nextAbbr = _teamIdx >= 0 ? TEAM_ABBRS[(_teamIdx + 1) % TEAM_ABBRS.length] : null;
const name = TEAMS[abbr] || "Unknown Team";
const slug = abbr.toLowerCase();
// Team colours for the page (css/team-colors.css): --team-primary / --team-accent.
document.documentElement.dataset.team = abbr;

// The shell already ships this as a static <title> (and matching OG tags) so
// crawlers see it; keep the two in step rather than downgrading to the abbr.
document.title = `NBN | ${name}`;

// Team pages are 11-line shells that load only this file, so shared modules are
// pulled in from here. Starts now, in parallel with the data fetches; the render
// awaits ratingsPopupReady so RatingsPopup is guaranteed defined by then. A load
// failure just means no popup — every call site guards on window.RatingsPopup.
const ratingsPopupReady = new Promise(resolve => {
  const _rp = document.createElement('script');
  _rp.src = '/ratings-popup.js';
  _rp.onload = resolve;
  _rp.onerror = resolve;
  document.head.appendChild(_rp);
});

// nbnPlayerName — "MCCOLLUM, CJ" → "CJ McCollum", the same everywhere on the
// site. displayNameFromBio falls back to plain title case until it arrives.
const namesReady = new Promise(resolve => {
  const _nm = document.createElement('script');
  _nm.src = '/names.js';
  _nm.onload = resolve;
  _nm.onerror = resolve;
  document.head.appendChild(_nm);
});

// DEPTH_SLOTS / computeStartingFive — the Overview mode's starting five. Unlike
// the popup above this is a hard dependency, not a nicety: the 'depth' branch of
// buildRosterTable calls it directly, so the render awaits this and a failure is
// logged rather than swallowed. Same file is loaded by anything else that needs
// a projected lineup, which is why it doesn't live in here any more.
const lineupReady = new Promise(resolve => {
  const _lu = document.createElement('script');
  _lu.src = '/teams/lineup.js';
  _lu.onload = resolve;
  _lu.onerror = () => { console.error('teams/lineup.js failed to load — depth chart unavailable'); resolve(); };
  document.head.appendChild(_lu);
});

// CONTRACT_TAGS / summarizeContract / the cap-hold vocabulary, shared with
// /pdc and /transactions so one deal reads the same everywhere. Hard dependency
// like lineup.js: the Overview mode calls summarizeContract on every row.
const contractReady = new Promise(resolve => {
  const _ct = document.createElement('script');
  _ct.src = '/contract.js';
  _ct.onload = resolve;
  _ct.onerror = () => { console.error('/contract.js failed to load — contract shorthand unavailable'); resolve(); };
  document.head.appendChild(_ct);
});

// Definitions behind the cap terms (Glossary.mark). A nicety: without it the
// labels are plain text.
const glossaryReady = new Promise(resolve => {
  const _gl = document.createElement('script');
  _gl.src = '/glossary.js';
  _gl.onload = _gl.onerror = resolve;
  document.head.appendChild(_gl);
});
const markTerms = (root, selector) => glossaryReady.then(() => window.Glossary?.mark(root, selector));

// The § 5.1 payment choice in the Release dialog, shared with /transactions.
const releaseTermsReady = new Promise(resolve => {
  const _rt = document.createElement('script');
  _rt.src = '/release-terms.js';
  _rt.onload = resolve;
  _rt.onerror = () => { console.error('release-terms.js failed to load — releases unavailable'); resolve(); };
  document.head.appendChild(_rt);
});

// The salary-by-day chart in the Cap Health card, and the shared wording for the
// moves it names. A nicety: without them the card simply has no chart.
const capChartReady = Promise.all(['/feed-types.js', '/cap-chart.js'].map(src => new Promise(resolve => {
  const _cc = document.createElement('script');
  _cc.src = src;
  _cc.onload = _cc.onerror = resolve;
  document.head.appendChild(_cc);
})));

// computeStepienLocked for the picks table, shared with /teams/rosters' Draft
// picks tab so the two pages lock the same picks. A failure leaves the picks
// table without its Stepien locks rather than without the table.
const picksViewReady = new Promise(resolve => {
  const _pv = document.createElement('script');
  _pv.src = '/picks-view.js';
  _pv.onload = resolve;
  _pv.onerror = () => { console.error('/picks-view.js failed to load — Stepien locks unavailable'); resolve(); };
  document.head.appendChild(_pv);
});

// NBN — /nbn-data.js's shared helpers (NBN.esc, NBN.TEAMS, ...). Team shells
// load only team.js, so it is pulled in here like contract.js.
const nbnDataReady = new Promise(resolve => {
  const _nd = document.createElement('script');
  _nd.src = '/nbn-data.js';
  _nd.onload = resolve;
  _nd.onerror = () => { console.error('/nbn-data.js failed to load'); resolve(); };
  document.head.appendChild(_nd);
});

// CapHealth — the standing rules (§ 1.3/1.4 cap and aprons, § 2.1/2.1a/2.2
// roster limits). Soft dependency: if it fails to load the
// Cap Health card stays hidden and the rest of the page is unaffected, which is
// why every call site checks window.CapHealth first.
const capHealthReady = new Promise(resolve => {
  const _ch = document.createElement('script');
  _ch.src = '/cap-health.js';
  _ch.onload = resolve;
  _ch.onerror = () => { console.error('/cap-health.js failed to load — cap health card unavailable'); resolve(); };
  document.head.appendChild(_ch);
});

// Radar — the archetype radar, shared with player pages. Soft dependency: the
// Team Identity section stays hidden if it fails to load.
const radarReady = new Promise(resolve => {
  const _rd = document.createElement('script');
  _rd.src = '/radar.js';
  _rd.onload = resolve;
  _rd.onerror = () => { console.error('/radar.js failed to load — team identity radar unavailable'); resolve(); };
  document.head.appendChild(_rd);
});

// CoachingSettings — the 2K coach-profile field/option schema, shared with the
// streamer dashboard on /committees/stream so a team's settings render the same way in
// both places. Soft dependency, like CapHealth: the Coaching tab reports
// itself unavailable rather than throwing if this fails to load.
const coachingConfigReady = new Promise(resolve => {
  const _cs = document.createElement('script');
  _cs.src = '/coaching-config.js';
  _cs.onload = resolve;
  _cs.onerror = () => { console.error('/coaching-config.js failed to load — Coaching tab unavailable'); resolve(); };
  document.head.appendChild(_cs);
});

// theme.css and nav-chrome.css are <link>ed from each team shell's <head>, not
// @imported here: a stylesheet a script inserts doesn't hold up the first
// paint, so the page drew once without components.css (bare tab buttons).
{ const _s = document.createElement('style'); _s.textContent = `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: var(--font-sans);
    background: var(--bg-page);
    color: var(--text-primary);
    min-height: 100vh;
    padding: 2rem 1rem 4rem;
  }
  /* Scales fluidly with viewport width instead of jumping at a breakpoint:
     stays at 1024px on laptop-class screens (anything ≤ ~1365px wide),
     then grows proportionally (75% of viewport) up to a 1600px ceiling
     for wide/ultrawide monitors. */
  .page { max-width: var(--page-width-wide); margin: 0 auto; }
  section { margin-bottom: 3rem; }
  .section-title { font-size: var(--text-md); font-weight: 600; margin-bottom: 0.25rem; }
  .section-sub { font-size: var(--text-sm); color: var(--text-muted); margin-bottom: 0.75rem; }

  /* The Coaching tab's sections (Note to the streamer, Rotation, Coaching
     Profile) are ruled, not boxed, like the homepage's: a 2px rule, then the
     heading in the display face. The cards inside Coaching Profile stay
     cards. */
  .settings-card { padding: 0; }
  .settings-card.note-card, .settings-subsection { border-top: 2px solid var(--text-primary); padding-top: 0.7rem; }
  .settings-subsection + .settings-subsection { margin-top: 2.5rem; }
  .settings-subtitle { font-family: var(--font-display); font-size: var(--text-lg); font-weight: 700; letter-spacing: 0.02em; text-transform: uppercase; line-height: 1.1; color: var(--text-primary); margin-bottom: 0.5rem; }
  .settings-subsub { font-size: var(--text-xs); color: var(--text-muted); margin-bottom: 0.65rem; }
  .settings-card .table-wrap { border: none; padding: 0; }
  /* Coaching Profile's group/pool cards default to a plain stack (mobile,
     and narrow desktop windows). Wide screens switch to a masonry-style
     multi-column flow instead, since each card is short but there are many
     of them — one full-width column per card was the "too wide, too long"
     complaint. CSS columns, not grid, on purpose: card heights vary a lot
     (6-row group vs. 2-row pool) and grid would equalize row heights across
     the whole set, reintroducing the wasted space this is fixing. */
  .cs-cards-grid > div { break-inside: avoid; }
  @media (min-width: 1100px) {
    /* Roster Settings (the player table) stays the wide, primary panel on
       the left; Coaching Profile becomes a narrower rail beside it instead
       of a third full-width block stacked underneath. */
    .settings-card { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(320px, 1fr); gap: 2.5rem; align-items: start; }
    .settings-card .settings-subsection + .settings-subsection { margin-top: 0; }
    .cs-cards-grid { column-width: 260px; column-gap: 1rem; }
  }
  .settings-card.note-card { display: block; margin-bottom: 2.5rem; }
  /* History (setupCoachingHistory): every version, newest first. A ruled
     list like the Rotation table; the date in the display face, what changed
     as was → now, and a version opens in place with its changes highlighted. */
  /* Coaching's own sub-tabs, Settings and History, under Front Office's
     (showCoachingSub). The smaller size says it is the second level. */
  .coaching-subnav { margin-bottom: var(--space-4); }
  .coaching-subnav > button { font-size: var(--text-xs); padding-block: 0.3rem; }
  #tab-coaching [data-csub]:not(button).sub-off { display: none !important; }
  .chist-list { border-top: 1px solid var(--border); }
  .chist-row { display: grid; grid-template-columns: 5.5rem minmax(0, 1fr); gap: 0.4rem 1rem; padding: 0.8rem 0; border-bottom: 1px solid var(--border-subtle, var(--border)); align-items: start; }
  .chist-when { font-family: var(--font-display); font-weight: 700; font-size: var(--text-base); text-transform: uppercase; letter-spacing: 0.02em; line-height: 1.15; color: var(--text-primary); }
  .chist-when span { display: block; font-family: inherit; font-weight: 600; font-size: var(--text-xs); letter-spacing: 0; color: var(--text-muted); }
  .chist-head { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35rem 0.55rem; font-size: var(--text-sm); }
  .chist-kind { font-weight: 700; color: var(--text-primary); }
  .chist-toggle { margin-left: auto; }
  .chist-kind::before { content: ''; display: inline-block; width: 0.5rem; height: 0.5rem; border-radius: 50%; margin-right: 0.45rem; vertical-align: 0.08em; background: var(--text-dim); }
  .chist-row[data-kind="saved"] .chist-kind::before { background: var(--accent-light); }
  .chist-row[data-kind="entered"] .chist-kind::before { background: var(--success); }
  .chist-row[data-kind="note"] .chist-kind::before, .chist-row[data-kind="note_cleared"] .chist-kind::before { background: var(--gold); }
  .chist-by { font-size: var(--text-xs); color: var(--text-muted); }
  .chist-changes { list-style: none; margin: 0.4rem 0 0; padding: 0; display: flex; flex-direction: column; gap: 0.2rem; font-size: var(--text-xs); color: var(--text-secondary); }
  .chist-changes .lbl { color: var(--text-muted); }
  .chist-changes s { color: var(--text-dim); text-decoration-thickness: 1px; }
  .chist-changes .now { color: var(--text-primary); font-weight: 600; }
  .chist-changes .more, .chist-quiet { color: var(--text-dim); font-size: var(--text-xs); margin-top: 0.4rem; }
  .chist-games { margin-top: 0.45rem; font-size: var(--text-xs); color: var(--text-muted); }
  .chist-games b { color: var(--text-secondary); font-weight: 600; }
  .chist-note { margin-top: 0.35rem; white-space: pre-wrap; overflow-wrap: anywhere; font-size: var(--text-sm); color: var(--text-secondary); border-left: 2px solid var(--border); padding-left: 0.6rem; }
  .chist-detail { margin-top: 0.75rem; }
  .chist-more { margin-top: 0.9rem; }
  @media (max-width: 640px) {
    .chist-row { grid-template-columns: minmax(0, 1fr); gap: 0.3rem; }
    .chist-when { display: flex; gap: 0.5rem; align-items: baseline; }
    .chist-when span { display: inline; }
  }
  .sn-text { white-space: pre-wrap; overflow-wrap: anywhere; font-size: var(--text-sm); color: var(--text-primary); }
  .sn-meta { margin-top: 0.4rem; font-size: var(--text-xs); color: var(--text-muted); }
  .sn-meta.open { color: var(--gold); }
  .sn-meta.clear { color: var(--success-light); }
  .sn-edit textarea { width: 100%; min-height: 5rem; resize: vertical; }
  .sn-count { font-size: var(--text-xs); color: var(--text-dim); margin-right: auto; }
  .settings-head { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; min-height: 2rem; margin-bottom: 0.75rem; }
  .settings-head .settings-subtitle { margin-bottom: 0; }
  .settings-by { display: flex; align-items: center; flex-wrap: wrap; gap: 0.3rem 0.5rem; min-height: 1.4rem; margin: -0.4rem 0 0.75rem; font-size: var(--text-xs); color: var(--text-muted); }
  /* A profile setting's last change: the old value with its 2K status at the
     right, then who and when. Text only wraps inside a long value. */
  .set-change { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.1rem 0.75rem; margin-top: 0.15rem; font-size: var(--text-xs); font-weight: 400; line-height: 1.4; color: var(--text-muted); text-align: left; }
  .set-change .in2k { grid-column: 2; grid-row: 1; white-space: nowrap; text-align: right; }
  .set-change .who { grid-column: 1 / -1; }
  .set-change .wait { color: var(--gold); font-weight: 600; }
  .set-change .done { color: var(--success-light); }
  .settings-actions { display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; justify-content: flex-end; }
  .ts-status { font-size: var(--text-xs); color: var(--text-muted); }

  /* Rotation (setupTeamSettingsTab). Broadcast, like the Roster tab: the
     display face for slots, figures and headings; OVR as a heat badge; rows
     ruled, not boxed; colour only where it means something (an over/under
     budget, an illegal starter, the drop target). */

  /* Minutes: a stat strip, not a progress bar with a caption. Starters and
     bench are the two parts of the 240; the bar is them, in that order. */
  .ts-summary { margin-bottom: 1rem; }
  .ts-sum-stats { display: flex; align-items: flex-end; gap: 1.5rem; flex-wrap: wrap; margin-bottom: 0.5rem; }
  .ts-sum-stat { display: flex; flex-direction: column; gap: 0.2rem; }
  .ts-sum-k { font-family: var(--font-display); font-size: var(--text-xs); font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-muted); line-height: 1; }
  .ts-sum-stat > b { font-family: var(--font-display); font-size: var(--text-lg); font-weight: 700; line-height: 1; font-variant-numeric: tabular-nums; color: var(--text-primary); }
  .ts-sum-stat .ui-statline > small { font-size: var(--text-sm); }
  .ts-sum-total { margin-left: auto; align-items: flex-end; }
  .ts-sum-total .ts-sum-k { display: flex; align-items: center; gap: 0.4rem; }
  .ts-sum-track { display: flex; height: 4px; background: var(--bg-subtle); overflow: hidden; }
  .ts-sum-track > span { display: block; height: 100%; }
  .ts-sum-start { background: var(--accent); }
  .ts-sum-bench { background: color-mix(in srgb, var(--accent) 45%, transparent); box-shadow: inset 2px 0 0 var(--bg-card); }
  .ts-summary.over .ts-sum-start, .ts-summary.over .ts-sum-bench { background: var(--danger); }
  .ts-sum-legend { display: inline-block; width: 0.6em; height: 0.6em; margin-right: 0.35em; vertical-align: 0.05em; }
  .ts-sum-legend.start { background: var(--accent); }
  .ts-sum-legend.bench { background: color-mix(in srgb, var(--accent) 45%, transparent); }

  /* The table. */
  .ts-table { width: 100%; border-collapse: collapse; font-size: var(--text-sm); }
  .ts-table th { color: var(--text-muted); text-align: left; padding: 0.4rem 0.5rem; border-bottom: 2px solid var(--text-primary); }
  .ts-table td { padding: 0.5rem; border-bottom: 1px solid var(--border-subtle); vertical-align: middle; }
  .ts-table tbody tr:last-child td { border-bottom: none; }
  /* Section headings (Starters, Bench, Inactive): a heading with its own
     minutes, not a grey band. Classes, not nth-child: the headings are rows
     of their own, so a row's index is no longer its slot (markRow). */
  .ts-table tbody tr:is(.ts-section, .ts-divider) td {
    padding: 1rem 0.5rem 0.35rem; border-bottom: 1px solid var(--border);
    font-family: var(--font-display); font-size: var(--text-sm); font-weight: 700;
    letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-secondary);
  }
  .ts-table tbody tr:first-child:is(.ts-section, .ts-divider) td { padding-top: 0.6rem; }
  .ts-sec-row { display: flex; align-items: baseline; justify-content: space-between; gap: 0.75rem; }
  .ts-sec-meta { font-family: var(--font-sans); font-size: var(--text-xs); font-weight: 500; letter-spacing: 0; text-transform: none; color: var(--text-muted); text-align: right; }
  .ts-sec-meta b { font-family: var(--font-display); font-size: var(--text-sm); font-weight: 700; letter-spacing: 0.02em; color: var(--text-primary); font-variant-numeric: tabular-nums; }
  .ts-table tbody tr.ts-inactive td:not(.ts-handle) { opacity: 0.5; }
  .ts-slot { width: 2.8rem; font-family: var(--font-display); font-size: var(--text-base); font-weight: 700; letter-spacing: 0.02em; color: var(--text-dim); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .ts-table tbody tr.ts-starter .ts-slot { color: var(--text-primary); }
  .ts-num { width: 2.6rem; text-align: center !important; font-family: var(--font-display); font-size: var(--text-base); font-weight: 600; color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .ts-name { font-weight: 600; }
  .ts-name a { color: var(--text-primary); text-decoration: none; }
  .ts-name a:hover { color: var(--link); }
  .ts-name .twoway-games, .roster-name-top .twoway-games { margin-left: 0.4rem; font-weight: 600; }
  .ts-name .ts-injury { margin-left: 0.4rem; font-weight: 600; white-space: nowrap; }
  .roster-injury { font-weight: 600; white-space: nowrap; font-style: normal; }
  .ts-ovr { width: 3rem; text-align: center !important; }
  .ts-ovr .ui-ovr { font-size: var(--text-base); }
  .ts-ovr-inline { display: none; margin-left: 0.4rem; font-size: var(--text-sm); vertical-align: 0.05em; }
  .ts-pos { width: 6.5rem; white-space: nowrap; font-family: var(--font-display); font-size: var(--text-base); font-weight: 600; letter-spacing: 0.02em; color: var(--text-primary); }
  .ts-pos2 { color: var(--text-muted); font-weight: 500; }
  .ts-pos2.ts-pos2-illegal { color: var(--danger); font-weight: 700; }
  .ts-pos2.ts-pos2-illegal.ok { color: var(--gold); }
  .ts-pin-mark { margin-left: 0.35rem; color: var(--text-muted); }
  .ts-pos-wait { margin-left: 0.35rem; font-size: var(--text-xs); color: var(--gold); }
  .ts-pos-2k { margin-left: 0.4rem; font-family: var(--font-body); font-size: var(--text-xs); font-weight: 500; color: var(--text-muted); }
  button.ts-pos-2k { padding: 0.05rem 0.4rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: none; cursor: pointer; white-space: nowrap; }
  button.ts-pos-2k:hover { color: var(--text-primary); border-color: var(--text-muted); }
  .ts-pos-btn { display: inline-flex; align-items: center; gap: 0.15rem; padding: 0.3rem 0.55rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: none; color: var(--text-primary); font: inherit; cursor: pointer; white-space: nowrap; }
  .ts-pos-btn:hover { border-color: var(--text-muted); }
  .ts-pos-btn.ts-sec-illegal .ts-pos2 { color: var(--danger); font-weight: 700; }
  .ts-pos-btn .ts-pos-2k { margin-left: 0.3rem; }
  .pp-now { font-size: var(--text-sm); margin-bottom: 0.8rem; }
  .pp-now b { font-family: var(--font-display); font-size: var(--text-base); }
  .pp-block { margin-bottom: 0.9rem; }
  .pp-block .ui-segmented { flex-wrap: wrap; }
  .pp-label { font-size: var(--text-xs); font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-muted); margin-bottom: 0.35rem; }
  .pp-note { font-size: var(--text-sm); color: var(--text-secondary); margin-bottom: 0.45rem; }
  .pp-hint { font-size: var(--text-xs); color: var(--text-muted); margin-top: 0.35rem; }
  .pp-pin { display: flex; gap: 0.5rem; align-items: flex-start; font-size: var(--text-sm); cursor: pointer; }
  .pp-pin input { margin: 0.2rem 0 0; flex: none; }
  .pp-pin small { display: block; font-size: var(--text-xs); color: var(--text-muted); }

  /* Read view minutes: a share-of-48 bar and the figure. */
  .ts-min { width: 9.5rem; text-align: right !important; white-space: nowrap; }
  .ts-minbar { display: inline-block; vertical-align: middle; width: 4.5rem; height: 3px; background: var(--bg-subtle); margin-right: 0.6rem; }
  .ts-minbar > span { display: block; height: 100%; background: var(--accent); }
  .ts-table tbody tr:not(.ts-starter) .ts-minbar > span { background: color-mix(in srgb, var(--accent) 45%, transparent); }
  .ts-minval { display: inline-block; min-width: 1.6rem; font-family: var(--font-display); font-size: var(--text-base); font-weight: 700; font-variant-numeric: tabular-nums; color: var(--text-primary); }
  .ts-minval.dim { color: var(--text-dim); font-weight: 500; }
  .ts-res-tag { font-family: var(--font-display); font-size: var(--text-xs); font-weight: 700; letter-spacing: 0.08em; color: var(--gold); }

  /* Alerts above the table: one line each, a tone stripe and an icon. */
  .ts-alert { display: flex; gap: 0.5rem; margin-bottom: 0.6rem; padding: 0.5rem 0.75rem; font-size: var(--text-sm); line-height: 1.4; border-left: 2px solid currentColor; }
  .ts-alert[hidden] { display: none; }
  .ts-alert.danger { color: var(--danger); background: color-mix(in srgb, var(--danger) 8%, transparent); }
  .ts-alert.warning { color: var(--gold); background: color-mix(in srgb, var(--gold) 8%, transparent); }
  .ts-alert::before { flex: none; margin-top: 0.2em; }

  /* An illegal starter: a danger stripe on the row's edge and a faint tint,
     not a solid red block. */
  .ts-table tbody tr.ts-illegal td { background: color-mix(in srgb, var(--danger) 9%, transparent); }
  .ts-table tbody tr.ts-illegal td:first-child { box-shadow: inset 3px 0 0 var(--danger); }
  .ts-table tbody tr.ts-illegal :is(.ts-pos, .ts-pos-sub) { color: var(--danger); }
  .ts-table tbody tr.ts-illegal .ts-slot { color: var(--danger); }

  /* Edit mode: a toolbar (view switch, sort tools), one line of help. */
  .ts-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 0.6rem; }
  .ts-tools { display: flex; gap: 0.4rem; }
  .ts-help { margin-bottom: 1rem; font-size: var(--text-sm); color: var(--text-muted); line-height: 1.45; }
  .ts-help b { color: var(--text-secondary); font-weight: 600; }
  #team-settings-wrap[data-view="details"] :is(.ts-tools-lineup, .ts-only-lineup),
  #team-settings-wrap[data-view="lineup"] .ts-only-details { display: none; }

  /* Edit controls. Square, quiet until used. */
  .ts-input { height: 2rem; padding: 0 0.4rem; font-size: var(--text-sm); border-radius: var(--radius-sm); }
  .ts-num-input { width: 2.6rem; text-align: center; font-family: var(--font-display); font-size: var(--text-base); font-weight: 700; }
  .ts-pos-edit { display: inline-flex; align-items: center; gap: 0.4rem; }
  .ts-min-edit { display: inline-flex; align-items: center; gap: 0.4rem; }
  .ts-stepper { display: inline-flex; align-items: stretch; height: 2rem; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg-page); overflow: hidden; }
  .ts-stepper button { width: 1.75rem; border: none; background: none; color: var(--text-muted); font: inherit; font-size: var(--text-base); line-height: 1; cursor: pointer; padding: 0; }
  .ts-stepper button:hover:not(:disabled) { background: var(--bg-hover); color: var(--text-primary); }
  .ts-stepper button:disabled { cursor: default; opacity: 0.4; }
  .ts-stepper input { width: 2.4rem; height: 100%; border: none; border-radius: 0; background: none; text-align: center; font-family: var(--font-display); font-size: var(--text-base); font-weight: 700; font-variant-numeric: tabular-nums; padding: 0; -moz-appearance: textfield; }
  .ts-stepper input:focus { outline: none; }
  .ts-stepper:focus-within { border-color: var(--accent); box-shadow: var(--focus-ring); }
  .ts-stepper input::-webkit-outer-spin-button, .ts-stepper input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
  .ts-min-edit:has(.ts-res input:checked) .ts-stepper { opacity: 0.35; }
  /* RES is a toggle drawn as a square chip; the checkbox inside
     stays the control, for the keyboard and for the code that reads it. */
  .ts-res {
    position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 0.25rem;
    height: 2rem; min-width: 2rem; padding: 0 0.5rem;
    font-family: var(--font-display); font-size: var(--text-sm); font-weight: 700; letter-spacing: 0.06em;
    color: var(--text-dim); border: 1px solid var(--border); border-radius: var(--radius-sm);
    cursor: pointer; user-select: none;
  }
  .ts-res:hover { color: var(--text-secondary); border-color: var(--text-muted); }
  .ts-res input { position: absolute; opacity: 0; pointer-events: none; }
  .ts-res:has(input:checked) { color: var(--gold); border-color: color-mix(in srgb, var(--gold) 45%, transparent); background: color-mix(in srgb, var(--gold) 12%, transparent); }
  .ts-res:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 1px; }
  .ts-res:has(input:disabled) { opacity: 0.4; cursor: default; }

  /* Edit mode's two views of the same rows: Lineup (order and minutes) and
     Details (jersey, secondary, pin). One table, so nothing has to be kept
     in sync between them; each view hides the other's columns. */
  .ts-view-lineup .ts-num, .ts-view-lineup .ts-pos-edit { display: none; }
  .ts-view-details .ts-handle, .ts-view-details .ts-min, .ts-view-details .ts-pos-text { display: none; }

  /* Dragging. The whole row is the grab area in Lineup view (press and hold
     on touch); its controls keep working as controls. */
  .ts-handle { width: 1.8rem; padding: 0.3rem 0.1rem !important; }
  .drag-handle {
    display: inline-flex; align-items: center; justify-content: center;
    width: 1.6rem; height: 2rem; cursor: grab; color: var(--text-dim);
    font-size: var(--text-base); user-select: none; touch-action: none;
    border: none; background: none; padding: 0; font-family: inherit; border-radius: var(--radius-sm);
  }
  .drag-handle:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
  .ts-view-lineup tbody tr.ts-row { cursor: grab; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
  .ts-view-lineup tbody tr.ts-row:hover td { background: var(--bg-hover); }
  .ts-view-lineup tbody tr.ts-row:hover .drag-handle { color: var(--text-secondary); }
  body.ts-dragging .ts-view-lineup tbody tr.ts-row:hover:not(.ts-illegal) td { background: none; }
  .ts-view-lineup tbody tr.ts-row :is(input, button:not(.drag-handle), label) { cursor: auto; }
  .ts-table.editing .ts-name a { pointer-events: none; color: inherit; }
  /* Where the lifted player came from: a hatched hole the size of his row. */
  #team-settings-wrap tr.dragging td {
    background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--accent) 14%, transparent) 0 6px, transparent 6px 12px);
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--accent) 50%, transparent), inset 0 -1px 0 color-mix(in srgb, var(--accent) 50%, transparent);
  }
  #team-settings-wrap tr.dragging td > * { visibility: hidden; }
  /* A swap: the row he'd trade places with, lit and outlined. */
  #team-settings-wrap tr.ts-swap-target td {
    background: color-mix(in srgb, var(--accent) 24%, transparent);
    box-shadow: inset 0 2px 0 var(--accent), inset 0 -2px 0 var(--accent);
  }
  #team-settings-wrap tr.ts-swap-target td:first-child { box-shadow: inset 4px 0 0 var(--accent), inset 0 2px 0 var(--accent), inset 0 -2px 0 var(--accent); }
  #team-settings-wrap tr.ts-swap-target td:last-child { box-shadow: inset -2px 0 0 var(--accent), inset 0 2px 0 var(--accent), inset 0 -2px 0 var(--accent); }
  /* A move: a thick bar on the boundary, tinted either side, with its flag. */
  .ts-drop-bar {
    position: fixed; z-index: 1001; height: 18px; margin-top: -9px; pointer-events: none;
    display: flex; align-items: center; justify-content: flex-end;
    background: color-mix(in srgb, var(--accent) 18%, transparent);
  }
  .ts-drop-bar::before { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 4px; margin-top: -2px; background: var(--accent); }
  .ts-drop-tag {
    position: relative; margin-right: 0.5rem; padding: 0.2rem 0.5rem;
    font-family: var(--font-display); font-size: var(--text-sm); font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; line-height: 1.1;
    color: var(--text-on-accent); background: var(--accent-fill); border-radius: var(--radius-sm); white-space: nowrap;
  }
  .ts-drop-flag { position: fixed; z-index: 1001; margin: 0; transform: translate(-100%, -50%); pointer-events: none; }
  :is(.ts-drop-bar, .ts-drop-flag)[hidden] { display: none; }
  /* The lifted row: off the table, scaled toward you, with the overlay
     shadow, and a strip under it saying where he'd land. */
  .ts-lift {
    position: fixed; z-index: 1002; pointer-events: none;
    background: var(--bg-card); border: 1px solid var(--accent); border-radius: var(--radius); overflow: hidden;
    transform-origin: 50% 100%;
  }
  .ts-lift.up { transform: scale(1.04); box-shadow: var(--shadow-overlay); }
  .ts-lift table { width: 100%; border-collapse: collapse; }
  .ts-lift td { border-bottom: none !important; background: var(--bg-card); }
  .ts-lift tr.ts-inactive td:not(.ts-handle) { opacity: 1; }
  .ts-lift .drag-handle { color: var(--accent-light); }
  .ts-lift-tag {
    padding: 0.35rem 0.75rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    font-family: var(--font-display); font-size: var(--text-sm); font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase;
    color: var(--text-on-accent); background: var(--accent-fill);
  }
  .ts-lift-tag b { font-size: var(--text-md); letter-spacing: 0.02em; }
  .ts-lift-tag.idle { color: var(--text-muted); background: var(--bg-subtle); }
  .ts-lift.landing .ts-lift-tag { opacity: 0; }
  @media (prefers-reduced-motion: no-preference) {
    .ts-lift { transition: transform 0.16s ease-out, box-shadow 0.16s ease-out, top 0.15s ease-out; }
    .ts-lift.tracking { transition: transform 0.16s ease-out, box-shadow 0.16s ease-out; }
    .ts-lift.landing { transition: transform 0.18s ease-in, box-shadow 0.18s ease-in, top 0.18s ease-in, left 0.18s ease-in; }
    .ts-lift.landing .ts-lift-tag { transition: opacity 0.1s; }
    #team-settings-wrap tr.ts-landed td { animation: ts-landed 0.9s ease-out; }
    @keyframes ts-landed {
      from { background-color: color-mix(in srgb, var(--accent) 34%, transparent); }
      to { background-color: transparent; }
    }
  }

  /* Swipe to set minutes: the stepper takes horizontal swipes (the page
     keeps vertical ones), and a readout floats above it while one is on. */
  .ts-stepper { touch-action: pan-y; }
  .ts-stepper input:not(:disabled) { cursor: ew-resize; }
  .ts-stepper.scrubbing { border-color: var(--accent); box-shadow: var(--focus-ring); }
  .ts-stepper.scrubbing input { color: var(--accent-light); }
  body.ts-scrubbing, body.ts-scrubbing * { cursor: ew-resize !important; -webkit-user-select: none; user-select: none; }
  .ts-scrub {
    position: fixed; z-index: 1003; pointer-events: none; transform: translate(-50%, -100%);
    min-width: 10rem; padding: 0.55rem 0.85rem 0.6rem; text-align: center;
    background: var(--bg-card); border: 1px solid var(--border); border-top: 3px solid var(--accent);
    border-radius: var(--radius); box-shadow: var(--shadow-overlay);
  }
  .ts-scrub-name { font-size: var(--text-xs); font-weight: 600; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 14rem; }
  .ts-scrub-val { display: flex; align-items: baseline; justify-content: center; gap: 0.3rem; margin-top: 0.15rem; }
  .ts-scrub-val b { font-family: var(--font-display); font-size: var(--text-2xl); font-weight: 700; line-height: 1; font-variant-numeric: tabular-nums; color: var(--text-primary); }
  .ts-scrub-val small { font-family: var(--font-display); font-size: var(--text-sm); font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-muted); }
  .ts-scrub-val .ui-chip { align-self: center; }
  .ts-scrub-track { height: 4px; margin-top: 0.45rem; background: var(--bg-subtle); }
  .ts-scrub-track > span { display: block; height: 100%; background: var(--accent); }
  .ts-scrub-hint { margin-top: 0.35rem; font-size: var(--text-xs); color: var(--text-dim); }
  body.ts-dragging, body.ts-dragging * { cursor: grabbing !important; -webkit-user-select: none; user-select: none; }

  .ts-pos-sub { display: none; }
  /* A phone: the name has the first line of its cell to itself, and the
     positions and any badges share the second. The rating keeps its column
     in the read view. The edit table needs that width for its controls (too
     wide and the browser zooms the whole page out), so there the rating
     leads the second line. Details drops the slot, since its rows are in
     lineup order anyway. */
  @media (max-width: 640px) {
    .ts-minbar, .ts-table.editing .ts-ovr, .ts-table:not(.editing) .ts-num { display: none; }
    .ts-who { display: flex; flex-wrap: wrap; align-items: center; gap: 0.2rem 0.5rem; }
    .ts-who > * { order: 3; }
    .ts-who > a { order: 0; flex: 1 0 100%; }
    .ts-table.editing .ts-ovr-inline { display: inline-block; order: 1; }
    .ts-who > :is(.ts-ovr-inline, .twoway-games, .ts-injury) { margin-left: 0; }
    .ts-table td, .ts-table th { padding-inline: 0.3rem; }
    .ts-table td.ts-name { white-space: normal; }
    .ts-table:not(.ts-view-details) .ts-pos { display: none; }
    .ts-table:not(.ts-view-details) .ts-pos-sub { display: block; order: 2; font-family: var(--font-display); font-size: var(--text-sm); font-weight: 600; letter-spacing: 0.02em; color: var(--text-secondary); }
    .ts-sub-num { margin-right: 0.5rem; color: var(--text-muted); }
    .ts-view-details .ts-slot { display: none; }
    .ts-table.editing .ts-handle { width: 1.3rem; }
    .ts-slot { width: 2.3rem; }
    .drag-handle { width: 1.2rem; }
    .ts-table .ts-min { width: auto; }
    .ts-min-edit { gap: 0.25rem; }
    .ts-stepper button { width: 1.45rem; }
    .ts-stepper input { width: 1.9rem; }
    .ts-res { padding: 0 0.35rem; min-width: 0; }
    .ts-sum-stats { gap: 1rem; }
    .ts-sec-hint { display: none; }
  }
  /* Overview roster on a phone: slot and name only, with position, OVR, age,
     contract and stat line as two lines under the name (.roster-sub). */
  .roster-sub { display: none; }
  @media (max-width: 640px) {
    #roster-wrap table.roster-mode-depth th:nth-child(n+3),
    #roster-wrap table.roster-mode-depth td:nth-child(n+3) { display: none; }
    #roster-wrap table.roster-mode-depth td { white-space: normal; }
    #roster-wrap table.roster-mode-depth td.whatif-actions-cell,
    #roster-wrap table.roster-mode-depth th:last-child:empty { display: table-cell; }
    .roster-sub { display: flex; flex-direction: column; gap: 0.1rem; margin-top: 0.25rem; padding-left: 2.2rem; }
    .roster-sub-facts { font-size: var(--text-sm); color: var(--text-secondary); font-variant-numeric: tabular-nums; }
    .roster-sub-deal { font-size: var(--text-xs); color: var(--text-muted); font-variant-numeric: tabular-nums; }
  }
  @media (max-width: 640px) {
    #roster-wrap table.roster-mode-depth .roster-name-top { flex-wrap: wrap; row-gap: 0.25rem; }
  }
  /* ── Redesign (2026-11): hero, sticky section bar, season dashboard ── */
  .tn { --tp: var(--team-primary); --ta: var(--team-accent); --tc: var(--team-chart, var(--tp)); }
  /* Flat team band with the accent stripe, like every team header: the
     design system has no gradients (docs/design-system.md). */
  .tn-hero { position: relative; overflow: hidden; border-radius: var(--radius); color: white;
    background: var(--tp);
    padding: 1.6rem 1.75rem 1.5rem; margin-bottom: 1rem; display: grid; grid-template-columns: 1fr auto; gap: 1.5rem; align-items: end; }
  .tn-hero::after { content: ''; position: absolute; inset: auto 0 0 0; height: 4px; background: var(--ta); }
  /* The team's secondary mark, not the logo already on the left
     (logos/secondary/, sources.json). #tn-wm tints it white by its own
     light and dark, so every mark reads on every band colour. */
  .tn-watermark { position: absolute; right: 330px; top: 50%; transform: translateY(-50%); height: calc(100% - 2rem); width: auto; max-width: 26%;
    object-fit: contain; object-position: center; opacity: 0.13; filter: url(#tn-wm); pointer-events: none; }
  .tn-hero-main, .tn-hero-side { position: relative; z-index: 1; min-width: 0; }
  .tn-hero-side { display: flex; flex-direction: column; align-items: stretch; gap: 0.75rem; }
  .tn-hero-side .tn-share { align-self: flex-end; }
  .tn-hero-btns { display: flex; gap: 0.5rem; align-self: flex-end; }
  a.tn-share { text-decoration: none; }
  .tn-name-row { display: flex; align-items: center; gap: 1rem; }
  .tn-arrow { color: white; opacity: 0.6; font-size: var(--text-xl); line-height: 1; text-decoration: none; padding: 0 0.15rem; }
  .tn-arrow:hover { opacity: 1; }
  .tn-logo { width: 64px; height: 64px; border-radius: 50%; background: white; padding: 6px; flex: none; }
  .tn-name { font-family: var(--font-display); font-weight: 700; font-size: var(--text-2xl); line-height: 1; text-transform: uppercase; letter-spacing: 0.01em; margin: 0; color: white; }
  /* The name's one line of franchise facts (renderHeaderFacts): "251–255 ALL-TIME". */
  .tn-facts { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-5); margin-top: 0.3rem;
    font-family: var(--font-display); font-size: var(--text-sm); font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase; color: rgba(255,255,255,0.85); }
  .tn-facts:empty { display: none; }
  .tn-facts .thf b { font-size: var(--text-lg); font-weight: 700; letter-spacing: 0.01em; color: white; }
  .tn-facts a.thf { color: inherit; text-decoration: none; }
  .tn-facts a.thf:hover b { text-decoration: underline; }
  .tn-facts .thf-owner { flex-basis: 100%; order: -1; color: rgba(255,255,255,0.7); }
  .tn-record { display: flex; flex-wrap: wrap; gap: 0.25rem 2rem; margin-top: 1.25rem; align-items: baseline; }
  .tn-record:empty { display: none; }
  .tn-record .big { font-family: var(--font-display); font-weight: 700; font-size: calc(var(--text-2xl) * 1.5); line-height: 0.9; font-variant-numeric: tabular-nums; }
  .tn-record .stat { display: flex; flex-direction: column; }
  .tn-record .stat b { font-family: var(--font-display); font-size: var(--text-lg); line-height: 1; font-weight: 700; }
  .tn-record .stat span { font-size: var(--text-xs); text-transform: uppercase; letter-spacing: 0.08em; opacity: 0.75; margin-top: 0.15rem; }
  .tn-share { background: transparent; color: white; border: 1px solid rgba(255,255,255,0.5); border-radius: var(--radius-sm);
    font: inherit; font-size: var(--text-sm); padding: 0.25rem 0.7rem; cursor: pointer; }
  .tn-share:hover { background: rgba(255,255,255,0.12); }
  /* Coaching, for the team's own staff: a solid button under the next game,
     the one bright thing on the band. Off-white, tinted toward the team's
     colour, so it stands out without glaring. */
  .tn-coach { display: flex; align-items: center; gap: 0.75rem; min-width: 230px; padding: 0.75rem 1rem;
    background: color-mix(in srgb, var(--tp) 10%, white); color: color-mix(in srgb, var(--tp) 25%, black); border-radius: var(--radius); text-decoration: none; }
  .tn-coach[hidden] { display: none; }
  .tn-coach:hover { background: color-mix(in srgb, var(--tp) 18%, white); text-decoration: none; }
  .tn-coach .ui-icon { font-size: var(--text-xl); color: var(--tp); }
  .tn-coach b { font-family: var(--font-display); font-weight: 700; font-size: var(--text-lg); text-transform: uppercase; letter-spacing: 0.03em; line-height: 1.1; }
  .tn-next { display: block; background: rgba(0,0,0,0.34); border: 1px solid rgba(255,255,255,0.18); border-radius: var(--radius);
    padding: 0.9rem 1rem; min-width: 230px; color: white; text-decoration: none; }
  .tn-next:hover { background: rgba(0,0,0,0.4); }
  .tn-next .lbl { font-size: var(--text-xs); letter-spacing: 0.1em; text-transform: uppercase; opacity: 0.75; }
  .tn-next .match { display: flex; align-items: center; gap: 0.6rem; margin: 0.4rem 0; font-family: var(--font-display); font-weight: 700; font-size: var(--text-lg); }
  .tn-next .match img { width: 34px; height: 34px; }
  .tn-next .when { font-size: var(--text-sm); opacity: 0.85; }
  /* White, not the accent: several teams' accent is close to their band (Chicago's red on red). */
  .tn-next .go { font-size: var(--text-sm); margin-top: 0.4rem; color: white; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; text-decoration-color: rgba(255,255,255,0.45); }
  .tn-nav { position: sticky; top: 0; z-index: 20; background: var(--bg-page); display: flex; gap: 0.25rem; overflow-x: auto;
    border-bottom: 1px solid var(--border); margin: 0 0 1.25rem; scrollbar-width: none; }
  .tn-nav a { font-family: var(--font-display); font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; font-size: var(--text-md);
    color: var(--text-muted); text-decoration: none; padding: 0.7rem 0.8rem; border-bottom: 3px solid transparent; white-space: nowrap; }
  .tn-nav a.on, .tn-nav a:hover { color: var(--text-primary); border-bottom-color: var(--tc); }
  .tn-section { scroll-margin-top: 3.5rem; margin-bottom: 2.5rem; }
  .tn-section .tab-panel { scroll-margin-top: 3.5rem; }
  .tn-h2 { font-family: var(--font-display); font-weight: 700; text-transform: uppercase; letter-spacing: 0.03em; font-size: var(--text-xl);
    margin: 0 0 0.85rem; display: flex; align-items: baseline; gap: 0.75rem; }
  .tn-h2 small { font-size: var(--text-sm); color: var(--text-muted); font-weight: 600; letter-spacing: 0.05em; }
  .tn-grid { display: grid; gap: 1rem; grid-template-columns: repeat(12, 1fr); }
  .tn-card { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius); padding: 1rem 1.1rem; min-width: 0; }
  .tn-card h3 { font-size: var(--text-xs); text-transform: uppercase; letter-spacing: 0.09em; color: var(--text-muted); font-weight: 700;
    margin: 0 0 0.75rem; display: flex; justify-content: space-between; gap: 1rem; }
  .tn-card h3 a { color: var(--text-muted); text-decoration: none; font-weight: 600; letter-spacing: 0.04em; text-transform: none; white-space: nowrap; }
  .tn-card h3 a:hover { color: var(--text-primary); }
  .span-5 { grid-column: span 5; } .span-7 { grid-column: span 7; } .span-12 { grid-column: span 12; }
  @media (max-width: 900px) { .tn-grid > * { grid-column: span 12; } }
  .tn-form { display: flex; align-items: center; gap: 4px; height: 120px; }
  .tn-form a { flex: 1; display: flex; flex-direction: column; height: 100%; text-decoration: none; }
  .tn-form .half { height: 50%; display: flex; } .tn-form .half.top { align-items: flex-end; } .tn-form .half.bot { align-items: flex-start; }
  .tn-form .bar { width: 100%; border-radius: var(--radius-sm); }
  .tn-form .w { background: var(--success-light); } .tn-form .l { background: var(--danger-light); }
  .tn-form-axis { display: flex; gap: 4px; margin-top: 0.4rem; }
  .tn-form-axis span { flex: 1; text-align: center; font-size: var(--text-xs); color: var(--text-dim); overflow: hidden; white-space: nowrap; }
  .tn-form-axis i { font-style: normal; }
  .tn-form-sum { display: flex; gap: 0.5rem 1.5rem; margin-top: 0.9rem; font-size: var(--text-sm); color: var(--text-secondary); flex-wrap: wrap; }
  .tn-form-sum b { color: var(--text-primary); font-variant-numeric: tabular-nums; }
  .tn-stand { width: 100%; border-collapse: collapse; font-size: var(--text-sm); font-variant-numeric: tabular-nums; white-space: normal; }
  .tn-stand td { padding: 0.32rem 0.25rem; color: var(--text-secondary); }
  .tn-stand td.r { text-align: right; } .tn-stand td.seed { width: 1.5rem; color: var(--text-dim); }
  .tn-stand tr.me td { color: var(--text-primary); font-weight: 700; background: color-mix(in srgb, var(--tc) 18%, transparent); }
  .tn-stand tr.cut td { border-bottom: 1px dashed var(--border); }
  .tn-stand tbody tr { border: 0; } .tn-stand tbody tr:hover { background: none; }
  .tn-stand img { width: 18px; height: 18px; vertical-align: -4px; margin-right: 0.4rem; }
  .tn-stand a { color: inherit; text-decoration: none; }
  .tn-leaders { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.75rem; }
  .tn-leader { text-align: center; text-decoration: none; color: inherit; }
  .tn-leader img { width: 64px; height: 64px; border-radius: 50%; object-fit: cover; background: var(--bg-subtle); border: 2px solid var(--tc); }
  .tn-leader .v { font-family: var(--font-display); font-size: var(--text-xl); font-weight: 700; line-height: 1; margin-top: 0.35rem; }
  .tn-leader .k { font-size: var(--text-xs); text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-muted); }
  .tn-leader .n { font-size: var(--text-sm); margin-top: 0.2rem; color: var(--text-secondary); }
  .tn-fives { display: grid; grid-template-columns: 1fr auto 1fr; gap: 0.25rem 0.75rem; font-size: var(--text-sm); }
  .tn-fives .hd { font-family: var(--font-display); font-weight: 700; font-size: var(--text-md); }
  .tn-fives .r { text-align: right; }
  .tn-fives .pos { color: var(--text-dim); text-align: center; font-size: var(--text-xs); font-weight: 700; align-self: center; }
  .tn-fives .p { color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tn-fives .p b { color: var(--text-primary); font-variant-numeric: tabular-nums; }
  .tn-fives .p.edge b { color: var(--success-light); }
  .tn-inj { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.3rem; font-size: var(--text-sm); }
  .tn-inj li { display: flex; justify-content: space-between; gap: 1rem; color: var(--text-muted); }
  .tn-inj a { color: var(--text-primary); text-decoration: none; }
  .tn-starters { display: grid; grid-template-columns: repeat(5, 1fr); gap: 0.75rem; margin-bottom: 1.25rem; }
  .tn-starters:empty { display: none; }
  @media (max-width: 900px) { .tn-starters { grid-template-columns: 1fr; } }
  .tn-pc { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden;
    text-decoration: none; color: inherit; display: flex; flex-direction: column; }
  .tn-pc:hover { border-color: var(--tc); }
  .tn-pc .top { position: relative; height: 112px; background: var(--tp); border-bottom: 3px solid var(--ta); }
  .tn-pc .top img { position: absolute; bottom: 0; left: 50%; transform: translateX(-50%); height: 104px; width: 104px; object-fit: cover; border-radius: 50% 50% 0 0; }
  .tn-pc .slot { position: absolute; top: 0.5rem; left: 0.6rem; font-family: var(--font-display); font-weight: 700; color: white; opacity: 0.85; }
  .tn-pc .ovr { position: absolute; top: 0.45rem; right: 0.55rem; font-family: var(--font-display); font-weight: 700; font-size: var(--text-lg); color: white;
    background: rgba(0,0,0,0.35); border-radius: var(--radius-sm); padding: 0 0.4rem; }
  .tn-pc .body { padding: 0.65rem 0.75rem 0.75rem; }
  .tn-pc .nm { font-weight: 700; font-size: var(--text-base); line-height: 1.2; }
  .tn-pc .sub { font-size: var(--text-sm); color: var(--text-muted); margin-top: 0.1rem; }
  .tn-pc .line { display: flex; justify-content: space-between; margin-top: 0.55rem; font-variant-numeric: tabular-nums; }
  .tn-pc .line div { text-align: center; } .tn-pc .line b { display: block; font-size: var(--text-md); }
  .tn-pc .line span { font-size: var(--text-xs); color: var(--text-muted); letter-spacing: 0.08em; }
  .tn-pc .deal { font-size: var(--text-sm); color: var(--text-secondary); margin-top: 0.55rem; padding-top: 0.5rem; border-top: 1px solid var(--border-subtle); }
  @media (max-width: 900px) {
    .tn-pc { flex-direction: row; } .tn-pc .top { width: 96px; height: auto; min-height: 96px; flex: none; }
    .tn-pc .top img { height: 84px; width: 84px; } .tn-pc .body { flex: 1; }
  }
  #cap-card { margin-bottom: 1.25rem; }
  .tn-capbar { position: relative; height: 34px; background: var(--bg-subtle); border-radius: var(--radius-sm); margin: 2.2rem 0 2.6rem; }
  .tn-capbar .fill { position: absolute; inset: 0 auto 0 0; background: var(--tc); border-radius: var(--radius-sm); }
  .tn-capbar .mk { position: absolute; top: -8px; bottom: -8px; width: 2px; background: var(--text-secondary); }
  .tn-capbar .mk span { position: absolute; left: 50%; transform: translateX(-50%); font-size: var(--text-xs); white-space: nowrap; color: var(--text-muted); }
  .tn-capbar .mk.up span { top: -1.45rem; } .tn-capbar .mk.down span { bottom: -1.45rem; }
  .tn-capbar .mk span b { color: var(--text-secondary); font-weight: 600; }
  .tn-caplegend { display: none; }
  .tn-capfacts { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 0.75rem; }
  .tn-capfacts b { display: block; font-family: var(--font-display); font-size: var(--text-lg); font-weight: 700; font-variant-numeric: tabular-nums; }
  .tn-capfacts span { font-size: var(--text-xs); text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); }
  .tn-owner { margin-bottom: 1.5rem; border-color: color-mix(in srgb, var(--tc) 60%, var(--border)); background: color-mix(in srgb, var(--tc) 8%, var(--bg-card)); }
  .tn-owner[hidden] { display: none; }
  .tn-owner summary { cursor: pointer; list-style: none; display: flex; justify-content: space-between; gap: 1rem; align-items: center; }
  .tn-owner summary::-webkit-details-marker { display: none; }
  .tn-owner .os-title { font-size: var(--text-xs); text-transform: uppercase; letter-spacing: 0.09em; color: var(--text-primary); font-weight: 700; }
  .tn-owner .os-brief { font-size: var(--text-sm); color: var(--text-secondary); }
  .tn-owner .os-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.75rem 1.5rem; margin-top: 0.9rem; }
  .tn-owner ul { list-style: none; padding: 0; margin: 0; font-size: var(--text-sm); display: flex; flex-direction: column; gap: 0.3rem; }
  .tn-owner li { display: flex; justify-content: space-between; gap: 0.75rem; color: var(--text-secondary); }
  .tn-owner li .when { color: var(--text-muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .tn-owner.tn-off { display: none; }
  /* History's sub-tabs: one group of its sections at a time (showSub). */
  .tn-subnav { display: flex; max-width: 100%; overflow-x: auto; scrollbar-width: none; margin: 0 0 var(--space-5); }
  .tn-subnav::-webkit-scrollbar { display: none; }
  /* display above beats the browser's own [hidden] rule: without this a visitor
     saw Front Office's Coaching button, which only the team's staff should. */
  .tn-subnav[hidden] { display: none; }
  .tn-subnav button { white-space: nowrap; }
  #history section[data-sub].sub-off { display: none !important; }
  #office [data-osub].sub-off { display: none !important; }
  #office-subnav > [hidden] { display: none; }
  /* Front Office's Trade Block and Staffing (renderTradeBlockTab, renderStaffingTab). */
  .tb-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-4); }
  .tb-head .section-title { margin-bottom: 0; }
  .tb-stand { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); margin: var(--space-4) 0; font-size: var(--text-sm); color: var(--text-secondary); }
  .tb-stand-label { font-weight: 700; color: var(--text-primary); }
  .tb-save { font-size: var(--text-xs); color: var(--text-muted); margin-left: auto; }
  .tb-save.err { color: var(--danger); }
  .tb-table select { min-width: 8.5rem; }
  .tb-table .ui-input { width: 100%; min-width: 12rem; }
  .tb-table td.num, .tb-table th.num { text-align: right; font-variant-numeric: tabular-nums; }
  .tb-list { list-style: none; padding: 0; margin: 0 0 var(--space-5); border-top: 1px solid var(--border); }
  .tb-list li { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.3rem 0.6rem; padding: 0.55rem 0; border-bottom: 1px solid var(--border-subtle, var(--border)); font-size: var(--text-sm); }
  .tb-list li .tb-note { color: var(--text-muted); flex-basis: 100%; }
  .tb-list li a { font-weight: 600; color: var(--text-primary); text-decoration: none; }
  .tb-list li a:hover { color: var(--accent-light); text-decoration: underline; }
  .tb-h3 { font-size: var(--text-sm); font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-muted); margin: var(--space-5) 0 var(--space-2); }
  .tb-empty { color: var(--text-muted); font-size: var(--text-sm); }
  .staff-form { display: flex; flex-direction: column; gap: var(--space-3); max-width: 34rem; }
  .staff-form .staff-roles { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-5); font-size: var(--text-sm); }
  .staff-form label { display: inline-flex; align-items: center; gap: 0.4rem; }
  .staff-form .staff-actions { display: flex; align-items: center; gap: var(--space-3); }
  .tn-owner li.none { color: var(--text-muted); }
  .tn-owner li a { color: var(--text-primary); text-decoration: none; }
  .tn-owner li a:hover { color: var(--accent-light); text-decoration: underline; }
  .tn-owner .lbl { font-size: var(--text-xs); text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); font-weight: 700; margin-bottom: 0.35rem; }
  .tn-owner .tools { display: flex; flex-wrap: wrap; gap: 0.4rem; }
  @media (max-width: 640px) {
    .tn-hero { grid-template-columns: 1fr; padding: 1.25rem 1.1rem 1.1rem; }
    .tn-hero-side { align-items: stretch; } .tn-share { align-self: flex-end; }
    .tn-record { display: grid; grid-template-columns: repeat(3, auto); justify-content: start; gap: 0.5rem 1.5rem; }
    .tn-record .big { grid-column: 1 / -1; }
    .tn-form-axis .at { display: none; }
    .tn-facts { gap: 0 var(--space-3); font-size: var(--text-xs); } .tn-facts .thf b { font-size: var(--text-md); }
    .tn-name { font-size: var(--text-xl); } .tn-logo { width: 48px; height: 48px; } .tn-arrow { display: none; }
    .tn-record .big { font-size: var(--text-2xl); } .tn-next { min-width: 0; }
    .tn-watermark { top: 1rem; transform: none; height: 170px; max-width: 62%; right: -12px; object-position: right center; }
    .tn-capbar { margin: 1rem 0; } .tn-capbar .mk span { display: none; }
    .tn-caplegend { display: flex; flex-wrap: wrap; gap: 0.25rem 1rem; font-size: var(--text-xs); color: var(--text-muted); margin: -0.25rem 0 1rem; }
    .tn-caplegend b { color: var(--text-secondary); font-weight: 600; }
  }
  .status { text-align: center; padding: 3rem; color: var(--text-muted); font-size: var(--text-base); }
  .rec-card a { color: var(--text-primary); text-decoration: none; }
  .rec-card a:hover { color: var(--link); }
  .alltime-capped tbody tr:nth-child(n+26) { display: none; }
  .alltime-more { margin-top: 0.75rem; }
  .alltime-view { margin-bottom: 0.75rem; }
  .draft-rights { display: inline-flex; align-items: center; gap: 0.35rem; color: var(--text-secondary); font-size: var(--text-sm); }
  .draft-rights img { width: 18px; height: 18px; object-fit: contain; }
  .draft-rights b { color: var(--text-primary); font-weight: 600; }
  .rival-opp b { font-weight: 600; }
  .personnel-name a { font-weight: 600; }
  .rec-grid { display: grid; gap: 0.75rem; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
  .rec-card {
    background: var(--bg-card); border: 1px solid var(--border);
    border-radius: var(--radius); padding: 0.9rem 1rem;
  }
  .rec-stat {
    font-size: var(--text-xs); text-transform: uppercase; letter-spacing: 0.06em;
    color: var(--text-muted); font-weight: 600; margin-bottom: 0.5rem;
  }
  .rec-top { display: flex; align-items: baseline; gap: 0.5rem; }
  .rec-top .val {
    font-size: var(--text-xl); font-weight: 700; color: var(--accent-light);
    font-variant-numeric: tabular-nums; line-height: 1;
  }
  .rec-top .who { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--text-sm); font-weight: 600; }
  .rec-when { font-size: var(--text-xs); color: var(--text-muted); margin-top: 0.2rem; }
  .rec-rest { margin-top: 0.6rem; border-top: 1px solid var(--border-subtle); padding-top: 0.4rem; }
  .rec-row { display: flex; gap: 0.5rem; font-size: var(--text-xs); padding: 0.15rem 0; align-items: baseline; }
  .rec-row .val { font-variant-numeric: tabular-nums; color: var(--text-secondary); min-width: 2.6rem; }
  .rec-row .who { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rec-row .when { margin-left: auto; color: var(--text-dim); white-space: nowrap; font-size: var(--text-xs); }
  .rec-po { color: var(--gold); font-weight: 700; }
  .rec-group-title { font-size: var(--text-sm); font-weight: 700; margin: 0 0 0.5rem; }
  .rec-group-title:not(:first-child) { margin-top: 1.25rem; }
  table { width: 100%; border-collapse: collapse; font-size: var(--text-base); white-space: nowrap; }
  thead th {
    padding: 0.7rem 1rem;
    text-align: left;
    font-size: var(--text-xs);
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-muted);
    border-bottom: 1px solid var(--border);
    cursor: pointer;
    user-select: none;
  }
  thead th:hover { color: var(--text-secondary); }
  thead th[data-active="true"] { color: var(--accent-light); }
  thead th .sort-arrow { margin-left: 4px; opacity: 0; font-size: var(--text-xs); }
  thead th[data-active="true"] .sort-arrow { opacity: 1; }
  thead th.right { text-align: right; }
  thead th.center { text-align: center; }
  tbody tr { border-bottom: 1px solid var(--border-subtle); transition: background 0.1s; }
  tbody tr:last-child { border-bottom: none; }
  tbody tr:hover { background: var(--bg-hover); }
  tr.personnel-former td { color: var(--text-muted); }
  tr.personnel-former a { color: var(--text-secondary); }
  tr.personnel-divider td { padding: 0.2rem 1rem; font-size: var(--text-xs); font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-dim); background: var(--bg-page); border-top: 1px solid var(--border-subtle); }
  .cur-role, .cur-since { color: var(--text-primary); }
  td { padding: 0.65rem 1rem; color: var(--text-secondary); }
  #roster-wrap table th:nth-child(2), #roster-wrap table td:nth-child(2),
  #roster-wrap table th:nth-child(3), #roster-wrap table td:nth-child(3),
  #roster-wrap table th:nth-child(4), #roster-wrap table td:nth-child(4) {
    padding-left: 0.5rem;
    padding-right: 0.5rem;
  }
  @media (min-width: 641px) {
    #roster-wrap table th:first-child,
    #roster-wrap table td:first-child {
      position: sticky;
      left: 0;
      z-index: 1;
      background: var(--bg-card);
      border-right: 1px solid var(--border);
    }
    #roster-wrap table thead th:first-child { z-index: 2; }
    #roster-wrap table tbody tr:hover td:first-child { background: var(--bg-hover); }
  }
  td.right { text-align: right; font-variant-numeric: tabular-nums; }
  td.muted { color: var(--text-muted); }
  .stat-line { display: inline-flex; align-items: baseline; gap: var(--space-2); white-space: nowrap; }
  .stat-line-item { display: inline-flex; align-items: baseline; gap: var(--space-1); }
  .stat-line-val { font-variant-numeric: tabular-nums; }
  .stat-line-lbl, .stat-line-season { color: var(--text-muted); font-size: var(--text-xs); }
  .stat-line-gmsc { padding-left: var(--space-2); border-left: 1px solid var(--border); }
  td.bold { font-weight: 600; color: var(--text-primary); }
  td a { color: var(--link); text-decoration: none; }
  td a:hover { text-decoration: underline; }
  .badge {
    display: inline-block;
    margin-left: 0.35rem;
    font-size: var(--text-sm);
    cursor: pointer;
    vertical-align: middle;
    color: var(--gold);
  }
  .rec-badge { color: var(--gold); }
  .on-roster-dot {
    display: inline-block;
    width: 0.4rem;
    height: 0.4rem;
    border-radius: 50%;
    background: var(--success);
    margin-left: 0.4rem;
    vertical-align: middle;
    cursor: default;
  }
  .po-champion   { color: var(--gold); font-weight: 600; }
  .po-runnerup   { color: var(--text-muted); }
  .po-conffinals { color: var(--link); }
  .po-other      { color: var(--text-muted); }
  .po-missed     { color: var(--text-dim); }
  td.center      { text-align: center; }
  .timeline {
    display: flex;
    gap: 0.4rem;
    overflow-x: auto;
    padding: 0.5rem 0 0.75rem;
    margin-bottom: 0.75rem;
    scrollbar-width: thin;
    scrollbar-color: var(--border) transparent;
  }
  .tl-card {
    flex-shrink: 0;
    width: 58px;
    background: var(--bg-card);
    border: 2px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    padding: 0.45rem 0.25rem;
    text-align: center;
    cursor: default;
    transition: filter 0.1s;
  }
  .tl-card:hover { filter: brightness(1.15); }
  .tl-season { display: block; font-size: var(--text-xs); color: var(--text-muted); letter-spacing: 0.03em; }
  .tl-wins   { display: block; font-size: var(--text-lg); font-weight: 700; color: var(--text-primary); line-height: 1; margin: 0.2rem 0 0.15rem; }
  .tl-seed   { display: block; font-size: var(--text-xs); color: var(--text-muted); }
  .tl-champion   { border-color: var(--champion-border); background: var(--champion-bg); }
  .tl-champion .tl-wins { color: var(--gold); }
  .tl-runnerup   { border-color: var(--runnerup-border); background: var(--runnerup-bg); }
  .tl-runnerup .tl-wins { color: var(--runnerup-text); }
  .tl-conffinals { border-color: var(--accent-dark); }
  .tl-second     { border-color: var(--border); }
  .tl-missed     { opacity: 0.55; }
  td.div-left    { border-left: 1px solid var(--border); }
  .subheader td  {
    background: var(--bg-subtle);
    color: var(--text-muted);
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    padding: 0.35rem 1rem;
    border-top: 1px solid var(--border);
  }
  .row-twoway td { opacity: 0.6; }
  .row-draft-rights td { opacity: 0.7; font-style: italic; }
  .row-dead td   { opacity: 0.45; font-style: italic; text-decoration: line-through; }
  .row-erc td    { opacity: 0.7; font-style: italic; color: var(--warning); }
  .row-empty-slot td { opacity: 0.5; font-style: italic; }
  td.depth-slot, th.depth-slot {
    font-size: var(--text-xs); font-weight: 700; letter-spacing: 0.06em;
    color: var(--text-muted); width: 2.5rem;
  }
  /* Draft Picks, set like the roster: left-aligned, a logo with every team,
     the year once per group, restrictions as badges, no italics. Colour
     still says what kind of pick a row is (the legend under the table). */
  .picks-table thead th { cursor: default; }
  .picks-table td { padding: 0.6rem 1rem; vertical-align: middle; color: var(--text-secondary); }
  .picks-table td.pick-year { width: 5rem; font-family: var(--font-display); font-weight: 700; font-size: var(--text-md); color: var(--text-primary); }
  .picks-table td.pick-rnd { width: 5rem; }
  .picks-table tr.pick-year-start td { border-top: 1px solid var(--border); }
  .pick-tm { display: inline-flex; align-items: center; gap: 0.45rem; font-weight: 600; color: var(--text-primary); }
  .pick-tm img { width: 20px; height: 20px; object-fit: contain; }
  .pick-or { margin-right: 0.1rem; font-size: var(--text-xs); font-weight: 400; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.06em; }
  .pick-tm { vertical-align: middle; white-space: nowrap; }
  .pick-tm + .pick-tm { margin-left: 0.75rem; }
  .picks-acquired .pick-tm { color: var(--link); }
  .picks-traded td, .picks-traded .pick-tm { color: var(--text-muted); }
  .picks-traded .pick-tm img { opacity: 0.6; }
  .picks-uncertain .pick-tm, .picks-uncertain td { color: var(--warning); }
  .picks-legacy .pick-tm, .picks-legacy td { color: var(--danger); }
  .picks-legacy td.pick-frozen { color: var(--text-secondary); }
  .pick-flag { font-weight: 600; cursor: help; }
  /* Notes is prose: it wraps, so it can't push the team chains into each
     other's room. A chain stays on one line where there's space. */
  .picks-table td.pick-c-notes { white-space: normal; min-width: 12rem; max-width: 20rem; }
  .picks-table td.pick-team { white-space: normal; min-width: 15rem; line-height: 1.9; }
  .picks-table td.pick-c-swap { white-space: normal; min-width: 9rem; }
  /* Phone: each pick is a block. The year, the round and any restriction on
     one line; then Pick and Held by side by side, each labelled, their
     chains wrapping; then Protection, Swap and Notes when a pick has them. */
  @media (max-width: 640px) {
    .picks-table thead { display: none; }
    .picks-table, .picks-table tbody { display: block; }
    .picks-table tr { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); column-gap: 1rem;
      grid-template-areas: "head head" "pick owner" "prot prot" "swap swap" "notes notes"; padding: 0.8rem 0.25rem; }
    .picks-table tr.subheader { display: block; padding: 0; }
    .picks-table tr.pick-year-start td { border-top: 0; }
    .picks-table tr.pick-year-start { border-top: 1px solid var(--border); }
    .picks-table td { display: block; padding: 0; border: 0; }
    .picks-table td:empty:not(.pick-year) { display: none; }
    .picks-table td.pick-year { grid-area: head; width: auto; align-self: center; }
    .picks-table td.pick-year:empty::before { content: attr(data-year); }
    .picks-table td.pick-rnd { grid-area: head; width: auto; margin-left: 3.5rem; align-self: center; justify-self: start; }
    .picks-table td.pick-frozen { grid-area: head; justify-self: end; align-self: center; }
    .picks-table td.pick-c-orig { grid-area: pick; margin-top: 0.6rem; }
    .picks-table td.pick-c-owner { grid-area: owner; margin-top: 0.6rem; }
    .picks-table td.pick-c-prot { grid-area: prot; margin-top: 0.5rem; }
    .picks-table td.pick-c-swap { grid-area: swap; margin-top: 0.5rem; }
    .picks-table td.pick-c-notes { grid-area: notes; margin-top: 0.5rem; white-space: normal; }
    .picks-table :is(.pick-c-orig, .pick-c-owner, .pick-c-prot, .pick-c-swap, .pick-c-notes)::before {
      content: attr(data-label); display: block; margin-bottom: 0.1rem;
      font-family: var(--font-display); font-size: var(--text-xs); font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-muted); }
    .picks-table td.pick-team { white-space: normal; line-height: 1.7; }
    .picks-table td.pick-c-notes { min-width: 0; max-width: none; }
    .pick-tm + .pick-tm { margin-left: 0.55rem; }
    /* A traded-away pick is always this team's own, so it is one line:
       the year and round, then who holds it now. */
    .picks-table tr.picks-traded { grid-template-areas: "head owner"; padding: 0.55rem 0.25rem; }
    .picks-table tr.picks-traded td.pick-c-orig { display: none; }
    .picks-table tr.picks-traded td.pick-c-owner { margin-top: 0; align-self: center; }
    .picks-table tr.picks-traded td.pick-c-owner::before { display: inline; margin: 0 0.5rem 0 0; }
    /* Likewise a pick still this team's own outright: the year, the round, "Own". */
    .picks-table tr.picks-own { grid-template-areas: "head pick" "prot prot" "swap swap" "notes notes"; padding: 0.55rem 0.25rem; }
    .picks-table tr.picks-own td.pick-c-owner { display: none; }
    .picks-table tr.picks-own td.pick-c-orig { margin-top: 0; align-self: center; }
    .picks-table tr.picks-own td.pick-c-orig::before { display: none; }
    .picks-table tr.picks-own td.pick-frozen { grid-area: pick; }
  }
  .pick-flag-lock { gap: 0.3rem; color: var(--text-secondary); }
  .pick-flag-lock .ui-icon { font-size: 0.85em; color: var(--text-muted); }
  .pick-flag-bad { color: var(--danger); border-color: color-mix(in srgb, var(--danger) 50%, transparent); }
  .picks-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 1.25rem;
    padding: 0.6rem 1rem 0.75rem;
    font-size: var(--text-xs);
    color: var(--text-muted);
    border-top: 1px solid var(--border-subtle);
  }
  .picks-legend-item { display: flex; align-items: center; gap: 0.35rem; }
  .picks-swatch {
    display: inline-block;
    width: 10px; height: 10px;
    border-radius: var(--radius-sm);
    flex-shrink: 0;
  }
  .fo-strip { display: grid; grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr)); gap: var(--space-3) var(--space-5); align-items: start; }
  .fo-strip .fo-item { display: flex; flex-direction: column; gap: var(--space-1); min-width: 0; }
  .fo-strip .fo-label { font-size: var(--text-xs); color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.04em; }
  .fo-strip .ui-statline b { font-size: var(--text-lg); }
  .fo-strip .fo-sub { font-size: var(--text-xs); color: var(--text-muted); }
  .fo-strip .fo-patch { font-size: var(--text-sm); color: var(--text-secondary); }
  .fo-strip .fo-up { color: var(--success); }
  .fo-strip .fo-down { color: var(--danger); }
  /* Banners in the rafters: team colour, a notched foot, gold trim for a title. */
  .champ-banners { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-bottom: var(--space-4); }
  .champ-banner {
    display: flex; flex-direction: column; align-items: center; gap: 0.35rem;
    width: 104px; padding: 0.8rem 0.5rem 1.6rem;
    background: var(--team-primary, var(--bg-card));
    border-top: 4px solid var(--team-accent, var(--text-muted));
    color: var(--text-on-accent);
    clip-path: polygon(0 0, 100% 0, 100% 100%, 50% calc(100% - 0.9rem), 0 100%);
    text-align: center;
  }
  .champ-banner.is-title { border-top-color: var(--gold); }
  .champ-banner-logo img { width: 34px; height: 34px; object-fit: contain; }
  .champ-banner-what { font-family: var(--font-display); font-size: var(--text-xs); font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; line-height: 1.15; }
  .champ-banner.is-title .champ-banner-what { color: var(--gold); font-size: var(--text-sm); }
  .champ-banner-year { font-family: var(--font-display); font-size: var(--text-md); font-weight: 700; }
  .retired-banners {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
  }
  .retired-banner {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: 90px;
    padding: 0.85rem 0.5rem 0.7rem;
    background: var(--bg-card);
    border: 1px solid var(--border);
    border-top: 3px solid var(--text-muted);
    border-radius: var(--radius-sm);
    gap: 0.2rem;
  }
  .retired-no   { font-size: var(--text-xl); font-weight: 800; color: var(--text-primary); line-height: 1; letter-spacing: -0.03em; }
  .retired-name { font-size: var(--text-xs); color: var(--text-muted); text-align: center; line-height: 1.3; }
  .retired-date { font-size: var(--text-xs); color: var(--text-dim); margin-top: 0.15rem; }
  td.cap-non-gtd    { color: var(--text-dim); }
  td.cell-selected { position: relative; box-shadow: inset 0 0 0 2px var(--accent); }
  td.cell-selected::after {
    content: ''; position: absolute; inset: 0;
    background: color-mix(in srgb, var(--accent) 25%, transparent); pointer-events: none;
  }
  .range-sum-bar {
    display: none; position: fixed; right: 1.25rem; bottom: 1.25rem;
    background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-sm);
    padding: 0.5rem 1rem; font-size: var(--text-sm); color: var(--text-secondary);
    box-shadow: var(--shadow-overlay); z-index: 500;
    pointer-events: none; white-space: nowrap;
  }
  .range-sum-bar b { color: var(--text-primary); }
  .cap-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 1.25rem;
    padding: 0.6rem 1rem 0.75rem;
    font-size: var(--text-xs);
    color: var(--text-muted);
    border-top: 1px solid var(--border-subtle);
  }
  .cap-legend-item { display: flex; align-items: center; gap: 0.35rem; }
  .cap-swatch {
    display: inline-block;
    width: 10px; height: 10px;
    border-radius: var(--radius-sm);
    flex-shrink: 0;
  }
  tfoot tr td { font-size: var(--text-sm); padding: 0.3rem 0.6rem; color: var(--text-muted); border-top: none; }
  tfoot tr.tfoot-divider td { border-top: 1px solid var(--border); padding-top: 0.45rem; }
  tfoot tr.tfoot-total td { font-weight: 700; color: var(--text-secondary); }
  tfoot tr.tfoot-cap td { color: var(--text-muted); }
  tfoot tr.tfoot-cap.over .tfoot-diff { color: var(--danger); }
  tfoot tr.tfoot-cap.under .tfoot-diff { color: var(--success); }
  tfoot td.tfoot-label { color: var(--text-muted); }
  tfoot td.tfoot-count { color: var(--border); font-size: var(--text-xs); text-align: right; }
  tfoot tr.tfoot-hardcap td { padding-top: 0.4rem; }
  .hardcap-chip { display: inline-block; font-size: var(--text-xs); font-weight: 700; letter-spacing: 0.02em;
    padding: 0.05rem 0.35rem; border-radius: var(--radius-sm); background: var(--gold-bg); color: var(--gold); border: 1px solid var(--gold-border); }
  .hardcap-chip.apron2 { background: var(--danger-bg); color: var(--danger-light); border-color: var(--danger-border-strong); }
  .cap-edit-form {
    display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap;
    margin-top: 0.75rem; padding: 0.6rem 0.75rem;
    background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-sm);
    font-size: var(--text-sm);
  }
  .cap-edit-form label { display: flex; flex-direction: column; gap: 0.2rem; color: var(--text-muted); font-size: var(--text-xs); font-weight: 600; text-transform: uppercase; }
  .cap-edit-form input { background: var(--bg-page); border: 1px solid var(--border); border-radius: var(--radius-sm); color: var(--text-primary); font-size: var(--text-sm); font-family: inherit; padding: 0.25rem 0.4rem; width: 8rem; outline: none; }
  .cap-edit-form input:focus { border-color: var(--accent); }
  .cap-edit-form select { background: var(--bg-page); border: 1px solid var(--border); border-radius: var(--radius-sm); color: var(--text-primary); font-size: var(--text-sm); font-family: inherit; padding: 0.25rem 0.4rem; width: 8rem; outline: none; }
  .cap-edit-form select:focus { border-color: var(--accent); }
  .cap-edit-form .form-divider { width: 100%; height: 1px; background: var(--border); margin: 0.25rem 0; }
  .cap-edit-form .form-section-label { width: 100%; font-size: var(--text-xs); font-weight: 700; text-transform: uppercase; color: var(--text-dim); letter-spacing: 0.05em; padding-top: 0.15rem; }
  .sched-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
  .sched-head-actions { display: flex; align-items: center; gap: 0.75rem; }
  .sched-recap { font-size: var(--text-sm); color: var(--link); text-decoration: none; }
  .sched-recap:hover { text-decoration: underline; }
  .sched-season { background: var(--bg-card); color: var(--text-primary); border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 0.25rem 0.5rem; font: inherit; font-size: var(--text-sm); }
  .sched-summary { display: flex; flex-wrap: wrap; gap: 0.5rem 1.75rem; margin: 0.25rem 0 1rem; }
  .sched-summary:empty { display: none; }
  .sched-stat { display: flex; flex-direction: column; gap: 0.1rem; }
  .sched-stat span { font-size: var(--text-xs); text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-muted); }
  .sched-stat b { font-size: var(--text-md); color: var(--text-primary); font-variant-numeric: tabular-nums; }
  .sched-table thead th { cursor: default; }
  .sched-table td { padding: 0.55rem 1rem; vertical-align: middle; }
  .sched-table .sched-date { width: 9rem; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .sched-next-tag { margin-left: 0.5rem; font-size: var(--text-xs); font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--accent-light); }
  .sched-opp-in { display: inline-flex; align-items: center; gap: 0.6rem; }
  .sched-ha { width: 1.25rem; color: var(--text-muted); font-size: var(--text-sm); }
  .sched-team { display: inline-flex; align-items: center; gap: 0.5rem; color: var(--text-primary); text-decoration: none; }
  .sched-team:hover b { color: var(--link); }
  .sched-team img { width: 22px; height: 22px; object-fit: contain; }
  .sched-team b { font-weight: 600; }
  .sched-abbr { display: none; }   /* phones: the abbreviation; wider screens: the nickname */
  .sched-badge { line-height: 1.4; }
  .sched-badge-cup { color: var(--gold); border-color: color-mix(in srgb, var(--gold) 45%, transparent); }
  .sched-badge-po { color: var(--danger); border-color: color-mix(in srgb, var(--danger) 45%, transparent); }
  .sched-stream { display: inline-flex; color: var(--accent-light); }
  .sched-table th.sched-res-h, .sched-table td.sched-result { width: 13rem; }
  .sched-res { display: inline-flex; align-items: center; gap: 0.6rem; color: var(--text-primary); text-decoration: none; font-variant-numeric: tabular-nums; }
  .sched-res:hover .sched-score { color: var(--link); }
  .sched-wl { display: inline-flex; align-items: center; justify-content: center; width: 1.4rem; height: 1.4rem; border-radius: var(--radius-sm);
    font-size: var(--text-xs); font-weight: 700; }
  .sched-wl.w { color: var(--success); background: color-mix(in srgb, var(--success) 14%, transparent); }
  .sched-wl.l { color: var(--danger); background: color-mix(in srgb, var(--danger) 14%, transparent); }
  .sched-preview { font-size: var(--text-sm); color: var(--link); text-decoration: none; }
  .sched-preview:hover { text-decoration: underline; }
  .sched-rec { width: 5rem; color: var(--text-muted); font-variant-numeric: tabular-nums; }
  @media (max-width: 640px) {
    .sched-table td, .sched-table th { padding: 0.5rem 0.45rem; }
    .sched-table .sched-date { width: 3.6rem; white-space: normal; line-height: 1.25; }
    .sched-md { white-space: nowrap; }
    .sched-dow { display: block; font-size: var(--text-xs); color: var(--text-muted); }
    .sched-next-tag { display: block; margin: 0.1rem 0 0; }
    .sched-opp-in { gap: 0.4rem; }
    .sched-team { gap: 0.35rem; }
    .sched-rec, .sched-full { display: none; }
    .sched-abbr { display: inline; }
    .sched-table th.sched-res-h, .sched-table td.sched-result { width: auto; }
    .sched-res { gap: 0.4rem; }
  }
  tr.sched-next { background: color-mix(in srgb, var(--accent) 8%, transparent); }
  .rivals-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 0.75rem; margin-bottom: 1rem; }
  .rival-card {
    display: flex; flex-direction: column; gap: 0.2rem; padding: 0.8rem 1rem;
    background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius);
    border-left: 3px solid var(--team-primary, var(--border));
    color: inherit; text-decoration: none;
  }
  .rival-card:hover { border-color: var(--text-muted); border-left-color: var(--team-primary, var(--text-muted)); text-decoration: none; }
  .rival-label { font-size: var(--text-xs); font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-muted); }
  .rival-team { display: flex; align-items: center; gap: 0.4rem; font-weight: 600; color: var(--text-secondary); font-size: var(--text-sm); }
  .rival-team img, .rival-opp img { width: 20px; height: 20px; object-fit: contain; }
  .rival-main { font-family: var(--font-display); font-size: var(--text-lg); font-weight: 700; line-height: 1.1; color: var(--text-primary); font-variant-numeric: tabular-nums; }
  .rival-sub { font-size: var(--text-xs); color: var(--text-muted); }
  .rival-opp { display: inline-flex; align-items: center; gap: 0.4rem; }
  .hard-cap-banner {
    background: var(--danger-bg); border: 1px solid var(--danger-border); border-radius: var(--radius-sm);
    padding: 0.6rem 1rem; font-size: var(--text-sm); font-weight: 600; color: var(--danger);
    margin-bottom: 1.25rem;
  }
  .hard-cap-banner.apron2 { background: var(--danger-alt-bg); border-color: var(--danger-alt-border); color: var(--danger-alt); }
  .exceptions-card { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius); padding: 0.85rem 1.25rem; font-size: var(--text-sm); }
  .exceptions-row { display: flex; justify-content: space-between; align-items: center; padding: 0.35rem 0; border-bottom: 1px solid var(--border-subtle); gap: 1rem; }
  .exceptions-row:last-child { border-bottom: none; }
  .exc-label { color: var(--text-muted); font-size: var(--text-xs); }
  .exc-mle-type { font-size: var(--text-xs); color: var(--text-muted); margin-left: 0.35rem; }
  .exc-remaining { color: var(--success); }
  .exc-used { color: var(--danger); }
  .ch-card { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius); padding: 0.85rem 1.25rem; font-size: var(--text-sm); }
  .ch-block + .ch-block { margin-top: 1rem; padding-top: 0.85rem; border-top: 1px solid var(--border); }
  .ch-block-title { display: flex; align-items: baseline; gap: 0.6rem; font-size: var(--text-xs); font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-dim); margin-bottom: 0.5rem; }
  .ch-block-count { margin-left: auto; font-weight: 600; letter-spacing: normal; text-transform: none; font-size: var(--text-xs); color: var(--text-muted); }
  .ch-row { display: grid; grid-template-columns: 10rem minmax(6rem, auto) 1fr; align-items: baseline; gap: 0.5rem 1rem; padding: 0.3rem 0; border-bottom: 1px solid var(--border-subtle); }
  .ch-row:last-child { border-bottom: none; }
  .ch-row-label { color: var(--text-muted); font-size: var(--text-xs); }
  .ch-row-amount { font-variant-numeric: tabular-nums; }
  .ch-row-note { font-size: var(--text-xs); color: var(--text-dim); }
  .ch-tone-over .ch-row-note { color: var(--danger); }
  .ch-tone-under .ch-row-note { color: var(--success); }
  .ch-tone-unknown .ch-row-amount, .ch-tone-unknown .ch-row-note { color: var(--text-dim); font-style: italic; }
  .ch-tone-violation .ch-row-note, .ch-tone-violation .ch-row-amount { color: var(--danger); font-weight: 600; }
  .ch-tone-caution .ch-row-note { color: var(--gold-alt); }
  /* Three columns don't fit a phone: label and amount share a line, the note
     goes under them at full width. */
  @media (max-width: 600px) {
    .ch-row { grid-template-columns: minmax(0, 1fr) auto; gap: 0.15rem 1rem; }
    .ch-row-note { grid-column: 1 / -1; }
    .ch-row-note:empty { display: none; }
  }
  .ch-warning { font-size: var(--text-xs); font-weight: 600; padding: 0.2rem 0; color: var(--danger); }
  .ch-warning.caution { color: var(--gold-alt); }
  .ch-foot { font-size: var(--text-xs); color: var(--text-dim); margin-top: 0.6rem; line-height: 1.5; }
  .whatif-enter-btn, .whatif-exit-btn {
    padding: 0.3rem 0.7rem; border: 1px solid var(--danger-border); border-radius: var(--radius-sm);
    font-size: var(--text-xs); font-weight: 600; cursor: pointer; background: transparent;
    color: var(--danger); font-family: inherit; white-space: nowrap;
  }
  .whatif-enter-btn:hover, .whatif-exit-btn:hover { background: var(--danger-bg); }
  .whatif-panel {
    border: 1px dashed var(--danger-border); border-radius: var(--radius);
    padding: 0.85rem 1rem; margin-top: 0.85rem;
    background: repeating-linear-gradient(135deg, transparent, transparent 10px, var(--danger-bg) 10px, var(--danger-bg) 20px);
  }
  .whatif-panel > * + * { margin-top: 0.75rem; }
  .whatif-toolbar { display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap; }
  .whatif-badge {
    display: inline-block; font-size: var(--text-xs); font-weight: 700; letter-spacing: 0.05em;
    text-transform: uppercase; padding: 0.2rem 0.55rem; border-radius: var(--radius-sm);
    background: var(--danger-bg); color: var(--danger-light); border: 1px solid var(--danger-border-strong);
  }
  .whatif-add-input {
    background: var(--bg-page); border: 1px solid var(--border); border-radius: var(--radius-sm);
    color: var(--text-primary); font-size: var(--text-sm); padding: 0.3rem 0.55rem;
    font-family: inherit; min-width: 240px; outline: none;
  }
  .whatif-add-input:focus { border-color: var(--accent); }
  .whatif-row-action {
    font-size: var(--text-xs); padding: 0.12rem 0.4rem; border: 1px solid var(--border); border-radius: var(--radius-sm);
    background: var(--bg-card); color: var(--text-muted); cursor: pointer; font-family: inherit; margin-left: 0.3rem;
    white-space: nowrap;
  }
  .whatif-row-action:hover { color: var(--text-secondary); border-color: var(--text-muted); }
  .whatif-row-action.danger { color: var(--danger); border-color: var(--danger-border); }
  .whatif-row-action.danger:hover { background: var(--danger-bg); }
  .whatif-warning-line { color: var(--danger); font-size: var(--text-xs); font-weight: 600; padding: 0.15rem 0; }
  .whatif-attr-heading { font-size: var(--text-xs); font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted); margin-bottom: 0.4rem; }
  .whatif-attr-heading-note { font-size: var(--text-xs); font-weight: 500; text-transform: none; letter-spacing: normal; color: var(--text-dim); }
  #whatif-attr-impact table td, #whatif-attr-impact table th { padding: 0.35rem 0.75rem; font-size: var(--text-xs); }
  .whatif-attr-delta-line { font-weight: 700; }
  .whatif-attr-ba-line { font-size: var(--text-xs); color: var(--text-dim); font-weight: 400; margin-top: 0.1rem; }
  .whatif-attr-up   .whatif-attr-delta-line { color: var(--success); }
  .whatif-attr-down .whatif-attr-delta-line { color: var(--danger); }
  .whatif-attr-zero .whatif-attr-delta-line { color: var(--text-dim); }
  .whatif-attr-total-row td { font-weight: 700; border-bottom: 1px solid var(--border); }
  .whatif-attr-total-row td:first-child { color: var(--text-primary); }
  .whatif-attr-total-row .whatif-attr-delta-line { font-weight: 800; }
  .whatif-contract-form {
    display: flex; gap: 0.5rem; align-items: flex-end; flex-wrap: wrap;
    padding: 0.6rem 0.75rem; background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-sm);
    font-size: var(--text-sm);
  }
  .whatif-contract-form label { display: flex; flex-direction: column; gap: 0.2rem; color: var(--text-muted); font-size: var(--text-xs); font-weight: 600; text-transform: uppercase; }
  .whatif-contract-form input, .whatif-contract-form select {
    background: var(--bg-page); border: 1px solid var(--border); border-radius: var(--radius-sm); color: var(--text-primary);
    font-size: var(--text-sm); font-family: inherit; padding: 0.25rem 0.4rem; width: 7.5rem; outline: none;
  }
  .whatif-contract-form input:focus, .whatif-contract-form select:focus { border-color: var(--accent); }
  .whatif-contract-year { display: flex; flex-direction: column; gap: 0.3rem; padding: 0.3rem 0.5rem; border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); }
  .whatif-log { display: flex; flex-direction: column; gap: 0.3rem; }
  .whatif-log-entry {
    display: flex; align-items: center; justify-content: space-between; gap: 0.6rem;
    font-size: var(--text-xs); color: var(--text-secondary);
    background: var(--bg-card); border: 1px solid var(--border-subtle); border-radius: var(--radius-sm);
    padding: 0.25rem 0.3rem 0.25rem 0.6rem;
  }
  .whatif-log-entry button {
    background: none; border: none; color: var(--text-dim); cursor: pointer;
    font-size: var(--text-md); line-height: 1; padding: 0 0.3rem; font-family: inherit;
  }
  .whatif-log-entry button:hover { color: var(--danger); }
  .token-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.7);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
  }
  .token-modal {
    background: var(--bg-card);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 1.5rem;
    width: 360px;
    max-width: 90vw;
  }
  .token-modal h3 { font-size: var(--text-base); font-weight: 700; margin-bottom: 0.4rem; }
  .token-modal p  { font-size: var(--text-sm); color: var(--text-muted); margin-bottom: 1rem; }
  .token-modal input {
    width: 100%;
    background: var(--bg-page);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    color: var(--text-primary);
    font-size: var(--text-base);
    font-family: var(--font-mono);
    padding: 0.5rem 0.75rem;
    margin-bottom: 1rem;
    box-sizing: border-box;
  }
  .token-modal input:focus { outline: none; border-color: var(--accent); }
  .token-modal-actions { display: flex; gap: 0.5rem; justify-content: flex-end; }

  /* ── Owner roster moves (per-player action menu) ─────────────────────────── */
  .move-btn {
    display: inline-flex; align-items: center; justify-content: center;
    width: 1.5rem; height: 1.5rem; padding: 0; flex: none;
    background: var(--bg-hover); border: 1px solid var(--border); border-radius: 50%;
    color: var(--text-muted); cursor: pointer;
  }
  .identity-season { display: flex; align-items: center; justify-content: flex-start; gap: 3rem; flex-wrap: wrap; }
  .identity-players-col { min-width: 15rem; }
  .identity-players-title { font-size: var(--text-xs); font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-muted); margin-bottom: 0.4rem; }
  .identity-players { list-style: none; margin: 0; padding: 0; counter-reset: ip; }
  .identity-players li { counter-increment: ip; display: grid; grid-template-columns: 1.2rem 1fr auto; column-gap: 0.4rem; padding: 0.35rem 0; border-bottom: 1px solid var(--border); font-size: var(--text-sm); }
  .identity-players li:last-child { border-bottom: none; }
  .identity-players li::before { content: counter(ip); grid-row: 1 / span 2; color: var(--text-dim); font-variant-numeric: tabular-nums; }
  .identity-players .ip-name { font-weight: 600; }
  .identity-players .ip-name a { color: var(--text-primary); text-decoration: none; }
  .identity-players .ip-name a:hover { color: var(--accent-light); }
  .identity-players .ip-line { grid-column: 2; font-size: var(--text-xs); color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .identity-players .ip-g { grid-column: 3; grid-row: 1; font-size: var(--text-xs); color: var(--text-dim); }
  /* Team Identity starts at the page's left edge like every other section;
     the radar component centres itself elsewhere (components.css). */
  #identity-wrap .ui-radar { align-items: flex-start; }
  #identity-wrap .ui-radar > .ui-segmented { justify-content: flex-start; }
  /* Record figures in the page's text colour, like the roster's numbers. */
  .rec-card .rec-top .val { color: var(--text-primary); }
  .picks-table .trade-btn, .picks-table .pick-history-btn { margin-left: 0.5rem; vertical-align: middle; }
  .move-btn:hover { border-color: var(--text-dim); color: var(--text-primary); }
  .move-menu {
    position: fixed; z-index: 1001; min-width: 220px;
    background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-sm);
    padding: 0.3rem; box-shadow: var(--shadow-overlay);
  }
  .move-menu-head {
    font-size: var(--text-xs); text-transform: uppercase; letter-spacing: 0.04em;
    color: var(--text-dim); padding: 0.3rem 0.5rem 0.35rem;
    border-bottom: 1px solid var(--border); margin-bottom: 0.25rem;
  }
  .move-menu button {
    display: block; width: 100%; text-align: left; background: none; border: none;
    border-radius: var(--radius-sm); color: var(--text-secondary); cursor: pointer;
    font-family: inherit; font-size: var(--text-sm); padding: 0.4rem 0.5rem;
  }
  .move-menu button:hover:not(:disabled) { background: var(--bg-page); color: var(--text-primary); }
  .move-menu button.danger:hover:not(:disabled) { color: var(--danger); }
  .move-menu button:disabled { color: var(--text-dim); cursor: default; opacity: 0.65; }
  /* Ineligible actions stay visible with their reason rather than disappearing —
     "why can't I renounce him?" is a rules question, and the menu is where it
     gets answered. */
  .move-menu-why {
    display: block; font-size: var(--text-xs); color: var(--text-dim);
    padding: 0 0.5rem 0.35rem; margin-top: -0.2rem; white-space: normal;
  }
  .confirm-modal {
    background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius);
    padding: 1.35rem; width: 520px; max-width: 92vw;
    max-height: 86vh; overflow-y: auto;
  }
  .confirm-modal h3 { font-size: var(--text-base); font-weight: 700; margin-bottom: 0.15rem; }
  .confirm-modal .sub { font-size: var(--text-xs); color: var(--text-muted); margin-bottom: 0.9rem; }
  .confirm-facts {
    border: 1px solid var(--border); border-radius: var(--radius-sm);
    padding: 0.5rem 0.7rem; margin-bottom: 0.9rem;
  }
  .confirm-fact {
    display: flex; justify-content: space-between; gap: 1rem;
    font-size: var(--text-xs); padding: 0.2rem 0;
  }
  .confirm-fact span:first-child { color: var(--text-muted); }
  .confirm-fact span:last-child  { font-variant-numeric: tabular-nums; font-weight: 600; }
  .confirm-check {
    font-size: var(--text-xs); line-height: 1.4; padding: 0.4rem 0.55rem;
    border-radius: var(--radius-sm); margin-bottom: 0.4rem; border: 1px solid transparent;
  }
  .confirm-check.ok    { color: var(--text-muted); }
  .confirm-check.warn  { color: var(--gold);         background: color-mix(in srgb, var(--gold) 12%, transparent);   border-color: color-mix(in srgb, var(--gold) 35%, transparent); }
  .confirm-check.error { color: var(--danger-light); background: color-mix(in srgb, var(--danger) 12%, transparent); border-color: color-mix(in srgb, var(--danger) 35%, transparent); }
  .confirm-modal input[type=text] {
    width: 100%; background: var(--bg-page); border: 1px solid var(--border);
    border-radius: var(--radius-sm); color: var(--text-primary); font-family: inherit;
    font-size: var(--text-sm); padding: 0.45rem 0.65rem; margin-bottom: 0.9rem;
    box-sizing: border-box;
  }
  .confirm-modal input[type=text]:focus { outline: none; border-color: var(--accent); }
  .confirm-modal label {
    display: block; font-size: var(--text-xs); color: var(--text-muted); margin-bottom: 0.3rem;
  }
  .confirm-actions { display: flex; gap: 0.5rem; justify-content: flex-end; align-items: center; }
  .confirm-actions .spacer { flex: 1; font-size: var(--text-xs); color: var(--danger); }
  .btn-plain, .btn-danger, .btn-go {
    padding: 0.4rem 0.85rem; border-radius: var(--radius-sm); font-size: var(--text-sm); font-weight: 600;
    cursor: pointer; background: transparent; font-family: inherit;
  }
  .btn-plain  { border: 1px solid var(--border); color: var(--text-secondary); }
  .btn-go     { border: 1px solid var(--accent); color: var(--link); }
  .btn-danger { border: 1px solid var(--danger); color: var(--danger); }
  .btn-danger:disabled, .btn-go:disabled { opacity: 0.4; cursor: not-allowed; }
  .row-draft-rights .stash-tag { font-style: normal; margin-left: 0.4rem; }
  /* Open offer sheet (§ 3.15). Sits above the hard-cap banner because a pending
     offer changes what the team can spend and is waiting on somebody. */
  .offer-banner {
    border: 1px solid color-mix(in srgb, var(--gold) 40%, transparent); background: color-mix(in srgb, var(--gold) 8%, transparent);
    border-radius: var(--radius); padding: 0.7rem 0.9rem; margin-bottom: 0.9rem;
    font-size: var(--text-sm); color: var(--text-secondary);
  }
  .trade-banner {
    border: 1px solid var(--border); background: var(--bg-subtle);
    border-radius: var(--radius); padding: 0.7rem 0.9rem; margin-bottom: 0.9rem;
    font-size: var(--text-sm); color: var(--text-secondary);
  }
  .trade-banner b { color: var(--text-primary); }
  .trade-banner .meta { display: block; margin-top: 0.2rem; font-size: var(--text-xs); color: var(--text-muted); }
  .trade-banner .tag {
    color: var(--danger); font-weight: 700; font-size: var(--text-xs);
    text-transform: uppercase; letter-spacing: 0.04em;
  }
  .offer-banner.overdue { border-color: var(--danger); background: color-mix(in srgb, var(--danger) 8%, transparent); }
  .offer-banner b { color: var(--text-primary); }
  .offer-banner .meta { display: block; margin-top: 0.2rem; font-size: var(--text-xs); color: var(--text-muted); }
  .offer-banner .tag {
    color: var(--danger); font-weight: 700; font-size: var(--text-xs);
    text-transform: uppercase; letter-spacing: 0.04em;
  }
  /* Only rendered when no token is stored. Without it a team owner who isn't on
     the committee has no way into their own tools: every other affordance that
     prompts for a token is itself gated on roles that require a token. */
  .player-note {
    display: inline-flex; align-items: center;
    margin-left: 0.35rem; color: var(--gold-dim);
    vertical-align: middle; transition: color 0.1s;
  }
  .player-note:hover { color: var(--gold); }
  .roster-name-cell { display: inline-flex; flex-direction: column; align-items: flex-start; gap: 0.2rem; }
  .roster-name-top { display: inline-flex; align-items: center; gap: 0.5rem; }
  .roster-avatar {
    flex: none; width: 26px; height: 26px; border-radius: 50%;
    overflow: hidden; background: var(--bg-card); border: 1px solid var(--border);
  }
  .roster-avatar img { width: 100%; height: 100%; object-fit: cover; object-position: top center; display: block; }
  /* No photo: the person icon (css/ui-icons.css), bottom-anchored like a headshot. */
  .roster-avatar-empty::after {
    content: ''; display: block; width: 100%; height: 100%;
    background-color: var(--text-dim);
    -webkit-mask: var(--ui-icon) center 4px / 80% no-repeat; mask: var(--ui-icon) center 4px / 80% no-repeat;
  }
  /* Top-10%-in-category badges, shown inline after the player name (same
     slot the jersey number tag used to occupy). Same muted color at both
     levels -- top-5% (elite) just gets a more visible outline, not a
     brighter fill or different hue, to stay quiet. */
  .attr-badges { display: inline-flex; align-items: center; gap: 0.2rem; flex: none; }
  .attr-badge {
    display: inline-flex; align-items: center; justify-content: center;
    padding: 0 0.3rem; height: 16px; border-radius: var(--radius-sm); flex: none;
    font-family: var(--font-display); font-size: var(--text-xs); font-weight: 600; letter-spacing: 0.04em;
    text-transform: uppercase; font-variant-numeric: tabular-nums; cursor: help;
    color: var(--text-muted); background: var(--bg-subtle);
    border: 1px solid var(--border);
  }
  .attr-badge-elite { color: var(--text-secondary); border-color: var(--text-dim); }
  .attr-legend .cap-legend-item { cursor: default; }
  .attr-legend-note { color: var(--text-dim); font-style: italic; margin-left: auto; }
  .attr-badge-legend { cursor: default; }

  /* NON_GTD salary cell tooltip */
  .sal-tip { cursor: pointer; }
  /* Bird tier under a hold. A pseudo-element so the cell's text stays the
     bare figure that range-sum and Copy read. */
  td[data-bird]::after {
    content: attr(data-bird); display: block;
    font-size: var(--text-xs); color: var(--text-muted); white-space: nowrap;
  }

  /* mobile-friendly tooltip popup (hover on pointer devices, tap-to-toggle on touch) */
  .tt-anchor { cursor: pointer; }
  .tt-popup {
    position: absolute; z-index: 500; max-width: 260px;
    background: var(--bg-card); border: 1px solid var(--border); color: var(--text-secondary);
    padding: 0.35rem 0.6rem; border-radius: var(--radius-sm); font-size: var(--text-xs);
    white-space: pre-line; line-height: 1.5; text-align: left;
    pointer-events: none; box-shadow: var(--shadow-overlay);
  }

  /* Tabs: the shared .ui-tabs (css/components.css). */
  .tab-panel.hidden { display: none; }

  /* Roster table mode switch (Contracts / Stats / Ratings) */
  .roster-header-row {
    display: flex; align-items: center; justify-content: space-between;
    flex-wrap: wrap; gap: 0.5rem;
  }
  .roster-header-row .section-title { margin-bottom: 0; }
  /* The mode switch is the shared .ui-segmented. */
  .mode-tabs { flex: none; }
  .hist-controls { margin-bottom: 1rem; }
  /* Season Stats (buildHistoricalRoster): set like the roster's Stats view. */
  .season-stats-table td { padding: 0.55rem 1rem; vertical-align: middle; }
  .season-stats-table td.right { font-variant-numeric: tabular-nums; }
  .season-stats-table .roster-name-top a { font-weight: 600; }
  .hist-controls select {
    background: var(--bg-card);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    color: var(--text-primary);
    font-size: var(--text-base);
    padding: 0.4rem 0.75rem;
    font-family: inherit;
    cursor: pointer;
    outline: none;
  }
  .hist-controls select:focus { border-color: var(--accent); }
`; document.head.appendChild(_s); }

// Mobile-friendly tooltip: hover-to-show on pointer devices, tap-to-toggle on touch.
let _ttEl = null, _ttAnchor = null;
function _ttHide() { if (_ttEl) { _ttEl.remove(); _ttEl = null; _ttAnchor = null; } }
function _ttShow(anchor, text) {
  _ttHide();
  const tip = document.createElement('div');
  tip.className = 'tt-popup';
  tip.textContent = text;
  document.body.appendChild(tip);
  const r = anchor.getBoundingClientRect();
  let left = r.left + r.width / 2 - tip.offsetWidth / 2;
  left = Math.max(6, Math.min(left, window.innerWidth - tip.offsetWidth - 6));
  let top = r.top - tip.offsetHeight - 8;
  if (top < 4) top = r.bottom + 8;
  tip.style.left = `${left + window.scrollX}px`;
  tip.style.top = `${top + window.scrollY}px`;
  _ttEl = tip;
  _ttAnchor = anchor;
}
const _ttIsTouch = window.matchMedia('(hover: none)').matches;
document.addEventListener('click', e => { if (_ttEl && !e.target.closest('.tt-anchor')) _ttHide(); });
function attachTooltip(el, textOrFn) {
  el.classList.add('tt-anchor');
  const getText = () => (typeof textOrFn === 'function' ? textOrFn() : textOrFn);
  if (_ttIsTouch) {
    el.addEventListener('click', e => {
      e.stopPropagation();
      const text = getText();
      if (!text) return;
      if (_ttAnchor === el) _ttHide(); else _ttShow(el, text);
    });
  } else {
    el.addEventListener('mouseenter', () => { const text = getText(); if (text) _ttShow(el, text); });
    el.addEventListener('mouseleave', _ttHide);
  }
}

document.body.innerHTML = `
  <div class="page ui-page ui-page--wide tn" data-team="${abbr}">
    <nav class="nav"><a href="/teams">← Teams</a></nav>
    <!-- One scrolling page (2026-11 redesign): hero, the season, then every
         section the old tabs held, reached from the sticky bar. Each old tab's
         panel keeps its id (tab-franchise, ...) so its lazy loading and its
         #hash links still work; a panel loads when it nears the screen. -->
    <header class="tn-hero">
      <svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><filter id="tn-wm" color-interpolation-filters="sRGB">
        <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -0.138 -0.465 -0.047 1 0"/></filter></svg>
      <img class="tn-watermark" src="/logos/secondary/logo-${abbr.toLowerCase()}.webp" alt="" onerror="this.remove()">
      <div class="tn-hero-main">
        <div class="tn-name-row">
          ${prevAbbr ? `<a class="tn-arrow" href="/teams/${prevAbbr}/" title="${TEAMS[prevAbbr]}" aria-label="Previous team">‹</a>` : ''}
          <img class="tn-logo" src="/logos/md/logo-${slug}.webp" alt="${name} logo" onerror="this.onerror=null;this.src='/logos/logo-${slug}.png'">
          <div class="tn-name-text">
            <h1 class="tn-name">${name}</h1>
            <div class="tn-facts" id="team-header-facts"></div>
          </div>
          ${nextAbbr ? `<a class="tn-arrow" href="/teams/${nextAbbr}/" title="${TEAMS[nextAbbr]}" aria-label="Next team">›</a>` : ''}
        </div>
        <div class="tn-record" id="hero-record"></div>
      </div>
      <div class="tn-hero-side">
        <div class="tn-hero-btns">
          <a class="tn-share" id="hero-trade" href="/trade/?with=${abbr}" title="Open the trade workbench with your team and this one" hidden>Trade</a>
          <a class="tn-share" href="/teams/compare/?a=${abbr}" title="Compare this team with another">Compare</a>
          <a class="tn-share" id="hero-notify" href="/teams/notifications/?team=${abbr}" title="What the bot posts in this front office's Discord thread" hidden>Notifications</a>
          <button type="button" class="tn-share" id="team-share-btn" title="Share this team">Share</button>
        </div>
        <div id="hero-next"></div>
        <a class="tn-coach" id="hero-coach" href="#coaching" hidden>
          <span class="ui-icon ui-icon--gear" aria-hidden="true"></span>
          <b>Coaching</b>
        </a>
      </div>
    </header>
    <nav class="tn-nav" id="tn-nav" aria-label="Sections">
      <a href="#season" class="on">Season</a><a href="#roster">Roster</a><a href="#cap">Cap &amp; Picks</a>
      <a href="#schedule">Schedule</a><a href="#history">History</a><a href="#office">Front Office</a>
    </nav>
    <details class="tn-card tn-owner" id="owner-panel" hidden></details>

    <section class="tn-section" id="season">
      <h2 class="tn-h2" id="season-title">Season</h2>
      <div class="tn-grid" id="season-grid"><div class="status">Loading…</div></div>
    </section>

    <section class="tn-section" id="roster" hidden>
      <h2 class="tn-h2" id="roster-head">Roster</h2>
      <div class="tn-starters" id="starter-cards"></div>
      <div class="tab-panel" id="tab-overview">
      <div id="offer-sheet-banner" style="display:none"></div>
      <div id="trade-request-banner" style="display:none"></div>
      <section>
        <div class="roster-header-row">
          <h2 class="section-title" id="roster-title">Full roster</h2>
          <div class="mode-tabs ui-segmented" role="group" id="roster-mode-tabs">
            <button class="mode-tab active" data-mode="depth" type="button">Overview</button>
            <button class="mode-tab" data-mode="contracts" type="button">Contracts</button>
            <button class="mode-tab" data-mode="stats" type="button">Stats</button>
            <button class="mode-tab" data-mode="ratings" type="button">Ratings</button>
          </div>
          <button id="whatif-enter-btn" class="whatif-enter-btn" type="button">What If Mode</button>
        </div>
        <div class="ui-table-wrap table-wrap" id="roster-wrap"><div class="status">Loading…</div></div>
        <div id="cap-edit-wrap"></div>
        <div id="dead-cap-edit-wrap"></div>
        <div id="whatif-panel" class="whatif-panel" style="display:none">
          <div class="whatif-toolbar">
            <span class="whatif-badge">What If Mode — nothing here is saved</span>
            <span id="whatif-add-wrap"></span>
            <button id="whatif-exit-btn" class="whatif-exit-btn" type="button">Exit What If Mode</button>
          </div>
          <div id="whatif-log" class="whatif-log"></div>
          <div id="whatif-contract-form-slot"></div>
          <div class="ui-table-wrap table-wrap" id="whatif-roster-wrap"></div>
          <div id="whatif-warnings"></div>
          <div id="whatif-attr-impact-wrap" style="display:none">
            <div class="whatif-attr-heading">Attribute Impact <span class="whatif-attr-heading-note">— vs. your real roster, cap holds excluded</span></div>
            <div id="whatif-attr-impact" class="ui-table-wrap table-wrap"></div>
          </div>
          <div id="whatif-hard-cap-banner" style="display:none"></div>
          <div id="whatif-exceptions-section" style="display:none">
            <div id="whatif-exceptions-wrap" class="exceptions-card"></div>
          </div>
        </div>
      </section>
      </div>
    </section>

    <section class="tn-section" id="cap" hidden>
      <h2 class="tn-h2">Cap &amp; Picks</h2>
      <div class="tn-card" id="cap-card" hidden></div>
      <section id="cap-health-section" style="display:none">
        <h2 class="section-title">Cap Health</h2>
        <div id="cap-health-wrap" class="ch-card"></div>
      </section>
      <section id="exceptions-section" style="display:none">
        <h2 class="section-title">Cap Exceptions</h2>
        <div id="exceptions-wrap" class="exceptions-card"></div>
      </section>
      <section id="trade-exceptions-section" style="display:none">
        <h2 class="section-title">Trade Exceptions</h2>
        <div id="trade-exceptions-wrap" class="exceptions-card"></div>
      </section>
      <section>
        <h2 class="section-title" id="picks-title">Draft Picks</h2>
        <div class="ui-table-wrap table-wrap" id="picks-wrap"><div class="status">Loading…</div></div>
      </section>
    </section>

    <section class="tn-section" id="schedule" hidden>
      <div class="tab-panel" id="tab-schedule">
      <section>
        <div class="sched-head">
          <h2 class="section-title">Schedule</h2>
          <span class="sched-head-actions">
            <a id="sched-recap" class="sched-recap" href="/recap/?team=${abbr}">Season recap</a>
            <select id="sched-season" class="sched-season" aria-label="Season" hidden></select>
          </span>
        </div>
        <div class="sched-summary" id="sched-summary"></div>
        <div id="sched-wrap"><div class="status">Loading…</div></div>
      </section>
      </div>
    </section>

    <section class="tn-section" id="history" hidden>
      <h2 class="tn-h2">History</h2>
      <div class="ui-segmented tn-subnav" id="history-subnav" role="group" aria-label="History">
        <button type="button" data-sub="franchise">Franchise</button><button type="button" data-sub="season-stats">Season Stats</button><button type="button" data-sub="alltime">All-Time</button><button type="button" data-sub="records">Records</button><button type="button" data-sub="draft">Draft</button><button type="button" data-sub="rivalries">Rivalries</button><button type="button" data-sub="staff">Staff</button>
      </div>
      <div class="tab-panel" id="tab-franchise">
      <section id="identity-section" data-sub="franchise" style="display:none">
        <h2 class="section-title">Team Identity</h2>
        <div id="identity-wrap"></div>
      </section>
      <section data-sub="franchise">
        <h2 class="section-title">Season History</h2>
        <div class="timeline" id="timeline-wrap"></div>
        <div class="ui-table-wrap table-wrap" id="seasons-wrap"><div class="status">Loading…</div></div>
      </section>
      <section id="rivals-section" data-sub="rivalries" style="display:none">
        <h2 class="section-title">Rivalries</h2>
        <p class="section-sub">Every opponent, all-time · regular season and playoffs</p>
        <div class="rivals-cards" id="rivals-cards"></div>
        <div class="ui-table-wrap table-wrap" id="rivals-wrap"></div>
      </section>
      <section id="personnel-section" data-sub="staff" style="display:none">
        <h2 class="section-title">Franchise Personnel</h2>
        <div class="ui-table-wrap table-wrap" id="personnel-wrap"></div>
      </section>
      <section id="frontoffice-section" data-sub="staff" style="display:none">
        <h2 class="section-title"><a class="ui-title-link" href="/finances/?team=${abbr}">Front Office</a></h2>
        <div class="fo-strip" id="frontoffice-wrap"></div>
      </section>
      <section id="retired-section" data-sub="franchise" style="display:none">
        <h2 class="section-title">Banners</h2>
        <div class="champ-banners" id="champ-banners"></div>
        <div class="retired-banners" id="retired-banners"></div>
      </section>
      </div>
      <div class="tab-panel" id="tab-alltime">
      <section data-sub="alltime">
        <h2 class="section-title">All-Time Top Players</h2>
        <p class="section-sub">Regular season · per game or franchise totals</p>
        <div class="ui-table-wrap table-wrap" id="players-wrap"><div class="status">Loading…</div></div>
      </section>
      <section data-sub="records">
        <h2 class="section-title"><a class="ui-title-link" href="/stats/highs/?team=${abbr}">Franchise Records</a></h2>
        <p class="section-sub">Best single games, best seasons, in franchise history · regular season and playoffs</p>
        <div id="records-wrap"><div class="status">Loading…</div></div>
        <div id="season-records-wrap" style="margin-top:1.5rem"><div class="status">Loading…</div></div>
      </section>
      </div>
      <div class="tab-panel" id="tab-draft">
      <section data-sub="draft">
        <h2 class="section-title">Draft History</h2>
        <div class="ui-table-wrap table-wrap" id="drafted-wrap"><div class="status">Loading…</div></div>
      </section>
      </div>
      <div class="tab-panel" id="tab-history">
      <section data-sub="season-stats">
        <h2 class="section-title">Season Stats</h2>
        <div class="hist-controls" id="hist-controls"></div>
        <div id="hist-roster-wrap"><div class="status">Select a season to view stats</div></div>
      </section>
      </div>
    </section>

    <section class="tn-section" id="office" hidden>
      <h2 class="tn-h2">Front Office</h2>
      <div class="ui-segmented tn-subnav" id="office-subnav" role="group" aria-label="Front Office">
        <button type="button" data-osub="coaching" hidden>Coaching</button><button type="button" data-osub="tradeblock">Trade Block</button><button type="button" data-osub="staffing" hidden>Staffing</button><button type="button" data-osub="irl">IRL</button>
      </div>
      <div class="tab-panel" id="tab-coaching" data-osub="coaching" hidden>
      <section>
        <div class="ui-segmented tn-subnav coaching-subnav" id="coaching-subnav" role="group" aria-label="Coaching">
          <button type="button" data-csub="settings" aria-pressed="true">Settings</button><button type="button" data-csub="history" aria-pressed="false">History</button>
        </div>
        <div data-csub="settings">
        <p class="section-sub">Your depth chart, jersey numbers and 2K coach profile. Whoever streams your games enters them into 2K.</p>
        <div class="settings-card note-card">
          <div class="settings-head">
            <h3 class="settings-subtitle">Note to the streamer</h3>
            <div class="settings-actions" id="streamer-note-actions"></div>
          </div>
          <div id="streamer-note-wrap"><div class="status">Loading…</div></div>
        </div>
        <div class="settings-card">
          <div class="settings-subsection">
            <div class="settings-head">
              <h3 class="settings-subtitle" id="team-settings-title">Rotation</h3>
              <div class="settings-actions" id="team-settings-actions"></div>
            </div>
            <div class="settings-by" id="rotation-by"></div>
            <div id="team-settings-wrap"><div class="status">Loading…</div></div>
          </div>
          <div class="settings-subsection">
            <div class="settings-head">
              <h3 class="settings-subtitle" id="coaching-settings-title">Coaching Profile</h3>
              <div class="settings-actions" id="coaching-settings-actions"></div>
            </div>
            <div class="settings-by" id="profile-by"></div>
            <div id="coaching-settings-wrap"><div class="status">Loading…</div></div>
          </div>
        </div>
        </div>
        <div data-csub="history" id="coaching-history-card" class="sub-off">
          <p class="section-sub">Every version of your rotation, coach profile and note, and the games played on each. Only your team and the streamers can see it.</p>
          <div id="coaching-history-wrap"><div class="status">Loading…</div></div>
        </div>
      </section>
      </div>
      <section data-osub="tradeblock" id="tab-tradeblock">
        <div class="tb-head">
          <h2 class="section-title">Trade Block</h2>
          <a class="ui-btn ui-btn--sm" id="tb-full" href="/trade/#teams">Open in the trade hub</a>
        </div>
        <div id="tb-wrap"><div class="status">Loading…</div></div>
      </section>
      <section data-osub="staffing" id="tab-staffing">
        <h2 class="section-title">Staffing</h2>
        <div id="staffing-wrap"><div class="status">Loading…</div></div>
      </section>
      <section data-osub="irl">
        <h2 class="section-title">IRL</h2>
        <p class="section-sub">This roster's real NBA games and injury news, kept apart from NBN's own stats.</p>
        <div class="tab-panel" id="tab-irl"></div>
      </section>
    </section>
  </div>
`;

const _navScript = document.createElement('script');
_navScript.src = '/nav.js';
document.head.appendChild(_navScript);

const _badgeScript = document.createElement('script');
_badgeScript.src = '/token-badge.js';
_badgeScript.onload = function () { window.__nbnBadge && window.__nbnBadge(); };
document.head.appendChild(_badgeScript);

// nav.js is injected above and may not have loaded yet, so look it up on click.
document.getElementById('team-share-btn').onclick = e =>
  window.nbnShare && nbnShare({ title: document.title, url: `${location.origin}/teams/${abbr}/` }, e.currentTarget);

// Work for a section runs the first time its section opens, so a visit that
// never opens History doesn't fetch its data or build its tables. The panels
// keep the old tab names (tab-franchise -> 'franchise'), and so does this.
const _tabFirstShow = {};
const _revealed = new Set(['overview']);
function whenTabShown(tab, fn) {
  if (_revealed.has(tab)) { fn(); return; }
  (_tabFirstShow[tab] ||= []).push(fn);
}
function revealPanel(tab) {
  if (_revealed.has(tab)) return;
  _revealed.add(tab);
  const queued = _tabFirstShow[tab];
  if (queued) { delete _tabFirstShow[tab]; queued.forEach(fn => fn()); }
  if (tab === 'irl') mountIrlFeed();
  if (tab === 'schedule') mountSchedule();
}
// A panel shown after the page loads (Coaching, once the viewer turns out to
// be on this team's staff) loads at once if its section is open; otherwise
// it loads with the section (showSection).
function watchPanel(el) {
  const sec = el.closest('.tn-section');
  if (sec && !sec.hidden && !el.hidden) revealPanel(el.id.slice(4));
}
// A fetch's text in Promise.allSettled's result shape, for the deferred loads.
const settledText = url => fetch(url).then(r => { if (!r.ok) throw r; return r.text(); })
  .then(value => ({ status: 'fulfilled', value }), reason => ({ status: 'rejected', reason }));

// The bar under the header switches sections, one at a time, like tabs:
// Season, Roster, Cap & Picks, Schedule, History, Front Office. A section's
// panels load the first time it opens. Old tab links (#franchise, #coaching,
// #draft, ...) open the section that holds them and scroll to the panel; a
// coaching save reloads to #coaching, so it comes back where it was made.
function showSection(sec) {
  document.querySelectorAll('.tn-section').forEach(s => { s.hidden = s !== sec; });
  document.querySelectorAll('#tn-nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + sec.id));
  // The owner's front-office panel belongs with the season overview.
  document.getElementById('owner-panel')?.classList.toggle('tn-off', sec.id !== 'season');
  sec.querySelectorAll('.tab-panel').forEach(p => { if (!p.hidden) revealPanel(p.id.slice(4)); });
}
// History's sub-tabs (Franchise, Season Stats, All-Time, Records, Draft,
// Rivalries, Staff): each shows the History sections tagged with its name.
// All of History's data still loads when the History tab first opens.
function showSub(name) {
  const subnav = document.getElementById('history-subnav');
  if (!subnav.querySelector(`[data-sub="${name}"]`)) name = 'franchise';
  subnav.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sub === name)));
  document.querySelectorAll('#history section[data-sub]').forEach(sec => sec.classList.toggle('sub-off', sec.dataset.sub !== name));
}
// Front Office's sub-tabs: Coaching, Trade Block, Staffing and IRL. Coaching
// is the team's own staff only and Staffing its front office only (its button
// is unhidden by renderStaffingTab); everyone else opens on the Trade Block.
const OFFICE_SUBS = ['coaching', 'tradeblock', 'staffing', 'irl'];
function showOfficeSub(name) {
  const coaching = !document.getElementById('tab-coaching').hidden;
  document.querySelector('#office-subnav [data-osub="coaching"]').hidden = !coaching;
  if (!document.querySelector(`#office-subnav button[data-osub="${name}"]:not([hidden])`)) name = 'tradeblock';
  document.querySelectorAll('#office-subnav button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.osub === name)));
  document.querySelectorAll('#office [data-osub]:not(button)').forEach(el => el.classList.toggle('sub-off', el.dataset.osub !== name));
}
// Coaching's sub-tabs: Settings (the note, rotation and coach profile) and
// History. Linked as #coaching and #coaching-history.
function showCoachingSub(name) {
  if (name !== 'history') name = 'settings';
  document.querySelectorAll('#coaching-subnav button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.csub === name)));
  document.querySelectorAll('#tab-coaching [data-csub]:not(button)').forEach(el => el.classList.toggle('sub-off', el.dataset.csub !== name));
}
function goToSection(name, smooth) {
  if (name === 'coaching-history') {
    if (!goToSection('coaching', smooth)) return false;
    showCoachingSub('history');
    return true;
  }
  // A sub-tab name (#draft, #alltime, #franchise, #rivalries, ...) opens
  // History on that sub-tab.
  if (document.querySelector(`#history-subnav [data-sub="${name}"]`)) {
    showSection(document.getElementById('history'));
    showSub(name);
    const nav = document.getElementById('tn-nav');
    if (scrollY > nav.offsetTop) scrollTo({ top: nav.offsetTop, behavior: 'auto' });
    return true;
  }
  // A tab name names its section; checked first, because #history is also
  // the old Season Stats panel's name (tab-history).
  const own = document.getElementById(name);
  const el = own && own.classList.contains('tn-section') ? own : (document.getElementById('tab-' + name) || own);
  const sec = el && el.closest('.tn-section');
  if (!sec || (el !== sec && el.hidden)) return false;
  showSection(sec);
  if (OFFICE_SUBS.includes(name)) showOfficeSub(name);
  const nav = document.getElementById('tn-nav');
  // A section's first panel (#schedule, #franchise) opens the tab from its
  // top; only a panel further in (#draft, #coaching) scrolls to itself.
  if (el !== sec && sec.querySelector('.tab-panel:not([hidden])') !== el) {
    el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
    holdSection(el);
  } else if (nav.getBoundingClientRect().top < 0 || scrollY > nav.offsetTop) {
    // Switching sections from further down: start the new one at its top.
    scrollTo({ top: nav.offsetTop, behavior: 'auto' });
  }
  return true;
}
// A panel further down its section can be pushed down as the rows above it
// fill in after the jump. Keep it pinned while it settles, until the reader
// scrolls on their own or 8 seconds pass.
let _holdStop = null;
function holdSection(el) {
  if (_holdStop) _holdStop();
  const ro = new ResizeObserver(() => { if (Math.abs(el.getBoundingClientRect().top - _holdTop) > 4) el.scrollIntoView({ block: 'start' }); });
  const _holdTop = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
  const stop = () => { ro.disconnect(); clearTimeout(t); ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(e => removeEventListener(e, stop)); _holdStop = null; };
  const t = setTimeout(stop, 8000);
  ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(e => addEventListener(e, stop, { passive: true }));
  ro.observe(document.body);
  _holdStop = stop;
}
document.querySelectorAll('#tn-nav a').forEach(a => a.addEventListener('click', e => {
  e.preventDefault();
  const name = a.getAttribute('href').slice(1);
  goToSection(name);
  history.replaceState(null, '', name === 'season' ? location.pathname + location.search : '#' + name);
}));
document.querySelector('#tn-nav a[href="#season"]')?.classList.add('on');
showSub('franchise');
showOfficeSub('tradeblock');
document.querySelectorAll('#office-subnav button').forEach(b => b.addEventListener('click', () => {
  showOfficeSub(b.dataset.osub);
  history.replaceState(null, '', '#' + b.dataset.osub);
}));
document.querySelectorAll('#coaching-subnav button').forEach(b => b.addEventListener('click', () => {
  showCoachingSub(b.dataset.csub);
  history.replaceState(null, '', b.dataset.csub === 'history' ? '#coaching-history' : '#coaching');
}));
document.querySelectorAll('#history-subnav button').forEach(b => b.addEventListener('click', () => {
  showSub(b.dataset.sub);
  history.replaceState(null, '', '#' + b.dataset.sub);
}));
// A hash link decides where the page sits, not the browser's memory of the last visit.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

// IRL tab — this roster's real-world NBA game logs and injury news, from ESPN
// via /api/irl (/irl-feed.js). Kept apart from every NBN
// stat on purpose. Loaded the first time the tab opens, so a team page that
// never opens it never fetches it.
let _irlMounted = false;
function mountIrlFeed() {
  if (_irlMounted) return;
  _irlMounted = true;
  const panel = document.getElementById('tab-irl');
  const go = () => window.IrlFeed
    ? IrlFeed.mount(panel, { sport: 'nba', roster: abbr })
    : (panel.innerHTML = '<div class="status">Couldn’t load the IRL stats.</div>');
  if (window.IrlFeed) return go();
  const s = document.createElement('script');
  s.src = '/irl-feed.js';
  s.onload = go;
  s.onerror = go;
  document.head.appendChild(s);
}

// Schedule tab — this team's games for a season: results from the box score
// index the page already loads (/api/boxscores/games), the rest from the
// league schedule (/api/schedule). A past season has no schedule file, so it
// shows results only. Built the first time the tab opens.
// The schedule's games, started as the page loads and shared with the main
// fetch below, so the schedule waits on this one request, not on all ~24.
const teamGamesReady = fetch(`/api/boxscores/games?team=${abbr}`).then(r => (r.ok ? r.json() : [])).catch(() => []);
let _schedMounted = false;
let _schedSeasonGames = {};   // season -> schedule rows (fetched on demand)

// July 1 rollover, the same rule as /league-time.js (not loaded on this page).
function seasonOfDate(date) {
  const [y, m] = date.split('-').map(Number);
  const start = m >= 7 ? y : y - 1;
  return `${String(start % 100).padStart(2, '0')}-${String((start + 1) % 100).padStart(2, '0')}`;
}

async function mountSchedule() {
  if (_schedMounted) return;
  _schedMounted = true;
  const games = await teamGamesReady;
  const seasons = [...new Set([currentSeasonYr(), ...games.map(g => seasonOfDate(g.date))])].sort().reverse();
  const sel = document.getElementById('sched-season');
  sel.innerHTML = seasons.map(s => `<option value="${s}">${s}</option>`).join('');
  sel.hidden = seasons.length < 2;
  sel.onchange = () => renderSchedule(games, sel.value);
  renderSchedule(games, seasons[0]);
}

async function renderSchedule(allGames, season) {
  document.getElementById('sched-recap').href = `/recap/?team=${abbr}&season=${season}`;
  const wrap = document.getElementById('sched-wrap');
  const summary = document.getElementById('sched-summary');
  wrap.innerHTML = '<div class="status">Loading…</div>';
  if (!(season in _schedSeasonGames)) {
    _schedSeasonGames[season] = await fetch(`/api/schedule?season=${season}&team=${abbr}`)
      .then(r => (r.ok ? r.json() : null)).then(d => d?.games || []).catch(() => []);
  }
  const key = (date, a, b) => `${date}|${[a, b].sort().join('~')}`;
  const results = new Map(allGames.filter(g => seasonOfDate(g.date) === season)
    .map(g => [key(g.date, g.home_team, g.away_team), g]));

  // One row per game: every scheduled game, plus any result the schedule
  // doesn't list (the playoffs, and every game of a season with no schedule).
  const rows = _schedSeasonGames[season].map(g => ({ ...g, result: results.get(key(g.date, g.home_team, g.away_team)) }));
  const listed = new Set(rows.map(r => key(r.date, r.home_team, r.away_team)));
  results.forEach((g, k) => { if (!listed.has(k)) rows.push({ date: g.date, home_team: g.home_team, away_team: g.away_team, result: g }); });
  rows.sort((a, b) => a.date.localeCompare(b.date));
  if (!rows.length) {
    summary.innerHTML = '';
    wrap.innerHTML = '<div class="status">No games this season yet.</div>';
    return;
  }

  // Box score sides come from the raw rows, so read home/away off the result
  // when there is one rather than off the schedule.
  const side = g => {
    const home = (g.result || g).home_team === abbr;
    const opp = home ? (g.result || g).away_team : (g.result || g).home_team;
    return { home, opp };
  };
  const won = r => (r.home_team === abbr ? r.home_score > r.away_score : r.away_score > r.home_score);
  const ours = r => (r.home_team === abbr ? [r.home_score, r.away_score] : [r.away_score, r.home_score]);

  // Running regular-season record, and the splits for the summary line.
  const rec = { w: 0, l: 0, hw: 0, hl: 0, aw: 0, al: 0 };
  const form = [];
  rows.forEach(g => {
    // The Cup final (gametype CUP) is left out of the record, as in the NBA.
    if (!g.result || g.result.gametype === 'PLAYOFF' || g.result.gametype === 'CUP') return;
    const w = won(g.result), { home } = side(g);
    rec[w ? 'w' : 'l']++;
    rec[(home ? 'h' : 'a') + (w ? 'w' : 'l')]++;
    form.push(w);
    g.recAfter = `${rec.w}–${rec.l}`;
  });
  const last10 = form.slice(-10);
  let streak = 0;
  for (let i = form.length - 1; i >= 0 && form[i] === form[form.length - 1]; i--) streak++;
  const stat = (label, val) => `<div class="sched-stat"><span>${label}</span><b>${val}</b></div>`;
  summary.innerHTML = form.length ? [
    stat('Record', `${rec.w}–${rec.l}`),
    stat('Home', `${rec.hw}–${rec.hl}`),
    stat('Away', `${rec.aw}–${rec.al}`),
    stat('Last 10', `${last10.filter(Boolean).length}–${last10.filter(w => !w).length}`),
    stat('Streak', `${form[form.length - 1] ? 'W' : 'L'}${streak}`),
  ].join('') : '';

  const fmtDay = d => { const t = new Date(d + 'T12:00:00Z'); const o = { timeZone: 'UTC' };
    return `<span class="sched-dow">${t.toLocaleDateString('en-US', { ...o, weekday: 'short' })}</span> <span class="sched-md">${t.toLocaleDateString('en-US', { ...o, month: 'short', day: 'numeric' })}</span>`; };
  const fmtMonth = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const boxHref = r => `/boxscores/?date=${r.date}&game=${r.away_team}-${r.home_team}`;
  const previewHref = g => `/preview/?away=${g.away_team}&home=${g.home_team}&date=${g.date}`;

  // One table, like the roster: a header row, then each month as a band
  // (the roster's Bench / Two-way rows), then a row per game.
  const nextIdx = rows.findIndex(g => !g.result);
  let html = `<div class="ui-table-wrap table-wrap"><table class="sched-table"><thead><tr>
    <th class="sched-date">Date</th><th>Opponent</th><th class="sched-res-h">Result</th><th class="right sched-rec">Record</th>
    </tr></thead><tbody>`;
  let month = '';
  rows.forEach((g, i) => {
    const m = fmtMonth(g.date);
    if (m !== month) { month = m; html += `<tr class="subheader"><td colspan="4">${m}</td></tr>`; }
    const { home, opp } = side(g);
    const po = g.result?.gametype === 'PLAYOFF' ? '<span class="ui-badge sched-badge sched-badge-po">Playoffs</span>' : '';
    const cup = g.note === 'NBA Cup' ? '<span class="ui-badge sched-badge sched-badge-cup" title="NBA Cup group game">Cup</span>' : '';
    const stream = g.stream ? '<span class="sched-stream" title="Streamed"><i class="ui-icon ui-icon--stream" aria-hidden="true"></i></span>' : '';
    let res;
    if (g.result) {
      const [us, them] = ours(g.result);
      const w = won(g.result);
      res = `<a href="${boxHref(g.result)}" class="sched-res"><span class="sched-wl ${w ? 'w' : 'l'}">${w ? 'W' : 'L'}</span><span class="sched-score">${us}–${them}</span></a>`;
    } else {
      res = `<a class="sched-preview" href="${previewHref(g)}">Preview</a>`;
    }
    html += `<tr class="${i === nextIdx ? 'sched-next' : ''}${g.result ? '' : ' sched-future'}">
      <td class="sched-date">${fmtDay(g.date)}${i === nextIdx ? '<span class="sched-next-tag">Next</span>' : ''}</td>
      <td class="sched-opp"><span class="sched-opp-in"><span class="sched-ha">${home ? 'vs' : '@'}</span><a href="/teams/${opp}/" class="sched-team">
        <img src="/logos/sm/logo-${opp.toLowerCase()}.webp" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><b class="sched-full">${teamNick(opp)}</b><b class="sched-abbr">${opp}</b></a>${po}${cup}${stream}</span></td>
      <td class="sched-result">${res}</td>
      <td class="right sched-rec">${g.recAfter || ''}</td>
    </tr>`;
  });
  html += '</tbody></table></div>';
  wrap.innerHTML = html;
}

// Land on the section named in the hash once the page has laid out. After
// mountIrlFeed's state is declared, so #irl doesn't hit it before initialisation.
if (location.hash.length > 1) requestAnimationFrame(() => goToSection(location.hash.slice(1)));
// A link to this same page with a new hash (search's Coaching result, from
// your own team page) doesn't reload it, so follow the hash here too. The tab
// bar writes its hash with replaceState, which doesn't fire this.
addEventListener('hashchange', () => { if (location.hash.length > 1) goToSection(location.hash.slice(1), true); });

function parseCSV(text) {
  const lines = text.trim().split('\n');
  const headers = parseLine(lines[0]);
  return lines.slice(1).map(line => {
    const vals = parseLine(line);
    const obj = {};
    headers.forEach((h, i) => { obj[h] = vals[i] ?? ''; });
    return obj;
  });
}

function parseLine(line) {
  const out = [];
  let cur = '', quoted = false;
  for (const ch of line) {
    if (ch === '"') { quoted = !quoted; }
    else if (ch === ',' && !quoted) { out.push(cur); cur = ''; }
    else { cur += ch; }
  }
  out.push(cur);
  return out;
}

function fmtPct(v) {
  const n = parseFloat(v);
  return isNaN(n) ? '—' : n.toFixed(3).replace(/^0(?=\.)/, '');   // .439, 1.000
}

// The roster's player cell: headshot and "First Last", linked to the player.
// Season Stats, All-Time Top Players and Draft History all draw names this way.
function playerNameCell(td, slug, rawName) {
  const top = document.createElement('span');
  top.className = 'roster-name-top';
  const avatar = document.createElement('span');
  avatar.className = 'roster-avatar';
  if (slug) {
    const img = document.createElement('img');
    img.src = `/api/players/${encodeURIComponent(slug)}/headshot`; img.alt = ''; img.loading = 'lazy';
    img.onerror = () => { avatar.classList.add('roster-avatar-empty', 'ui-icon--person'); img.remove(); };
    avatar.appendChild(img);
  } else {
    avatar.classList.add('roster-avatar-empty', 'ui-icon--person');
  }
  top.appendChild(avatar);
  const name = nbnPlayerName(rawName || '') || '—';
  if (slug) {
    const a = document.createElement('a');
    a.href = `/players/?p=${encodeURIComponent(slug)}`;
    a.textContent = name;
    top.appendChild(a);
  } else {
    top.appendChild(document.createTextNode(name));
  }
  td.appendChild(top);
  return top;
}
const fmt1 = v => (v === '' || v == null || isNaN(+v) ? '—' : (+v).toFixed(1));

// A team by its nickname: "Wizards", "Trail Blazers", "76ers". What tables
// show on wider screens; phones show the abbreviation.
const teamNick = t => {
  const name = TEAMS[t] || t;
  return /Trail Blazers$/.test(name) ? 'Trail Blazers' : name.split(' ').pop();
};

function fmtSigned(v, decimals = 1) {
  const n = parseFloat(v);
  if (isNaN(n)) return '—';
  return (n >= 0 ? '+' : '') + n.toFixed(decimals);
}

function sv(row, field) {
  const v = row[field];
  if (!v || v === 'NA') return -Infinity;
  const n = parseFloat(v);
  return isNaN(n) ? v : n;
}

function formatSalary(v) {
  if (!v && v !== 0) return '—';
  const s = String(v).trim();
  if (!s || s === '—') return '—';
  const digits = s.replace(/[$,\s]/g, '');
  const n = parseFloat(digits);
  if (isNaN(n)) return s;
  return '$' + Math.round(n).toLocaleString('en-US');
}

function buildNonGtdTip(year, guaranteed, guarantee_dates, guarantee_schedule) {
  function fmtDate(d) {
    if (!d) return '';
    const dt = new Date(d + 'T00:00:00');
    return isNaN(dt) ? d : dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  const sched    = (guarantee_schedule || {})[year];
  const gtdAmt   = (guaranteed || {})[year];
  const gtdDate  = (guarantee_dates || {})[year];
  const lines = ['Non-Guaranteed'];
  if (sched && sched.length) {
    sched.forEach(step => {
      if (!step.amount) {
        lines.push('→ Fully guaranteed' + (step.date ? ' ' + fmtDate(step.date) : ' at signing'));
      } else {
        lines.push('→ ' + formatSalary(step.amount) + ' vests' + (step.date ? ' ' + fmtDate(step.date) : ' at signing'));
      }
    });
  } else if (gtdAmt || gtdDate) {
    if (gtdAmt)  lines.push('→ ' + formatSalary(gtdAmt) + ' guaranteed');
    if (gtdDate) lines.push('→ Fully guaranteed ' + fmtDate(gtdDate));
  } else {
    lines.push('→ $0 guaranteed');
  }
  return lines.join('\n');
}

function displayNameFromBio(canonical) {
  if (!canonical) return '';
  if (typeof nbnPlayerName === 'function') return nbnPlayerName(canonical);
  const toTitle = s => s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  if (canonical.includes(',')) {
    const [last, first] = canonical.split(',', 2);
    return toTitle(`${first.trim()} ${last.trim()}`);
  }
  return toTitle(canonical);
}

function calcAge(dob) {
  if (!dob) return '';
  return Math.floor((Date.now() - new Date(dob + 'T00:00:00').getTime()) / (365.25 * 24 * 3600 * 1000));
}

function buildTable(cols, rows, initSortField, initSortDir, renderCell) {
  let sortField = initSortField;
  let sortDir = initSortDir;

  const table = document.createElement('table');
  const thead = table.createTHead();
  const hr = thead.insertRow();

  cols.forEach(col => {
    const th = document.createElement('th');
    const arrow = document.createElement('span');
    arrow.className = 'sort-arrow';
    th.appendChild(document.createTextNode(col.label));
    th.appendChild(arrow);
    th.dataset.active = String(col.sortField === sortField);
    if (col.cls?.includes('right')) th.classList.add('right');
    if (col.title) attachTooltip(th, col.title);
    th.addEventListener('click', () => {
      if (sortField === col.sortField) sortDir *= -1;
      else { sortField = col.sortField; sortDir = col.defaultDir; }
      hr.querySelectorAll('th').forEach(t => {
        t.dataset.active = 'false';
        t.querySelector('.sort-arrow').textContent = '↓';
      });
      th.dataset.active = 'true';
      th.querySelector('.sort-arrow').textContent = sortDir === -1 ? '↓' : '↑';
      rebuild();
    });
    hr.appendChild(th);
  });

  const activeIdx = cols.findIndex(c => c.sortField === sortField);
  if (activeIdx >= 0) {
    const activeTh = hr.querySelectorAll('th')[activeIdx];
    activeTh.querySelector('.sort-arrow').textContent = initSortDir === -1 ? '↓' : '↑';
  }

  const tbody = table.createTBody();

  function rebuild() {
    tbody.innerHTML = '';
    [...rows].sort((a, b) => {
      const va = sv(a, sortField), vb = sv(b, sortField);
      return va < vb ? -sortDir : va > vb ? sortDir : 0;
    }).forEach(row => {
      const tr = tbody.insertRow();
      cols.forEach(col => {
        const td = tr.insertCell();
        if (col.cls) col.cls.split(' ').forEach(c => c && td.classList.add(c));
        renderCell(td, col, row);
      });
    });
  }

  rebuild();
  return table;
}

// Google-Sheets-style range selection: drag or shift-click down a single numeric
// column inside `container` to see the sum/avg/count of the selected cells in a
// floating bar. Ctrl/Cmd-click (or ctrl/cmd-drag) adds a non-contiguous block to
// the existing selection instead of replacing it, mirroring Sheets' multi-select.
// Delegated on `container` (not the table) so it keeps working across re-renders
// (mode switches, edits) without needing to be re-attached.
function enableRangeSum(container) {
  const bar = document.createElement('div');
  bar.className = 'range-sum-bar';
  document.body.appendChild(bar);

  let selectedCol = null;   // column index every selected cell must belong to
  let committed = new Set(); // cells locked in from prior, already-finished gestures
  let gesture = [];          // cells touched by the in-progress mouse gesture
  let anchor = null;         // start cell of the in-progress gesture
  let dragging = false;

  function dataRows() {
    const tbody = container.querySelector('table tbody');
    return tbody ? [...tbody.rows].filter(tr => !tr.classList.contains('subheader')) : [];
  }

  function eligibleTd(target) {
    const td = target.closest && target.closest('td.right');
    if (!td || !container.contains(td) || !td.closest('tbody')) return null;
    if (td.closest('tr').classList.contains('subheader')) return null;
    if (td.classList.contains('nosum')) return null;   // right-aligned but not a number
    return td;
  }

  function numFromCell(td) {
    let t = td.textContent.replace(/[$,%\s]/g, '');
    if (t[0] === '+') t = t.slice(1);
    if (t === '' || t === '—' || t === '-') return null;
    const n = parseFloat(t);
    return isNaN(n) ? null : n;
  }

  function blockBetween(fromTd, toTd) {
    if (toTd.cellIndex !== fromTd.cellIndex) return [fromTd];
    const rows = dataRows();
    const a = rows.indexOf(fromTd.closest('tr'));
    const b = rows.indexOf(toTd.closest('tr'));
    if (a === -1 || b === -1) return [fromTd];
    const [lo, hi] = a <= b ? [a, b] : [b, a];
    return rows.slice(lo, hi + 1).map(tr => tr.cells[fromTd.cellIndex]).filter(Boolean);
  }

  function currentSelection() {
    return new Set([...committed, ...gesture]);
  }

  function clearSelection() {
    container.querySelectorAll('td.cell-selected').forEach(td => td.classList.remove('cell-selected'));
    selectedCol = null;
    committed = new Set();
    gesture = [];
    anchor = null;
    dragging = false;
    bar.style.display = 'none';
  }

  function render() {
    container.querySelectorAll('td.cell-selected').forEach(td => td.classList.remove('cell-selected'));
    const all = currentSelection();
    all.forEach(td => td.classList.add('cell-selected'));
    if (all.size < 2) { bar.style.display = 'none'; return; }

    const nums = [...all].map(numFromCell).filter(n => n !== null);
    if (!nums.length) { bar.style.display = 'none'; return; }
    const isCurrency = [...all].some(td => td.textContent.includes('$'));
    const sum = nums.reduce((a, b) => a + b, 0);
    const avg = sum / nums.length;
    const fmt = n => isCurrency
      ? '$' + Math.round(n).toLocaleString('en-US')
      : n.toLocaleString('en-US', { maximumFractionDigits: 2 });
    bar.innerHTML = `Sum <b>${fmt(sum)}</b> &nbsp;·&nbsp; Avg <b>${fmt(avg)}</b> &nbsp;·&nbsp; Count <b>${nums.length}</b>`;
    bar.style.display = 'block';
  }

  container.addEventListener('mousedown', e => {
    const td = eligibleTd(e.target);
    if (!td) { clearSelection(); return; }
    e.preventDefault();

    const ctrlKey = e.ctrlKey || e.metaKey;
    const sameCol = selectedCol === td.cellIndex;

    if (e.shiftKey && anchor && sameCol) {
      // Plain shift-click always re-anchors to one contiguous block.
      committed = new Set();
      gesture = blockBetween(anchor, td);
      dragging = true;
      render();
      return;
    }

    if (ctrlKey && selectedCol !== null && sameCol) {
      // Fold whatever was selected before into `committed`, then start a new
      // block anchored at this cell that gets ADDED rather than replacing it.
      committed = currentSelection();
      anchor = td;
      gesture = [td];
      dragging = true;
      render();
      return;
    }

    // Plain click/drag: start a brand-new selection in this column.
    selectedCol = td.cellIndex;
    committed = new Set();
    anchor = td;
    gesture = [td];
    dragging = true;
    render();
  });

  container.addEventListener('mouseover', e => {
    if (!dragging || !anchor) return;
    const td = eligibleTd(e.target);
    if (!td || td.cellIndex !== selectedCol) return;
    gesture = blockBetween(anchor, td);
    render();
  });

  document.addEventListener('mouseup', () => {
    if (!dragging) return;
    committed = currentSelection();
    gesture = [];
    dragging = false;
  });
  document.addEventListener('mousedown', e => { if (!container.contains(e.target)) clearSelection(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') clearSelection(); });

  new MutationObserver(clearSelection).observe(container, { childList: true });
}

// Copies `table` to the clipboard as tab-separated text (plus an HTML table
// variant) so pasting into Google Sheets/Excel lands each cell in its own
// spreadsheet cell instead of one blob of text. Player-name cells resolve to
// just the link text (skipping avatar/badge/note clutter); footnote markup
// (`sup` player counts, cap-vs-total diff lines, the Guaranteed info badge)
// is stripped so it can't glue onto an adjacent number (e.g. "$50,000,0003").
function getCellText(td) {
  const clone = td.cloneNode(true);
  clone.querySelectorAll('sup, .tfoot-diff, .badge').forEach(el => el.remove());
  const a = clone.querySelector('a');
  const text = (a ? a.textContent : clone.textContent) || '';
  return text.replace(/\s+/g, ' ').trim();
}

function tableToTSV(table) {
  return [...table.querySelectorAll('tr')]
    .map(tr => [...tr.cells].map(td => getCellText(td).replace(/\t/g, ' ')).join('\t'))
    .join('\n');
}

function tableToHTML(table) {
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const rows = [...table.querySelectorAll('tr')].map(tr => {
    const cells = [...tr.cells].map(td => {
      const tag = td.tagName.toLowerCase();
      const colspan = td.colSpan > 1 ? ` colspan="${td.colSpan}"` : '';
      return `<${tag}${colspan}>${esc(getCellText(td))}</${tag}>`;
    }).join('');
    return `<tr>${cells}</tr>`;
  }).join('');
  return `<table>${rows}</table>`;
}

async function copyTableToClipboard(table, btn) {
  const tsv = tableToTSV(table);
  const origLabel = btn.textContent;
  const flash = msg => { btn.textContent = msg; setTimeout(() => { btn.textContent = origLabel; }, 1400); };

  try {
    if (navigator.clipboard && window.ClipboardItem) {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([tsv], { type: 'text/plain' }),
          'text/html':  new Blob([tableToHTML(table)], { type: 'text/html' }),
        }),
      ]);
    } else {
      await navigator.clipboard.writeText(tsv);
    }
    flash('Copied!');
  } catch (err) {
    // Clipboard API needs a secure context + permission; fall back to the
    // old select-a-hidden-textarea-and-execCommand trick.
    try {
      const ta = document.createElement('textarea');
      ta.value = tsv;
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      flash('Copied!');
    } catch (err2) {
      flash('Copy failed');
    }
  }
}

function attachCopyBtn(titleId, wrapId) {
  const titleEl = document.getElementById(titleId);
  if (!titleEl || titleEl.querySelector('.section-copy-btn')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'section-copy-btn';
  btn.textContent = 'Copy';
  btn.style.cssText = 'font-size:var(--text-xs);padding:0.2rem 0.5rem;border:1px solid var(--border);border-radius:var(--radius-sm);background:transparent;color:var(--text-muted);cursor:pointer;font-weight:500;margin-left:0.6rem;font-family:inherit;vertical-align:middle';
  btn.onmouseenter = () => { btn.style.color = 'var(--text-secondary)'; btn.style.borderColor = 'var(--text-muted)'; };
  btn.onmouseleave = () => { btn.style.color = 'var(--text-muted)'; btn.style.borderColor = 'var(--border)'; };
  btn.addEventListener('click', () => {
    const table = document.getElementById(wrapId)?.querySelector('table');
    if (table) copyTableToClipboard(table, btn);
  });
  titleEl.appendChild(btn);
}

// § 3.8. A tier derived from the draft or from a trade with no earlier record
// is an estimate and reads with a "?"; one with nothing on file is never shown
// as Non-Bird, since that player is usually a long-tenured one.
const BIRD_TIER_LABEL = { QVFA: 'Full Bird', EQVFA: 'Early Bird', 'Non-QVFA': 'Non-Bird' };

function birdLabel(b) {
  if (!b.tier) return 'Bird ?';
  const est = b.source === 'draft' || b.source === 'trade_floor';
  return (BIRD_TIER_LABEL[b.tier] || b.tier) + (est ? '?' : '');
}

function birdTip(b, season) {
  const name = b.tier ? `${BIRD_TIER_LABEL[b.tier] || b.tier} (${b.tier})` : 'Bird rights unknown';
  const why = {
    record: 'Recorded when he signed.',
    ledger: `From the transaction history: ${b.evidence}.`,
    draft: `Estimated from the draft: ${b.evidence}. Assumes no gap the transaction history doesn't show.`,
    trade_floor: `At least this tier: ${b.evidence}.`,
    unknown: 'No signing, trade or draft on file, so the tier can\'t be worked out. Ask the office.',
  }[b.source] || '';
  return `${season} ${b.type} hold: ${name}. ${why} (§ 3.8)`;
}

const CAP_HOLD_CSS = {
  UFA:        'cap-ufa',
  RFA:        'cap-rfa',
  PLAYER_OPT: 'cap-player-opt',
  TEAM_OPT:   'cap-team-opt',
  NON_GTD:    'cap-non-gtd',
};

const CAP_HOLD_LABELS = {
  UFA:        'UFA Hold',
  RFA:        'RFA Hold',
  PLAYER_OPT: 'Player Option',
  TEAM_OPT:   'Team Option',
  NON_GTD:    'Non-Guaranteed',
};

const SWATCH_COLORS = {
  UFA:        'var(--cap-ufa)',
  RFA:        'var(--cap-rfa)',
  PLAYER_OPT: 'var(--cap-player-opt)',
  TEAM_OPT:   'var(--cap-team-opt)',
  NON_GTD:    'var(--border)',
};

// Thin alias for contract.js's parseCapHoldMap, kept because seven call sites
// here use the shorter name. Falls back to a local copy if contract.js hasn't
// loaded — a few of these run off CSV rows before the render awaits
// contractReady, and a missing shorthand is better than a broken roster table.
function parseCapHolds(val) {
  if (typeof parseCapHoldMap === 'function') return parseCapHoldMap(val);
  if (val && typeof val === 'object') return val;
  const map = {};
  if (!val) return map;
  String(val).split(',').forEach(pair => {
    const [yr, type] = pair.split(':');
    if (yr && type) map[yr.trim()] = type.trim();
  });
  return map;
}

// The current league year (cap/contract clock). Set from GET /api/league-year at
// page load; falls back to the date-based season if that fetch fails. BOD advances
// it from Cap Settings; once set it drives every "current season" use on this page
// (roster first column, total salary, hard-cap banner, exceptions, trades).
let LEAGUE_YEAR = null;
// § 3.8 tier on each of this team's UFA/RFA holds, from GET /api/bird-rights:
// slug -> {team, holds: {season: {tier, source, evidence}}}. Empty until it
// answers, and a hold with no entry just shows no tier.
let BIRD_RIGHTS = {};
// True during the regular season, when § 2.1's roster ceiling is 15 rather than
// 20 — from GET /api/league-year, which reads it off the schedule. Undefined
// until that answers, which cap-health.js reads as "don't guess".
let IN_SEASON;
// The current league year's last regular-season game, from the same call.
// Null when it has no schedule yet.
let SEASON_LAST_GAME = null;
// And its opening night, for § 3.12's in-season proration of minimums.
let SEASON_OPENING_NIGHT = null;

// § 3.12: a minimum signed after opening night pays full-season minimum × days
// left ÷ days in the regular season, today counted as left. Mirrors
// _minimum_proration / _prorate in nbn-api's transactions.py. {days, of}, or
// null when nothing is prorated (offseason, opening night, no schedule).
function minimumProrationToday() {
  const open = SEASON_OPENING_NIGHT, last = SEASON_LAST_GAME;
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (!open || !last || today < open || today > last) return null;
  const day = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000;
  const days = day(last) - day(today) + 1, of = day(last) - day(open) + 1;
  return days < of ? { days, of } : null;
}

function currentSeasonYr() {
  if (LEAGUE_YEAR) return LEAGUE_YEAR;
  const now = new Date();
  const y = now.getFullYear() % 100;
  const m = now.getMonth() + 1;
  return m < 7
    ? `${String(y - 1).padStart(2, '0')}-${String(y).padStart(2, '0')}`
    : `${String(y).padStart(2, '0')}-${String((y + 1) % 100).padStart(2, '0')}`;
}

function parseSalaryNum(v) {
  if (!v && v !== 0) return 0;
  const n = parseFloat(String(v).replace(/[$,\s]/g, ''));
  return isNaN(n) ? 0 : Math.round(n);
}

function fmtDollars(v) {
  return v ? '$' + Math.round(v).toLocaleString('en-US') : '$0';
}

// Real, persisted Empty Roster Charge (rulebook § 2.1a) — distinct from the
// 14-player standard-roster minimum (§ 2.1) and from the trade-legality mock
// the backend runs against a 14-player floor (routers/transactions.py,
// _empty_roster_charge). The charge that actually shows on a team's roster
// and counts toward real Team Salary only kicks in below 12 players — this
// mirrors _is_standard_roster_slot's type filter (two-way/draft-rights/dead
// don't occupy a standard slot) but against the narrower 12-player floor.
const ROSTER_CHARGE_MIN = 12;
const ROSTER_EXEMPT_TYPES = new Set(['two-way', 'draft-rights', 'dead']);

// § 2.2: a two-way may play at most 50 games a season. There is no call-up
// step, so the count is all there is to watch. Box scores only hold games
// played, so G in player_seasons.csv is games played. Summed over every team
// for the season, since a player traded mid-season still has one limit.
const TWO_WAY_GAME_LIMIT = 50;
let TWO_WAY_GAMES = {}; // slug -> regular-season games this season; set once player_seasons.csv loads

function computeSeasonGames(allSeasons, season) {
  const out = {};
  allSeasons.forEach(r => {
    if (r.SEASON !== season || !r.SLUG) return;
    out[r.SLUG] = (out[r.SLUG] || 0) + (parseInt(r.G, 10) || 0);
  });
  return out;
}

// "12/50 G", gold from 40 games, red once the limit is reached.
function twoWayGamesBadge(slug, prefix = '') {
  const g = TWO_WAY_GAMES[slug] || 0;
  const tag = document.createElement('span');
  tag.className = 'ui-badge twoway-games'
    + (g >= TWO_WAY_GAME_LIMIT ? ' ui-badge--danger' : g >= 40 ? ' ui-badge--warning' : '');
  tag.textContent = `${prefix}${g}/${TWO_WAY_GAME_LIMIT} G`;
  attachTooltip(tag, `Two-way: ${g} of ${TWO_WAY_GAME_LIMIT} games played in ${currentSeasonYr()} (§ 2.2)`);
  return tag;
}

// The roster's two-way players and their games, as cap-health.js takes them.
function twoWayGamesFor(rosterRows, biosData) {
  return rosterRows
    .filter(r => r.SLUG && (r.TYPE || (biosData[r.SLUG] || {}).type) === 'two-way')
    .map(r => ({ name: displayNameFromBio((biosData[r.SLUG] || {}).name || '') || r.SLUG,
                 games: TWO_WAY_GAMES[r.SLUG] || 0 }));
}

function computeEmptyRosterCharge(rosterRows, biosData, capLevels, season) {
  const standardCount = rosterRows.filter(row => {
    const bio = biosData[row.SLUG] || {};
    const type = row.TYPE || bio.type || '';
    return !ROSTER_EXEMPT_TYPES.has(type);
  }).length;
  const deficiency = Math.max(0, ROSTER_CHARGE_MIN - standardCount);
  const rookieMin = (capLevels?.[season] || {}).min_salary_scale?.['0'] || 0;
  return { deficiency, rookieMin, charge: deficiency * rookieMin };
}

// Team salary totals (§ 1.3/1.4: teamSalaryExHolds excludes pure UFA/RFA
// free-agent holds for apron/hard-cap comparisons, teamSalaryFull keeps them
// for plain Cap/room checks) plus the real Empty Roster Charge. Shared by the
// real roster render and by What-If Mode, which calls this with a hypothetical
// rosterRows/deadCapRows + a merged biosData rather than the real ones.
function computeCapSummary(rosterRows, deadCapRows, biosData, capLevels, season) {
  const FA_HOLD_TYPES = ['UFA', 'RFA'];
  let teamSalaryFull = 0, teamSalaryExHolds = 0;
  rosterRows.forEach(row => {
    const bio = biosData[row.SLUG] || {};
    const sal = parseSalaryNum((bio.salaries || {})[season]);
    teamSalaryFull += sal + draftPickHold(row.SLUG, bio, season);
    if (!FA_HOLD_TYPES.includes((bio.cap_holds || {})[season])) teamSalaryExHolds += sal;
  });
  deadCapRows.forEach(row => {
    const sal = parseSalaryNum(row[season] || '');
    teamSalaryFull += sal;
    teamSalaryExHolds += sal;
  });
  const erc = computeEmptyRosterCharge(rosterRows, biosData, capLevels, season);
  teamSalaryFull += erc.charge;
  teamSalaryExHolds += erc.charge;
  return { teamSalaryFull, teamSalaryExHolds, erc };
}

function computeMleType(teamSalaryFull, teamSalaryExHolds, capLevels, season, teamState) {
  // team-state.json's schema is the short "room" form, but a record written
  // by a declared `room_exception` signing_method stamped the long form
  // before that was normalized on write — accept both so an old record
  // doesn't fall through to '—' below.
  if (teamState?.mle_type) return teamState.mle_type === 'room_exception' ? 'room' : teamState.mle_type;
  const cl = capLevels?.[season];
  if (!cl?.ntmle_amount) return null;
  // Room Exception eligibility is Cap-based and still counts holds (§ 3.2);
  // NTMLE/TMLE eligibility is apron-based and excludes pure FA holds (§ 1.3/1.4).
  if (cl.cap - teamSalaryFull > cl.ntmle_amount) return 'room';
  if (cl.apron1 - teamSalaryExHolds >= cl.ntmle_amount) return 'ntmle';
  return 'tmle';
}

function mleTypeLabel(type) {
  return { room: 'Room Exception', ntmle: 'Non-Taxpayer MLE', tmle: 'Taxpayer MLE' }[type] || '—';
}

// What-If Mode's banner only. The real page says this quietly, in the Cap
// Health card (renderCapHealth): it is a standing, not an alarm, and
// a red banner above the roster was the first thing every visitor read.
function renderHardCapBanner(teamState, el) {
  if (!el) return;
  if (!teamState?.hard_cap) { el.style.display = 'none'; return; }
  const isApron2 = teamState.hard_cap === 'second_apron';
  el.className = 'hard-cap-banner' + (isApron2 ? ' apron2' : '');
  el.style.display = '';
  const reason = teamState.hard_cap_reason ? ` · ${teamState.hard_cap_reason}` : '';
  el.dataset.icon = 'warning';
  el.textContent = `Hard-Capped: ${isApron2 ? 'Second' : 'First'} Apron${reason}`;
}

// stepienYearRange / computeStepienLocked (the lock on a pick the Stepien rule
// keeps this team from trading) live in /picks-view.js, shared with the
// Draft picks tab on /teams/rosters. Loaded below as picksViewReady.

// -----------------------------------------------------------------------------
// Cap Health
//
// Where the team sits against § 1.3/1.4's cap and aprons, its own hard cap, and
// § 2.1/2.1a/2.2's roster limits.
//
// Differences from the league sheet are deliberately not shown here: they are
// bookkeeping for the rosters committee, and live on /committees/rosters.
//
// The rules are in /cap-health.js, not here, so What-If Mode and the
// league-wide compliance board apply the same ones. This function only renders,
// and it recomputes nothing: the salary figures are passed in from
// computeCapSummary.
// -----------------------------------------------------------------------------

// § 2.1's "standard roster slot" — the same type filter computeEmptyRosterCharge
// uses. Two-way, draft-rights and dead entries don't occupy one.
function countRosterSlots(rosterRows, biosData) {
  let standard = 0, twoWay = 0;
  (rosterRows || []).forEach(row => {
    const type = row.TYPE || (biosData[row.SLUG] || {}).type || '';
    if (type === 'two-way') twoWay++;
    else if (!ROSTER_EXEMPT_TYPES.has(type)) standard++;
  });
  return { standard, twoWay };
}

// The team's unsigned picks, in the shape CapHealth.draftRightsWarnings reads
// (the same fields `cap_history._draft_rights` sends the league-wide pages).
// Unsigned first-round picks' § 7.1 cap holds, slug -> { season, amount }, as
// GET /api/cap-history/current prices them. Kept beside the bios and not on
// them, so an edit can't save a hold as a salary. Loaded only when some team
// holds such a pick, which outside the summer is nobody.
let DRAFT_PICK_HOLDS = {};
const carriesPickHold = bio => bio?.type === 'draft-rights' && bio.draft_round === 1 && !bio.stash;

async function loadDraftPickHolds(biosData) {
  if (!Object.values(biosData || {}).some(carriesPickHold)) return;
  try {
    const { entries } = await (await fetch('/api/cap-history/current')).json();
    entries.forEach(e => (e.draft_rights || []).forEach(p => {
      if (p.hold) DRAFT_PICK_HOLDS[p.slug] = { season: e.season, amount: p.hold };
    }));
  } catch (e) { console.error('draft pick holds failed to load', e); }
}

// Checks the bio again: What-If may have signed him since.
function draftPickHold(slug, bio, season) {
  const h = DRAFT_PICK_HOLDS[slug];
  return h && h.season === season && carriesPickHold(bio) ? h.amount : 0;
}

// A roster row's contract in shorthand. An unsigned pick's hold isn't one.
const dealText = (row, season) => row._pickHold ? `${formatSalary(row._pickHold)} cap hold`
  : summarizeContract({ salaries: row._salaries, cap_holds: row._cap_holds }, season);

function draftRightsFor(rosterRows, biosData) {
  return (rosterRows || []).filter(row => (biosData[row.SLUG] || {}).type === 'draft-rights')
    .map(row => {
      const bio = biosData[row.SLUG];
      return { slug: row.SLUG, name: displayNameFromBio(bio.name || row.SLUG),
        draft_year: bio.draft_year, draft_round: bio.draft_round, stash: bio.stash || null,
        hold: draftPickHold(row.SLUG, bio, currentSeasonYr()) };
    });
}

function chBlockTitle(title, countText) {
  const head = document.createElement('div');
  head.className = 'ch-block-title';
  head.appendChild(document.createTextNode(title));
  if (countText) {
    const c = document.createElement('span');
    c.className = 'ch-block-count';
    c.textContent = countText;
    head.appendChild(c);
  }
  return head;
}

function renderCapHealth(opts) {
  const section = document.getElementById('cap-health-section');
  const wrap = document.getElementById('cap-health-wrap');
  if (!section || !wrap || !window.CapHealth) return;

  const counts = countRosterSlots(opts.rosterRows, opts.biosData);
  const { rows, warnings } = CapHealth.standing({
    season: opts.season,
    capLevels: opts.capLevels,
    teamState: opts.teamState,
    teamSalaryFull: opts.teamSalaryFull,
    teamSalaryExHolds: opts.teamSalaryExHolds,
    standardCount: counts.standard,
    twoWayCount: counts.twoWay,
    twoWayGames: twoWayGamesFor(opts.rosterRows, opts.biosData),
    inSeason: IN_SEASON,
    erc: opts.erc,
    draftRights: draftRightsFor(opts.rosterRows, opts.biosData),
    fmt: fmtDollars,
  });

  section.style.display = '';
  wrap.innerHTML = '';

  const standingBlock = document.createElement('div');
  standingBlock.className = 'ch-block';
  standingBlock.appendChild(chBlockTitle('Standing', opts.season));
  rows.forEach(r => {
    const row = document.createElement('div');
    row.className = `ch-row ch-tone-${r.tone || 'plain'}`;
    const label = document.createElement('span');
    label.className = 'ch-row-label';
    label.textContent = r.label;
    const amount = document.createElement('span');
    amount.className = 'ch-row-amount';
    amount.textContent = r.value !== undefined ? r.value : (r.amount === null ? '—' : fmtDollars(r.amount));
    const note = document.createElement('span');
    note.className = 'ch-row-note';
    note.textContent = r.note || '';
    row.append(label, amount, note);
    standingBlock.appendChild(row);
    // Why the team is hard-capped. The stored reason ends with the
    // triggering transaction's id, which means nothing on this page.
    const why = r.key === 'hard_cap'
      ? String(opts.teamState?.hard_cap_reason || '').replace(/\s*\(txn [0-9a-f]+\)\s*$/i, '').trim()
      : '';
    if (why) {
      const reason = document.createElement('div');
      reason.className = 'ch-foot';
      reason.textContent = `Hard-capped by: ${why}`;
      standingBlock.appendChild(reason);
    }
  });

  // Only real problems get a warning line of their own. "Over the Salary Cap"
  // is the normal condition for most of the league and the Standing rows above
  // already say it in dollars; repeating it as a warning would train owners to skip
  // the whole card. What-If Mode renders the full set, where crossing a line is
  // exactly the question being asked.
  warnings.filter(w => w.severity !== 'note').forEach(w => {
    const line = document.createElement('div');
    line.className = 'ch-warning' + (w.severity === 'caution' ? ' caution' : '');
    if (w.severity !== 'caution') line.dataset.icon = 'warning';
    line.textContent = (w.severity === 'caution' ? '• ' : '') + w.text;
    standingBlock.appendChild(line);
  });
  wrap.appendChild(standingBlock);
  markTerms(standingBlock, '.ch-row-label');

  const history = document.createElement('div');
  history.className = 'ch-block';
  history.hidden = true;
  history.appendChild(chBlockTitle('Salary by day', opts.season));
  wrap.appendChild(history);
  capChartReady.then(() => window.CapChart?.mount(history, {
    team: abbr, season: opts.season,
    name: slug => displayNameFromBio((opts.biosData[slug] || {}).name || slug),
  }));
}

function renderExceptionsSection(
  teamState, capLevels, teamSalaryFull, teamSalaryExHolds, season,
  section = document.getElementById('exceptions-section'),
  wrap = document.getElementById('exceptions-wrap'),
) {
  if (!section || !wrap) return;
  const cl = capLevels?.[season];
  if (!cl?.ntmle_amount && !cl?.bae_amount) { section.style.display = 'none'; return; }

  const mleType = computeMleType(teamSalaryFull, teamSalaryExHolds, capLevels, season, teamState);
  const mleTotal = mleType === 'tmle' ? (cl.tmle_amount || 0) : mleType === 'room' ? (cl.room_amount || 0) : (cl.ntmle_amount || 0);
  const mleUsed = teamState?.mle_used || 0;
  const mleRemaining = Math.max(0, mleTotal - mleUsed);
  const baeUsed = teamState?.bae_used;
  const baeAvail = teamState?.bae_available;

  wrap.innerHTML = '';

  if (mleType && mleTotal > 0) {
    const row = document.createElement('div');
    row.className = 'exceptions-row';
    const remCls = mleRemaining > 0 ? 'exc-remaining' : 'exc-used';
    row.innerHTML = `
      <span class="exc-label">MLE <span class="exc-mle-type">(${mleTypeLabel(mleType)})</span></span>
      <span>
        <span class="${remCls}">${fmtDollars(mleRemaining)} remaining</span>
        <span style="color:var(--text-dim);font-size:var(--text-xs)"> / ${fmtDollars(mleTotal)}</span>
        ${mleUsed ? `<span style="color:var(--text-muted);font-size:var(--text-xs)"> (${fmtDollars(mleUsed)} used)</span>` : ''}
      </span>`;
    wrap.appendChild(row);
  }

  if (baeAvail || baeUsed) {
    const row = document.createElement('div');
    row.className = 'exceptions-row';
    row.innerHTML = baeUsed
      ? `<span class="exc-label">BAE</span><span class="exc-used">Used · ${fmtDollars(cl.bae_amount)}</span>`
      : `<span class="exc-label">BAE</span><span class="exc-remaining">Available · ${fmtDollars(cl.bae_amount)}</span>`;
    wrap.appendChild(row);
  }

  section.style.display = wrap.children.length ? '' : 'none';
  markTerms(wrap, '.exc-label');
}

function fmtDate(s) {
  if (!s) return '—';
  return new Date(s + 'T00:00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

// Rulebook § 4.1a — banked when a team sends out more salary than it receives
// in a trade; not itself tradeable. Read-only for now: creation/consumption is
// manual (ported from the league's roster/cap spreadsheet), not computed from
// trade transactions.
function renderTradeExceptionsSection(exceptions) {
  const section = document.getElementById('trade-exceptions-section');
  const wrap = document.getElementById('trade-exceptions-wrap');
  wrap.innerHTML = '';

  const list = (exceptions || []).slice().sort((a, b) => a.expires_date.localeCompare(b.expires_date));
  if (!list.length) { section.style.display = 'none'; return; }

  list.forEach(exc => {
    const row = document.createElement('div');
    row.className = 'exceptions-row';
    if (exc.expired) row.style.opacity = '0.5';
    const remCls = !exc.expired && exc.remaining > 0 ? 'exc-remaining' : 'exc-used';
    const noteHtml = exc.note ? `<span class="exc-mle-type">(${exc.note})</span>` : '';
    row.innerHTML = `
      <span class="exc-label">TPE ${noteHtml}</span>
      <span>
        <span class="${remCls}">${fmtDollars(exc.remaining)} remaining</span>
        <span style="color:var(--text-dim);font-size:var(--text-xs)"> / ${fmtDollars(exc.amount)}</span>
        <span style="color:var(--text-muted);font-size:var(--text-xs)"> · ${exc.expired ? 'expired' : 'expires'} ${fmtDate(exc.expires_date)}</span>
      </span>`;
    wrap.appendChild(row);
  });
  markTerms(wrap, '.exc-label');

  section.style.display = '';
}

// Compact roster-table badges summarizing a player's standout 2K attributes.
// Each entry is a specific skill (not a whole ratings-popup category); score
// is the plain average of every attribute in the group (see
// computeAttrBadgeCutoffs for why the bronze/silver/gold bar is calibrated
// per group instead of one fixed number).
const ATTR_BADGE_GROUPS = [
  { label: 'S3', full: 'Scoring: 3PT',        keys: ['three_point_shot'] },
  { label: 'Sm', full: 'Scoring: Mid-Range',  keys: ['mid_range_shot'] },
  { label: 'Si', full: 'Scoring: Inside',     keys: ['layup', 'driving_dunk', 'standing_dunk', 'post_hook', 'post_fade', 'post_control', 'draw_foul'] },
  { label: 'Pa', full: 'Passing',             keys: ['pass_accuracy', 'pass_vision'] },
  { label: 'H',  full: 'Ballhandling',        keys: ['ball_handle', 'speed_with_ball'] },
  { label: 'IQ', full: 'IQ',                  keys: ['shot_iq', 'pass_iq', 'help_defense_iq'] },
  { label: 'Dp', full: 'Perimeter Defense',   keys: ['perimeter_defense', 'steal'] },
  { label: 'Di', full: 'Inside Defense',      keys: ['interior_defense', 'block'] },
  { label: 'R',  full: 'Rebounding',          keys: ['defensive_rebound', 'offensive_rebound'] },
  { label: 'A',  full: 'Athleticism',         keys: ['speed', 'strength', 'agility', 'vertical', 'hustle'] },
];

// A plain average across a 5-7 attribute group (e.g. Athleticism, Inside
// Finishing) regresses hard to the mean -- a real player is rarely elite at
// every sub-skill simultaneously -- so its raw scale sits far below a 1-2
// attribute group's. Rather than a fixed cut that would starve the big
// groups, each group's own cutoffs are the values at the Nth percentile of
// that group's score distribution *across the whole league* (not just this
// roster), computed fresh from attributesData so it tracks as ratings
// change. Every badge therefore represents roughly the same population
// rarity no matter which group it's in. `elite` (top 5%) gets a slightly
// more visible outline than `base` (top 10%) -- same muted color either
// way, just a hair more emphasis, no tier-color system.
const ATTR_BADGE_PERCENTILES = { base: 0.90, elite: 0.95 };

function computeAttrBadgeCutoffs(attributesData) {
  const scoresByLabel = {};
  ATTR_BADGE_GROUPS.forEach(g => { scoresByLabel[g.label] = []; });
  Object.values(attributesData || {}).forEach(snap => {
    const attrs = snap && snap.attributes;
    if (!attrs) return;
    ATTR_BADGE_GROUPS.forEach(group => {
      const vals = group.keys.map(k => parseFloat(attrs[k])).filter(v => !isNaN(v));
      if (!vals.length) return;
      scoresByLabel[group.label].push(vals.reduce((s, v) => s + v, 0) / vals.length);
    });
  });
  const cutoffs = {};
  Object.keys(scoresByLabel).forEach(label => {
    const sorted = scoresByLabel[label].slice().sort((a, b) => a - b);
    const at = p => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : Infinity;
    cutoffs[label] = { base: at(ATTR_BADGE_PERCENTILES.base), elite: at(ATTR_BADGE_PERCENTILES.elite) };
  });
  return cutoffs;
}

function computeAttrBadges(attrSnap, cutoffs) {
  if (!attrSnap || !attrSnap.attributes || !cutoffs) return [];
  const attrs = attrSnap.attributes;
  const badges = [];
  ATTR_BADGE_GROUPS.forEach(group => {
    const vals = group.keys.map(k => parseFloat(attrs[k])).filter(v => !isNaN(v));
    if (!vals.length) return;
    const score = vals.reduce((s, v) => s + v, 0) / vals.length;
    const c = cutoffs[group.label];
    if (c && score >= c.base) {
      badges.push({ label: group.label, full: group.full, value: score, elite: score >= c.elite });
    }
  });
  return badges;
}

// Individual 2K attributes for the roster table's Ratings mode. Same
// grouping/order/abbreviations as players/index.html's ATTR_CATEGORIES /
// ATTR_ABBR, so the two pages read consistently. `catStart` marks the first
// column of each category for a divider, mirroring the salary-year divider.
const RATING_ATTR_COLUMNS = [
  { key: 'three_point_shot',      abbr: '3PT',  full: '3PT Shot',              catStart: true },
  { key: 'mid_range_shot',        abbr: 'MID',  full: 'Mid-Range Shot' },
  { key: 'close_shot',            abbr: 'CS',   full: 'Close Shot' },
  { key: 'free_throw',            abbr: 'FT',   full: 'Free Throw' },
  { key: 'shot_iq',               abbr: 'SIQ',  full: 'Shot IQ' },
  { key: 'offensive_consistency', abbr: 'OCON', full: 'Offensive Consistency' },

  { key: 'layup',                 abbr: 'LAY',  full: 'Layup',                 catStart: true },
  { key: 'driving_dunk',          abbr: 'DDK',  full: 'Driving Dunk' },
  { key: 'standing_dunk',         abbr: 'SDK',  full: 'Standing Dunk' },
  { key: 'post_hook',             abbr: 'PHK',  full: 'Post Hook' },
  { key: 'post_fade',             abbr: 'PFD',  full: 'Post Fade' },
  { key: 'post_control',          abbr: 'PCTL', full: 'Post Control' },
  { key: 'draw_foul',             abbr: 'DF',   full: 'Draw Foul' },
  { key: 'hands',                 abbr: 'HND',  full: 'Hands' },

  { key: 'speed',                 abbr: 'SPD',  full: 'Speed',                 catStart: true },
  { key: 'strength',              abbr: 'STR',  full: 'Strength' },
  { key: 'agility',               abbr: 'AGL',  full: 'Agility' },
  { key: 'vertical',              abbr: 'VERT', full: 'Vertical' },
  { key: 'hustle',                abbr: 'HUS',  full: 'Hustle' },
  { key: 'stamina',               abbr: 'STA',  full: 'Stamina' },
  { key: 'overall_durability',    abbr: 'DUR',  full: 'Durability' },

  { key: 'ball_handle',           abbr: 'BHD',  full: 'Ball Handle',           catStart: true },
  { key: 'speed_with_ball',       abbr: 'SWB',  full: 'Speed With Ball' },
  { key: 'pass_accuracy',         abbr: 'PACC', full: 'Pass Accuracy' },
  { key: 'pass_vision',           abbr: 'PVIS', full: 'Pass Vision' },
  { key: 'pass_iq',               abbr: 'PIQ',  full: 'Pass IQ' },

  { key: 'block',                 abbr: 'BLK',  full: 'Block',                 catStart: true },
  { key: 'steal',                 abbr: 'STL',  full: 'Steal' },
  { key: 'pass_perception',       abbr: 'PPER', full: 'Pass Perception' },
  { key: 'interior_defense',      abbr: 'IDEF', full: 'Interior Defense' },
  { key: 'perimeter_defense',     abbr: 'PDEF', full: 'Perimeter Defense' },
  { key: 'defensive_consistency', abbr: 'DCON', full: 'Defensive Consistency' },
  { key: 'help_defense_iq',       abbr: 'HDIQ', full: 'Help Defense IQ' },
  { key: 'defensive_rebound',     abbr: 'DREB', full: 'Defensive Rebound' },
  { key: 'offensive_rebound',     abbr: 'OREB', full: 'Offensive Rebound' },

  { key: 'intangibles',           abbr: 'INT',  full: 'Intangibles',           catStart: true },
];
const RATING_HEAT_MIN = 25, RATING_HEAT_MAX = 99;

// Roster table's Stats mode: per-game averages from each player's most
// recent season on record (any team), looked up by computeLatestSeasonBySlug.
const STATS_COLS = [
  { key: '_statSeason', label: 'Season', cls: 'muted' },
  { key: '_statG',      label: 'G',      cls: 'right' },
  // Games started: recorded from 26-27 only, and only for teams whose
  // starters were entered (GET /api/game-starters/counts). Unknown is '—'.
  { key: '_statGs',     label: 'GS',     cls: 'right muted', full: 'Games started' },
  { key: '_statMpg',    label: 'MPG',    cls: 'right muted' },
  { key: '_statPpg',    label: 'PPG',    cls: 'right' },
  { key: '_statRpg',    label: 'RPG',    cls: 'right' },
  { key: '_statApg',    label: 'APG',    cls: 'right' },
  { key: '_statSpg',    label: 'SPG',    cls: 'right muted' },
  { key: '_statBpg',    label: 'BPG',    cls: 'right muted' },
  { key: '_statTopg',   label: 'TOPG',   cls: 'right muted' },
  { key: '_statFgPct',  label: 'FG%',    cls: 'right div-left' },
  { key: '_stat3pPct',  label: '3P%',    cls: 'right' },
  { key: '_statFtPct',  label: 'FT%',    cls: 'right' },
  { key: '_stat3pmpg',  label: '3PM/G',  cls: 'right muted' },
  { key: '_statGmscpg', label: 'GMSC/G', cls: 'right div-left' },
];

// The Overview mode's one-cell stat line: a per-game figure per stat, in this order.
const STAT_LINE = [
  { key: 'pts',  label: 'PTS' },
  { key: 'reb',  label: 'REB' },
  { key: 'ast',  label: 'AST' },
  { key: 'stl',  label: 'STL' },
  { key: 'blk',  label: 'BLK' },
  { key: 'gmsc', label: 'GMSC' },
];

function computeRatingFields(attrSnap) {
  const attrs = (attrSnap && attrSnap.attributes) || {};
  const fields = {};
  RATING_ATTR_COLUMNS.forEach(c => {
    const v = parseFloat(attrs[c.key]);
    fields[`_attr_${c.key}`] = isNaN(v) ? null : Math.round(v);
  });
  return fields;
}

// Whether a roster row actually plays for the team (and so should count
// toward roster-wide attribute totals) as opposed to being a pure cap
// placeholder — a bare UFA/RFA hold (no real salary this season) or a dead-cap
// line. Two-way/draft-rights rows do count; they're real players.
function isAttrCountedRow(row, biosData, season) {
  if (!row.SLUG) return false;
  const bio = biosData[row.SLUG] || {};
  const type = row.TYPE || bio.type || '';
  if (type === 'dead') return false;
  // A UFA/RFA cap-hold type means this is a bare hold, not a real roster
  // spot — even though it carries a nominal $ figure (same convention as
  // real FA holds elsewhere on the page), it doesn't count as a player.
  const capType = (bio.cap_holds || {})[season];
  if (capType === 'UFA' || capType === 'RFA') return false;
  return true;
}

// Sum of each RATING_ATTR_COLUMNS attribute across a specific set of rows —
// the caller decides which rows belong (the whole countable roster, or just
// its top N by OVR).
function sumAttrsForRows(rows, attributesData) {
  const totals = {};
  RATING_ATTR_COLUMNS.forEach(c => { totals[c.key] = 0; });
  rows.forEach(row => {
    const attrs = (attributesData[row.SLUG] && attributesData[row.SLUG].attributes) || {};
    RATING_ATTR_COLUMNS.forEach(c => {
      const v = parseFloat(attrs[c.key]);
      if (!isNaN(v)) totals[c.key] += v;
    });
  });
  return totals;
}

// Countable rows (cap holds/dead cap excluded), highest OVR first — the
// ordering a "top N players" cut is taken from.
function countableRowsByOvr(rows, biosData, currentOvr, season) {
  return rows
    .filter(row => isAttrCountedRow(row, biosData, season))
    .slice()
    .sort((a, b) => (parseFloat(currentOvr[b.SLUG]) || 0) - (parseFloat(currentOvr[a.SLUG]) || 0));
}

// Attribute totals for the whole countable roster, plus its top 5/8/10 by
// OVR — used to diff a real roster against a What-If Mode hypothetical one.
function computeAttrTotals(rows, biosData, attributesData, currentOvr, season) {
  const sorted = countableRowsByOvr(rows, biosData, currentOvr, season);
  return {
    all:   sumAttrsForRows(sorted, attributesData),
    top5:  sumAttrsForRows(sorted.slice(0, 5), attributesData),
    top8:  sumAttrsForRows(sorted.slice(0, 8), attributesData),
    top10: sumAttrsForRows(sorted.slice(0, 10), attributesData),
  };
}

function computeStatFields(seasonRow) {
  if (!seasonRow) {
    return { _statSeason: '—', _statG: '—', _statGs: '—', _statMpg: '—', _statPpg: '—', _statRpg: '—', _statApg: '—', _statSpg: '—', _statBpg: '—', _statTopg: '—', _statFgPct: '—', _stat3pPct: '—', _statFtPct: '—', _stat3pmpg: '—', _statGmscpg: '—', _statLine: null };
  }
  const g = Math.max(1, parseInt(seasonRow.G) || 1);
  const pg = k => Math.round((parseFloat(seasonRow[k]) || 0) / g * 10) / 10;
  const pct = (m, a) => {
    const att = parseFloat(seasonRow[a]) || 0;
    return att ? ((parseFloat(seasonRow[m]) || 0) / att * 100).toFixed(1) : '—';
  };
  return {
    _statSeason: seasonRow.SEASON || '—',
    _statG:      seasonRow.G ?? '0',
    _statGs:     seasonRow._GS ?? '—',
    _statMpg:    pg('MIN'),
    _statPpg:    pg('PTS'),
    _statRpg:    pg('REB'),
    _statApg:    pg('AST'),
    _statSpg:    pg('STL'),
    _statBpg:    pg('BLK'),
    _statTopg:   pg('TOV'),
    _statFgPct:  pct('FGM', 'FGA'),
    _stat3pPct:  pct('3PM', '3PA'),
    _statFtPct:  pct('FTM', 'FTA'),
    _stat3pmpg:  pg('3PM'),
    _statGmscpg: pg('GMSC'),
    // The Overview mode's one-cell summary of the Stats mode.
    _statLine:   {
      pts: pg('PTS'), reb: pg('REB'), ast: pg('AST'), stl: pg('STL'), blk: pg('BLK'), gmsc: pg('GMSC'),
      season: seasonRow.SEASON || '', g: seasonRow.G ?? '0',
    },
  };
}

// CONTRACT_TAGS, compactMoney and summarizeContract all moved to /contract.js
// so /pdc and /transactions render the same shorthand from the same code rather
// than from three copies of the same grammar. The roster row's `_salaries` /
// `_cap_holds` are adapted to the shared `{salaries, cap_holds}` shape at the
// call site in buildRosterTable.

// Roster table for a team page. `mode` selects which columns follow Player /
// Pos / Age / OVR: 'contracts' (default) shows salary years, 'stats' shows
// per-game averages from the player's latest season, 'ratings' shows every
// individual 2K attribute, and 'depth' reorders the rows into a starting five
// plus a bench by OVR (see computeStartingFive, or the team's own `rotation` — `{slot: slug}`
// from GET /api/rotations — when one is set). `latestSeasonBySlug` comes
// from computeLatestSeasonBySlug(allSeasons), computed once at page load.
// One player's entry on the current injury report (GET /api/injuries) as a
// badge: red for Out, gold for anything less. Shared by the roster table and
// the Roster Settings table.
function injuryBadge(inj, extraCls = '') {
  const tag = document.createElement('span');
  tag.className = `ui-badge ${extraCls} ${isInjuredOut(inj) ? 'ui-badge--danger' : 'ui-badge--warning'}`;
  tag.textContent = inj.duration ? `${inj.status} · ${inj.duration}` : (inj.status || 'Injured');
  const ovrNote = inj.ovr ? ` Playing at ${inj.ovr} OVR${inj.ovr_delta ? ` (${inj.ovr_delta > 0 ? '+' : ''}${inj.ovr_delta})` : ''}.` : '';
  attachTooltip(tag, `${inj.injury || 'Injured'}, ${inj.duration || 'duration unknown'}.${ovrNote}`);
  return tag;
}
const isInjuredOut = inj => !!inj && /^out$/i.test(inj.status || '');

function buildRosterTable(rows, biosData, capLevels, currentOvr = {}, deadCapRows = [], seasonStates = {}, attributesData = {}, mode = 'contracts', latestSeasonBySlug = {}, rowActions = null, rotation = null, injuries = {}) {
  if (!rows.length) return null;
  // No SLUG column: the CSV came back as something else (a truncated or error
  // response). Rendering it threw on the first row once, which killed every
  // section after the roster too. Every roster has been SLUG-only since
  // 2026-08; the old PLAYER, POS, AGE… layout and its renderer are gone.
  if (!('SLUG' in rows[0])) return null;
  const curYr = currentSeasonYr();

  biosData = biosData || {};

  const attrBadgeCutoffs = computeAttrBadgeCutoffs(attributesData);

  const augmented = rows
    .map(row => {
      const bio = biosData[row.SLUG] || {};
      const _type = row.TYPE || bio.type || '';
      const pickHold = draftPickHold(row.SLUG, bio, curYr);
      return {
        SLUG:       row.SLUG,
        OVR:        currentOvr[row.SLUG] ?? '',
        _name:      displayNameFromBio(bio.name || '') || row.SLUG || '—',
        _pos:       (bio.pos || []).join(' · ') || '—',
        _posList:   bio.pos || [],
        _age:       calcAge(bio.dob),
        _type,
        _cap_holds:          bio.cap_holds || {},
        _pickHold:           pickHold,
        _salaries:           pickHold ? { ...bio.salaries, [curYr]: formatSalary(pickHold) } : bio.salaries || {},
        _guaranteed:         bio.guaranteed || {},
        _guarantee_dates:    bio.guarantee_dates || {},
        _guarantee_schedule: bio.guarantee_schedule || {},
        _badges:             computeAttrBadges((attributesData || {})[row.SLUG], attrBadgeCutoffs),
        _photo:              bio.photo_url || '',
        _notes:              bio.notes || '',
        _stash:              _type === 'draft-rights' ? (bio.stash || null) : null,
        _injury:             (injuries || {})[row.SLUG] || null,
        ...computeStatFields(latestSeasonBySlug[row.SLUG]),
        ...computeRatingFields((attributesData || {})[row.SLUG]),
      };
    });

  deadCapRows.forEach(row => {
    const bio = biosData[row.SLUG] || {};
    const dcSals = {};
    Object.keys(row).forEach(k => { if (/^\d{2}-\d{2}$/.test(k) && row[k] && k >= curYr) dcSals[k] = row[k]; });
    if (!Object.keys(dcSals).length) return; // dead cap fully in the past — keep the record, just stop showing the row
    augmented.push({
      SLUG:       row.SLUG,
      OVR:        '',
      _name:      displayNameFromBio(bio.name || '') || row.SLUG || '—',
      _pos:       (bio.pos || []).join(' · ') || '—',
      _posList:   bio.pos || [],
      _age:       calcAge(bio.dob),
      _type:      'dead',
      _cap_holds: {},
      _salaries:  dcSals,
      _badges:    [],
      _photo:     bio.photo_url || '',
      _notes:     bio.notes || '',
      ...computeStatFields(latestSeasonBySlug[row.SLUG]),
      ...computeRatingFields((attributesData || {})[row.SLUG]),
    });
  });

  // Empty Roster Charge rows (§ 2.1a) — virtual, never persisted to the roster
  // CSV. Recomputed live from the real roster count every render, so they
  // appear/disappear on their own as the team crosses the 12-player line
  // (§ 2.1a's charge floor, not § 2.1's 14-player roster minimum); no
  // explicit transaction ever creates or removes one.
  const erc = computeEmptyRosterCharge(rows, biosData, capLevels, curYr);
  for (let i = 0; i < erc.deficiency && erc.rookieMin; i++) {
    augmented.push({
      SLUG:       '',
      OVR:        '',
      _name:      'Empty Roster Charge',
      _pos:       '—',
      _posList:   [],
      _age:       '',
      _type:      'player',
      _erc:       true,
      _cap_holds: {},
      _salaries:  { [curYr]: erc.rookieMin },
      _badges:    [],
      _photo:     '',
      _notes:     '',
    });
  }

  const salaryKeySet = new Set();
  augmented.forEach(a => {
    Object.keys(a._salaries).forEach(k => { if (k >= curYr) salaryKeySet.add(k); });
  });
  const salaryKeys = [...salaryKeySet].sort();
  augmented.forEach(a => {
    salaryKeys.forEach(k => { a[`_s_${k}`] = a._salaries[k] || ''; });
  });

  const ovrMin = 60, ovrMax = 100;

  const hasAnyBadges = augmented.some(a => a._badges && a._badges.length);

  const sharedCols = [
    { key: '_name',   label: 'Player', cls: 'bold' },
    { key: '_pos',    label: 'Pos',    cls: 'muted center' },
    { key: '_age',    label: 'Age',    cls: 'center' },
    { key: 'OVR',     label: 'OVR',    cls: 'center bold' },
  ];
  let modeCols;
  if (mode === 'stats') {
    modeCols = STATS_COLS.map((c, i) => ({ ...c, cls: c.cls + (i === 0 ? ' div-left' : '') }));
  } else if (mode === 'ratings') {
    modeCols = RATING_ATTR_COLUMNS.map(c => ({
      key: `_attr_${c.key}`, label: c.abbr, full: c.full, cls: 'right' + (c.catStart ? ' div-left' : ''),
    }));
  } else if (mode === 'depth') {
    // Overview: one column summing up each of the other modes — OVR (above)
    // for Ratings, the stat line for Stats, the shorthand for Contracts.
    modeCols = [
      { key: '_statLine', label: 'Stats', full: 'Per game, latest season played', cls: 'nosum div-left' },
      { key: '_contract', label: 'Contract', full: '2+1 PO means 2 guaranteed years plus a player option, then the total money. TO is a team option, NG is not guaranteed.', cls: 'right nosum div-left' },
    ];
  } else {
    modeCols = salaryKeys.map((k, i) => ({
      key: `_s_${k}`, label: k, cls: 'right' + (i === 0 ? ' div-left' : ''),
    }));
  }
  const cols = [
    ...(mode === 'depth' ? [{ key: '_slot', label: '', cls: 'depth-slot center' }] : []),
    ...sharedCols,
    ...modeCols,
  ];

  const typeOrder = { player: 0, 'two-way': 1, 'draft-rights': 2, dead: 3 };
  // Players listed Out sink to the bottom of their group; Day-to-Day stays put.
  const outLast = (a, b) => isInjuredOut(a._injury) - isInjuredOut(b._injury);
  const byOvrDesc = (a, b) => outLast(a, b) || (parseFloat(b.OVR) || 0) - (parseFloat(a.OVR) || 0);

  // Row order and the subheaders that break it up. Every mode but 'depth'
  // groups by contract type; 'depth' splits the standard players into a
  // starting five and a bench, then falls back to the type groups for the rest.
  let sorted, GROUP_LABELS;
  if (mode === 'depth') {
    const starterPool = augmented.filter(a => a._type === 'player' && !a._erc);

    // The team's own rotation (Roster Settings, saved on the coaching-settings
    // record) wins whenever it names at least one starter still on the roster.
    // Otherwise the starting five is the auto-sort below. A rotation can hold
    // a two-way player, and can put a player at a slot outside his listed
    // positions — both are the team's call in 2K, so both are shown as set.
    const rotationPool = augmented.filter(a => a.SLUG && !a._erc && (a._type === 'player' || a._type === 'two-way'));
    // The auto five skips anyone Out; a saved rotation is the team's call.
    const healthy = starterPool.filter(a => !isInjuredOut(a._injury));
    const fromRotation = rotationFive(rotationPool, rotation, healthy);
    const useRotation = !!fromRotation;
    const five = fromRotation || computeStartingFive(healthy);
    const started = new Set(five.filter(Boolean));

    const starterRows = five.map((p, i) => {
      const slot = DEPTH_SLOTS[i];
      if (p) return { ...p, _slot: slot, _group: 'starters' };
      return {
        SLUG: '', OVR: '', _name: `No eligible ${slot}`, _pos: '—', _posList: [],
        _age: '', _type: 'player', _slot: slot, _group: 'starters', _emptySlot: true,
        _cap_holds: {}, _salaries: {}, _badges: [], _photo: '', _notes: '',
      };
    });
    // The bench is by OVR, not the rotation's 6th–15th: a hurt player left out
    // of the rotation would otherwise sink below the deep bench.
    const bench = starterPool.filter(a => !started.has(a)).sort(byOvrDesc)
      .map(a => ({ ...a, _group: 'bench' }));
    const rest = augmented.filter(a => (a._type !== 'player' || a._erc) && !started.has(a))
      .sort((a, b) => (typeOrder[a._type] ?? 4) - (typeOrder[b._type] ?? 4) || byOvrDesc(a, b))
      .map(a => ({ ...a, _group: a._type }));

    sorted = [...starterRows, ...bench, ...rest];
    GROUP_LABELS = {
      starters: useRotation ? 'Starters · Team Rotation' : 'Starters', bench: 'Bench',
      'two-way': 'Two-Way Contracts', 'draft-rights': 'Draft Rights', dead: 'Dead Cap',
    };
  } else {
    // Rows stay the original objects here — what-if's rowActions is handed them.
    sorted = [...augmented]
      .sort((a, b) => (typeOrder[a._type] ?? 4) - (typeOrder[b._type] ?? 4) || byOvrDesc(a, b));
    GROUP_LABELS = { 'two-way': 'Two-Way Contracts', 'draft-rights': 'Draft Rights', dead: 'Dead Cap' };
  }
  const groupOf = row => (mode === 'depth' ? row._group : row._type);

  const table = document.createElement('table');
  table.classList.add(`roster-mode-${mode}`);
  const thead = table.createTHead();
  const hr = thead.insertRow();
  cols.forEach(col => {
    const th = document.createElement('th');
    th.textContent = col.label;
    if (col.cls?.includes('right')) th.classList.add('right');
    if (col.cls?.includes('center')) th.classList.add('center');
    if (col.full) attachTooltip(th, col.full);
    hr.appendChild(th);
  });
  // An `inline` rowActions draws into the name cell instead of a trailing
  // column, so it is on screen without scrolling past every salary year.
  const actionsCol = rowActions && !rowActions.inline;
  if (actionsCol) hr.appendChild(document.createElement('th'));

  const tbody = table.createTBody();
  let lastGroup = null;

  sorted.forEach(row => {
    const group = groupOf(row);
    if (group !== lastGroup && GROUP_LABELS[group]) {
      const sep = tbody.insertRow();
      sep.className = 'subheader';
      const td = sep.insertCell();
      td.colSpan = cols.length + (actionsCol ? 1 : 0);
      td.textContent = GROUP_LABELS[group];
      lastGroup = group;
    } else if (group !== lastGroup) {
      lastGroup = group;
    }

    const tr = tbody.insertRow();
    if (row._type === 'two-way')      tr.className = 'row-twoway';
    if (row._type === 'draft-rights') tr.className = 'row-draft-rights';
    if (row._type === 'dead')         tr.className = 'row-dead';
    if (row._erc)                     tr.className = 'row-erc';
    if (row._emptySlot)               tr.className = 'row-empty-slot';

    const capMap = parseCapHolds(row._cap_holds);

    cols.forEach(col => {
      const td = tr.insertCell();
      col.cls?.split(' ').forEach(c => c && td.classList.add(c));

      if (col.key === '_slot') {
        td.textContent = row._slot || '';
      } else if (col.key === '_statLine') {
        const sl = row._statLine;
        if (row._emptySlot) {
          td.textContent = '';
        } else if (!sl) {
          td.textContent = '—';
          td.classList.add('muted');
        } else {
          const line = document.createElement('span');
          line.className = 'stat-line';
          STAT_LINE.forEach(({ key, label }) => {
            const item = document.createElement('span');
            item.className = 'stat-line-item' + (key === 'gmsc' ? ' stat-line-gmsc' : '');
            const v = document.createElement('span');
            v.className = 'stat-line-val';
            v.textContent = sl[key].toFixed(1);
            const l = document.createElement('span');
            l.className = 'stat-line-lbl';
            l.textContent = label;
            item.append(v, l);
            line.appendChild(item);
          });
          // A line from an earlier season is labelled, so it isn't read as this year's.
          if (sl.season && sl.season !== curYr) {
            const tag = document.createElement('span');
            tag.className = 'stat-line-season';
            tag.textContent = sl.season;
            line.appendChild(tag);
          }
          td.appendChild(line);
          attachTooltip(td, `${sl.season} · ${sl.g} G`);
        }
      } else if (col.key === '_contract') {
        td.textContent = row._emptySlot ? ''
          : dealText(row, curYr);
      } else if (row._emptySlot) {
        td.textContent = col.key === '_name' ? row._name : '';
      } else if (col.key === '_name') {
        const cell = document.createElement('span');
        cell.className = 'roster-name-cell';

        const topRow = document.createElement('span');
        topRow.className = 'roster-name-top';

        if (rowActions?.inline) {
          const slot = document.createElement('span');
          rowActions(row, slot, capMap);
          if (slot.childNodes.length) topRow.appendChild(slot);
        }

        const avatar = document.createElement('span');
        avatar.className = 'roster-avatar';
        if (row._photo) {
          const img = document.createElement('img');
          img.src = row._photo;
          img.alt = '';
          img.loading = 'lazy';
          img.onerror = () => { avatar.classList.add('roster-avatar-empty', 'ui-icon--person'); img.remove(); };
          avatar.appendChild(img);
        } else {
          avatar.classList.add('roster-avatar-empty', 'ui-icon--person');
        }
        topRow.appendChild(avatar);

        if (row.SLUG && !row.SLUG.startsWith(WHATIF_CUSTOM_PREFIX)) {
          const a = document.createElement('a');
          a.href = `/players/?p=${row.SLUG}`;
          a.textContent = row._name;
          topRow.appendChild(a);
        } else {
          topRow.appendChild(document.createTextNode(row._name));
        }

        if (row._badges && row._badges.length) {
          const badgeGroup = document.createElement('span');
          badgeGroup.className = 'attr-badges';
          row._badges.forEach(b => {
            const badge = document.createElement('span');
            badge.className = 'attr-badge' + (b.elite ? ' attr-badge-elite' : '');
            badge.textContent = b.label;
            attachTooltip(badge, `${b.full} (${Math.round(b.value)})`);
            badgeGroup.appendChild(badge);
          });
          topRow.appendChild(badgeGroup);
        }

        if (row._stash) {
          const tag = document.createElement('span');
          tag.className = 'ui-badge stash-tag';
          tag.textContent = `Stashed · § ${row._stash.basis}`;
          attachTooltip(tag, (row._stash.basis === '7.4' ? 'Overseas contract' : 'Not in 2K, sitting out')
            + (row._stash.note ? ` — ${row._stash.note}` : '') + (row._stash.date ? ` (${row._stash.date})` : ''));
          topRow.appendChild(tag);
        }

        if (row._type === 'two-way' && row.SLUG) topRow.appendChild(twoWayGamesBadge(row.SLUG));

        if (row._injury) topRow.appendChild(injuryBadge(row._injury, 'roster-injury'));

        cell.appendChild(topRow);

        // Overview on a phone: the other columns don't fit, so the row reads
        // as two lines under the name instead: position, OVR and age, then
        // the contract and the per-game line. Hidden above 640px, where the
        // columns show.
        if (mode === 'depth' && row.SLUG) {
          const sub = document.createElement('span');
          sub.className = 'roster-sub';
          const ovr = parseFloat(row.OVR);
          const facts = document.createElement('span');
          facts.className = 'roster-sub-facts';
          facts.textContent = [row._pos !== '—' ? row._pos : '', isNaN(ovr) ? '' : `${ovr} OVR`, row._age ? `${row._age} yrs` : '']
            .filter(Boolean).join(' · ');
          const deal = document.createElement('span');
          deal.className = 'roster-sub-deal';
          const sl = row._statLine;
          deal.textContent = [dealText(row, curYr),
            sl ? `${sl.pts.toFixed(1)} pts · ${sl.reb.toFixed(1)} reb · ${sl.ast.toFixed(1)} ast` : '']
            .filter(Boolean).join(' · ');
          sub.append(facts, deal);
          cell.appendChild(sub);
        }

        td.appendChild(cell);
        if (row._notes) {
          const pip = document.createElement('span');
          pip.className = 'player-note';
          pip.innerHTML = '<svg width="9" height="11" viewBox="0 0 9 11" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="0.5" y="0.5" width="8" height="10" rx="1" stroke="currentColor"/><line x1="2" y1="3.5" x2="7" y2="3.5" stroke="currentColor"/><line x1="2" y1="5.5" x2="7" y2="5.5" stroke="currentColor"/><line x1="2" y1="7.5" x2="5" y2="7.5" stroke="currentColor"/></svg>';
          attachTooltip(pip, row._notes);
          topRow.appendChild(pip);
        }
      } else if (col.key === 'OVR') {
        const n = parseFloat(row.OVR);
        td.textContent = isNaN(n) ? '—' : String(n);
        if (!isNaN(n)) {
          const t = Math.min(1, Math.max(0, (n - ovrMin) / (ovrMax - ovrMin)));
          td.classList.add('ui-heat');
          td.style.setProperty('--heat', t.toFixed(3));
          if (row.SLUG && window.RatingsPopup) {
            RatingsPopup.attach(td, row.SLUG, { name: row._name });
          }
        }
      } else if (col.key.startsWith('_attr_')) {
        const v = row[col.key];
        if (v == null) {
          td.textContent = '—';
        } else {
          td.textContent = String(v);
          const t = Math.min(1, Math.max(0, (v - RATING_HEAT_MIN) / (RATING_HEAT_MAX - RATING_HEAT_MIN)));
          td.classList.add('ui-heat');
          td.style.setProperty('--heat', t.toFixed(3));
        }
      } else if (col.key.startsWith('_s_')) {
        const k = col.key.slice(3);
        const capType = capMap[k];
        if (capType === 'NON_GTD' && row[col.key]) {
          const tipText = buildNonGtdTip(k, row._guaranteed, row._guarantee_dates, row._guarantee_schedule);
          const wrap = document.createElement('span');
          wrap.className = 'sal-tip';
          wrap.textContent = formatSalary(row[col.key]);
          attachTooltip(wrap, tipText);
          td.appendChild(wrap);
        } else {
          td.textContent = formatSalary(row[col.key]);
        }
        if (capType && CAP_HOLD_CSS[capType]) td.classList.add(CAP_HOLD_CSS[capType]);
        const bird = (capType === 'UFA' || capType === 'RFA') && row[col.key]
          && BIRD_RIGHTS[row.SLUG]?.holds?.[k];
        if (bird) {
          td.dataset.bird = birdLabel(bird);
          attachTooltip(td, birdTip(bird, k));
        }
      } else {
        td.textContent = row[col.key] ?? '—';
      }
    });

    if (actionsCol) {
      const actionsTd = tr.insertCell();
      actionsTd.className = 'whatif-actions-cell';
      rowActions(row, actionsTd, capMap);
    }
  });

  // ── Salary tfoot ─────────────────────────────────────────────────────────────
  if (mode === 'contracts' && salaryKeys.length) {
    const BUCKET_ORDER = ['Guaranteed', 'Player Option', 'Team Option', 'Non-Guaranteed', 'Two-Way', 'Dead Cap', 'UFA Hold', 'RFA Hold', 'Draft Pick Hold'];
    const HOLD_BUCKETS = ['UFA Hold', 'RFA Hold', 'Draft Pick Hold'];
    const nonSalCols = cols.length - salaryKeys.length;

    // per-year per-bucket totals
    const totals = {};
    BUCKET_ORDER.forEach(b => { totals[b] = {}; salaryKeys.forEach(k => { totals[b][k] = { amt: 0, count: 0 }; }); });
    const grandTotals = {};
    // Apron/hard-cap comparisons exclude UFA/RFA and draft pick holds (§ 1.3/1.4) — same
    // convention as computeMleType/computeCapSummary; the plain Salary Cap row
    // below still uses the hold-inclusive grandTotals.
    const grandTotalsExHolds = {};
    salaryKeys.forEach(k => { grandTotals[k] = 0; grandTotalsExHolds[k] = 0; });

    augmented.forEach(a => {
      const capMap = parseCapHolds(a._cap_holds);
      salaryKeys.forEach(k => {
        const amt = parseSalaryNum(a._salaries[k]);
        if (!amt) return;
        const holdType = capMap[k];
        let bucket;
        if (a._type === 'dead')              bucket = 'Dead Cap';
        else if (a._type === 'two-way')      bucket = 'Two-Way';
        else if (a._type === 'draft-rights') bucket = 'Draft Pick Hold';
        else if (holdType === 'PLAYER_OPT')  bucket = 'Player Option';
        else if (holdType === 'TEAM_OPT')    bucket = 'Team Option';
        else if (holdType === 'NON_GTD')     bucket = 'Non-Guaranteed';
        else if (holdType === 'UFA')         bucket = 'UFA Hold';
        else if (holdType === 'RFA')         bucket = 'RFA Hold';
        else                                 bucket = 'Guaranteed';
        totals[bucket][k].amt += amt;
        totals[bucket][k].count += 1;
        grandTotals[k] += amt;
        if (!HOLD_BUCKETS.includes(bucket)) grandTotalsExHolds[k] += amt;
      });
    });

    const anyData = salaryKeys.some(k => grandTotals[k] > 0);
    if (anyData) {
      const tfoot = table.createTFoot();

      function tfRow(cls) {
        const tr = tfoot.insertRow();
        if (cls) tr.className = cls;
        return tr;
      }
      function tfCell(tr, text, cls, colspan) {
        const td = tr.insertCell();
        td.textContent = text;
        if (cls) td.className = cls;
        if (colspan) td.colSpan = colspan;
        return td;
      }

      // bucket rows
      BUCKET_ORDER.forEach(name => {
        const hasAny = salaryKeys.some(k => totals[name][k].count > 0);
        if (!hasAny) return;
        const tr = tfRow('tfoot-bucket');
        const labelTd = tfCell(tr, name, 'tfoot-label', nonSalCols);
        if (name === 'Guaranteed') {
          const badge = document.createElement('span');
          badge.className = 'badge';
          badge.textContent = 'ⓘ';
          attachTooltip(badge, 'Salary with no player/team option, non-guaranteed flag, or free-agent hold — owed regardless of roster moves.');
          labelTd.appendChild(badge);
        }
        salaryKeys.forEach(k => {
          const { amt, count } = totals[name][k];
          const td = tfCell(tr, amt ? formatSalary(amt) : '—', 'right');
          if (count) {
            const sup = document.createElement('sup');
            sup.textContent = count;
            sup.style.cssText = 'color:var(--border);font-size:var(--text-xs);margin-left:2px';
            td.appendChild(sup);
          }
        });
      });

      // total row
      const totalTr = tfRow('tfoot-divider tfoot-total');
      tfCell(totalTr, 'Total', 'tfoot-label', nonSalCols);
      salaryKeys.forEach(k => tfCell(totalTr, grandTotals[k] ? formatSalary(grandTotals[k]) : '—', 'right'));

      // cap level rows
      if (capLevels) {
        const capDefs = [
          { label: 'Salary Cap', key: 'cap',      exHolds: false },
          { label: '1st Apron',  key: 'apron1',   exHolds: true },
          { label: '2nd Apron',  key: 'apron2',   exHolds: true },
          { label: 'Hard Cap',   key: 'hard_cap', exHolds: true },
        ];
        capDefs.forEach(({ label, key, exHolds }) => {
          const hasCap = salaryKeys.some(k => capLevels[k]?.[key]);
          if (!hasCap) return;
          const totalsForRow = exHolds ? grandTotalsExHolds : grandTotals;
          const tr = tfRow('tfoot-cap');
          tfCell(tr, label, 'tfoot-label', nonSalCols);
          salaryKeys.forEach(k => {
            let val = capLevels[k]?.[key];
            // A team locked at an apron (§ 1.4) has that apron as its hard
            // cap, not the league-wide figure (§ 1.3: the lower of the two).
            const lock = key === 'hard_cap' && seasonStates[k]?.hard_cap;
            const lockVal = lock && capLevels[k]?.[lock === 'second_apron' ? 'apron2' : 'apron1'];
            if (lockVal && (!val || lockVal < val)) val = lockVal;
            if (!val) { tfCell(tr, '—', 'right'); return; }
            const diff = totalsForRow[k] - val;
            const over = diff > 0;
            if (over) tr.classList.add('over'); else tr.classList.add('under');
            const td = tfCell(tr, formatSalary(val), 'right');
            const diffSpan = document.createElement('span');
            diffSpan.className = 'tfoot-diff';
            diffSpan.style.cssText = 'display:block;font-size:var(--text-xs);margin-top:0.1rem';
            diffSpan.textContent = over
              ? `+${formatSalary(diff)}`
              : `-${formatSalary(Math.abs(diff))}`;
            td.appendChild(diffSpan);
          });
        });
      }

      // per-season hard-cap status row
      const anyHardCap = salaryKeys.some(k => seasonStates[k]?.hard_cap);
      if (anyHardCap) {
        const tr = tfRow('tfoot-cap tfoot-hardcap');
        tfCell(tr, 'Hard-Capped', 'tfoot-label', nonSalCols);
        salaryKeys.forEach(k => {
          const hc = seasonStates[k]?.hard_cap;
          if (!hc) { tfCell(tr, '—', 'right'); return; }
          const td = tr.insertCell();
          td.className = 'right';
          const chip = document.createElement('span');
          chip.className = 'hardcap-chip' + (hc === 'second_apron' ? ' apron2' : '');
          chip.textContent = hc === 'second_apron' ? '2nd Apron' : '1st Apron';
          const reason = seasonStates[k]?.hard_cap_reason;
          if (reason) attachTooltip(chip, reason);
          td.appendChild(chip);
        });
      }
    }
  }

  const allCapTypes = new Set();
  augmented.forEach(a => {
    Object.values(parseCapHolds(a._cap_holds || '')).forEach(t => allCapTypes.add(t));
  });
  const hasCapData = mode === 'contracts' && augmented.some(a => Object.keys(a._cap_holds || {}).length > 0);
  if (!hasCapData && !hasAnyBadges) return table;

  const wrap = document.createElement('div');
  wrap.appendChild(table);

  if (hasCapData) {
    const legend = document.createElement('div');
    legend.className = 'cap-legend';
    ['PLAYER_OPT', 'TEAM_OPT', 'UFA', 'RFA', 'NON_GTD'].forEach(type => {
      if (!allCapTypes.has(type)) return;
      const item = document.createElement('span');
      item.className = 'cap-legend-item';
      const swatch = document.createElement('span');
      swatch.className = 'cap-swatch';
      swatch.style.background = SWATCH_COLORS[type];
      item.appendChild(swatch);
      item.appendChild(document.createTextNode(CAP_HOLD_LABELS[type]));
      legend.appendChild(item);
    });
    markTerms(legend, '.cap-legend-item');
    if (table.querySelector('td[data-bird]')) {
      const note = document.createElement('span');
      note.className = 'attr-legend-note';
      note.textContent = 'Under a hold: Bird rights (§ 3.8). ? = estimated; tap for why';
      legend.appendChild(note);
    }
    wrap.appendChild(legend);
  }

  if (hasAnyBadges) {
    const attrLegend = document.createElement('div');
    attrLegend.className = 'cap-legend attr-legend';
    ATTR_BADGE_GROUPS.forEach(group => {
      const item = document.createElement('span');
      item.className = 'cap-legend-item';
      const badge = document.createElement('span');
      badge.className = 'attr-badge attr-badge-legend';
      badge.textContent = group.label;
      item.appendChild(badge);
      item.appendChild(document.createTextNode(group.full));
      attrLegend.appendChild(item);
    });
    const note = document.createElement('span');
    note.className = 'attr-legend-note';
    note.textContent = 'top 10% of rostered players in that category, league-wide (outlined = top 5%)';
    attrLegend.appendChild(note);
    wrap.appendChild(attrLegend);
  }

  return wrap;
}

// Cache of resolved "{date}: {description}" strings for GET /api/transactions/{id},
// keyed by txn id, shared across every picks table on the page.
const _txnDescCache = new Map();
async function _fetchTxnDesc(id) {
  if (_txnDescCache.has(id)) return _txnDescCache.get(id);
  _txnDescCache.set(id, null);
  try {
    const res = await fetch(`/api/transactions/${id}`);
    if (!res.ok) throw new Error(`${res.status}`);
    const data = await res.json();
    _txnDescCache.set(id, `${data.date}: ${data.description}`);
  } catch {
    // leave cached as null (not found / not yet backfilled) — tooltip falls back
  }
}

// Contingent picks (protected/swap/binary chain) carry a `leaves` array from
// GET /api/picks describing every possible final owner, each optionally tagged
// with the real trade(s) that created that leg. Builds the tooltip text for
// the pick's Team cell so "Owner TBD" isn't a dead end for the reader.
function buildLeavesTooltip(p) {
  const uniq = [];
  const seen = new Set();
  (p.leaves || []).forEach(l => (l.txn_ids || []).forEach(t => {
    if (!seen.has(t.id)) { seen.add(t.id); uniq.push(t); }
  }));
  uniq.sort((a, b) => a.date.localeCompare(b.date));
  const body = uniq.length
    ? uniq.map(t => _txnDescCache.get(t.id) || `${t.date}: (loading…)`).join('\n\n')
    : 'Originating trade(s) not yet linked.';
  const rnd = p.round === 1 ? '1st' : '2nd';
  const header = p._groupOrigs && p._groupOrigs.length > 1
    ? `One ${rnd} conveys here — originally ${p._groupOrigs.join('/')}'s own pick, exact origin TBD.\n\n`
    : '';
  return header + body;
}

// A swap group / binary chain spans N distinct real picks (one per member
// team). In every case checked live (2026-07-19 audit: 0 of 19 groups), a team
// occupies at most one leaf of the shared `leaves` list, so it ends up with
// exactly one of the N — showing all N as separate rows on one team's page
// overstates that team's haul, hence the collapse below. But the model does
// NOT guarantee that (a swap priority list or nested leaf could in principle
// assign the same team twice), so this checks actual leaf occupancy per group
// rather than assuming it: only collapses down to `myCount` rows when this
// team's own leaf count for the group is <= 1. If a team ever does occupy 2+
// leaves of the same group, this leaves all N member rows un-collapsed rather
// than guessing which ones to hide — never drop a real claim to keep the
// display tidy.
function dedupeByGroup(rows, teamAbbr) {
  const groups = new Map();
  const out = [];
  rows.forEach(p => {
    if (!p.group_id) { out.push(p); return; }
    if (!groups.has(p.group_id)) groups.set(p.group_id, []);
    groups.get(p.group_id).push(p);
  });
  groups.forEach(members => {
    const leaves = members[0].leaves || [];
    const myLeafCount = leaves.filter(l => l.team === teamAbbr).length;
    if (myLeafCount > 1) {
      out.push(...members);   // ambiguous which of the N is "ours" -- show them all
      return;
    }
    const rep = members.find(p => p.orig === teamAbbr) || members[0];
    rep._groupOrigs = [...new Set(members.map(p => p.orig))].sort();
    out.push(rep);
  });
  return out;
}

// The flat `swap_owner` field is just "the other pick's ORIG team" for a
// 2-member swap group — accurate but reads like that team holds a right
// over THIS pick, when the real right-holder is whoever's first in the
// group's priority order (often a third team, e.g. BOS holding the swap
// right over OKC's and DEN's own picks — `swap_owner: DEN` on OKC's own row
// badly misreads as "DEN has swap rights"). `leaves` already carries the
// real, self-describing priority order ("swap priority (better pick)" /
// "(worse pick)"), so build the column from that instead of the raw field.
function formatSwapLeaves(p) {
  const swapLeaves = (p.leaves || []).filter(l => (l.description || '').startsWith('swap priority'));
  if (!swapLeaves.length) return '';
  return swapLeaves.map(l => {
    const m = l.description.match(/\(([^)]+)\)/);
    const label = m ? m[1].replace(/ pick$/, '') : '';
    return label ? `${l.team} (${label})` : l.team;
  }).join(' · ');
}

// The flat `protected` column only ever holds a single from-1 threshold — a
// multi-team band split (e.g. the pick conveys to one team across positions
// 31-50 and a different team across 51-60) has no single number to put there,
// so `p.protected` comes back null even though the pick is very much
// protected. Fall back to the real per-band leaves so that case isn't just
// blank (mirrors formatSwapLeaves' approach for the Swap column).
function formatProtectedLeaves(p) {
  const protLeaves = (p.leaves || []).filter(l => (l.description || '').startsWith('protected band'));
  if (!protLeaves.length) return '';
  return protLeaves.map(l => {
    const m = l.description.match(/protected band (\d+-\d+)/);
    return m ? `${l.team} (${m[1]})` : l.team;
  }).join(' · ');
}

// Historical NOTES rows in the flat CSV predate the conveyance model and
// carry a leftover one-word marker ("protected") or a stale
// "conditional: X/Y" string for picks that have since been fully modeled as
// real structure (`leaves` non-empty) — now redundant with, and sometimes
// flatly contradicted by, the Protection/Swap columns (e.g. a `swap`-type
// pick whose NOTES still says "protected"). Only suppress those two known
// stale shapes, and only once the pick actually has modeled structure to
// stand in for them — anything else in NOTES (genuine prose, a real
// unmigrated pick with no structure yet) is left exactly as-is.
function cleanNotes(p) {
  const notes = (p.notes || '').trim();
  const hasStructure = (p.leaves || []).length > 0;
  if (hasStructure && (notes === 'protected' || /^conditional:/i.test(notes))) return '';
  return notes;
}

// Identity vs. ownership are two different facts about a pick and used to be
// crammed into one "Team" cell with kind-dependent formatting ("from DET",
// "DET | OKC | BKN", "DET → DET | OKC | BKN", ...) — every prior fix in this
// area (the arrow-prefix hack, `_groupOrigs`) was patching that same
// conflation one shape at a time. Split into two columns instead: **Orig**
// (whose draft slot this is — immutable, never changes; same name as the
// picks-edit grid's read-only "Orig" column a few hundred lines down, and
// the `orig` field itself — don't reintroduce a second name for this) and
// **Owner** (who currently has a real claim on it — can be contingent).
// Every kind reads from the same two functions; only `legacy` overrides
// Owner, to flag that its nominal owner isn't fully trusted (see below).
//
// A swap/binary-chain group can collapse two or more PHYSICALLY DISTINCT
// picks (e.g. DEN's own natural 1st and OKC's own natural 1st) into one
// displayed row (dedupeByGroup, above) — `_groupOrigs` (set only when a group
// was actually collapsed) carries the ORIGINAL orig team(s) for that case;
// a single-pick row just uses its own `orig`.
function origCell(p, teamAbbr) {
  if (p._groupOrigs && p._groupOrigs.length > 1) return p._groupOrigs.join('/');
  return p.orig === teamAbbr ? 'Own' : p.orig;
}

function ownerCell(p) {
  return p.owner === '?' ? '?' : p.owner.split('|').join(' | ');
}

// A pick's Pick / Held by text with each team as its small logo and
// abbreviation, the way the schedule draws an opponent. "Own" gets this
// team's logo; separators ("/", "|") read as "or".
function teamMarks(text, p, teamAbbr) {
  const frag = document.createDocumentFragment();
  const mark = t => {
    const s = document.createElement('span');
    s.className = 'pick-tm';
    const img = document.createElement('img');
    img.src = `/logos/sm/logo-${t.toLowerCase()}.webp`; img.alt = ''; img.loading = 'lazy';
    img.onerror = () => { img.style.visibility = 'hidden'; };
    s.appendChild(img);
    return s;
  };
  if (text === 'Own') {
    const s = mark(teamAbbr); s.appendChild(document.createTextNode('Own')); frag.appendChild(s);
    return frag;
  }
  // "or" travels with the team after it, so a wrapped chain reads
  // "MIL / or ORL / or WAS" rather than leaving "or" at the end of a line.
  let or = false;
  String(text).split(/(\b[A-Z]{3}\b)/).forEach(part => {
    if (TEAMS[part]) {
      // Nickname where there's room, abbreviation on phones (as the schedule).
      const s = mark(part);
      const full = document.createElement('span'); full.className = 'sched-full'; full.textContent = teamNick(part);
      const ab = document.createElement('span'); ab.className = 'sched-abbr'; ab.textContent = part;
      s.append(full, ab);
      if (or) { const o = document.createElement('span'); o.className = 'pick-or'; o.textContent = 'or'; s.prepend(o); or = false; }
      frag.appendChild(s);
    } else if (part.trim() === '|' || part.trim() === '/') or = true;
    else if (part.trim()) frag.appendChild(document.createTextNode(part));
  });
  return frag;
}

const PICK_KIND_DISPLAY = {
  own:       { cls: 'picks-own' },
  uncertain: { cls: 'picks-uncertain' },
  acquired:  { cls: 'picks-acquired' },
  traded:    { cls: 'picks-traded' },
  // A `legacy` pick is a real historical deal too tangled to model
  // structurally — its flat owner/orig look exactly like a plain settled
  // pick (single team, nothing flagged), but the real terms live only in
  // its notes prose and can name entirely different teams (e.g. OKC's own
  // 2027 1st shows owner "OKC" while its notes say Phoenix and the Clippers
  // are the real parties). Without a distinct marker this silently renders as
  // a confident, trustworthy owner — same failure shape the Swap-column fix
  // addressed, just for a different node type.
  legacy:    { cls: 'picks-legacy',   ownerCell: p => `${p.owner} · unmodeled` },
};

function buildPicksTable(picks, teamAbbr, allPicks = []) {
  // Once a pick is used, it's a historical fact that belongs in Draft
  // History, not this panel — this panel is only future picks still up in
  // the air (no player attached yet).
  const notDrafted = p => !p.player;
  // A pick whose owner/leaves look like a plain settled fact can still carry
  // a real contingent claim for THIS team via `ladder_fallback_of` — server
  // now includes such picks in this team's list (2026-07-23 fix), but the
  // `owner` field itself is untouched (still names the actual current
  // holder, e.g. "OKC"), so without this check it would wrongly land in the
  // confident "Acquired" bucket below instead of "Uncertain owner".
  const isFallbackClaim = p => !!(p.ladder_fallback_of && p.ladder_fallback_of.to === teamAbbr);
  const isTBD      = p => p.owner === '?' || p.owner.includes('|') || isFallbackClaim(p);
  const isLegacy   = p => !!p.legacy;

  const tag = (arr, kind) => arr.map(p => ({ ...p, _kind: kind }));
  const legacy    = tag(picks.filter(p => notDrafted(p) && isLegacy(p)
                        && (p.orig === teamAbbr || p.owner === teamAbbr)), 'legacy');
  const own       = tag(picks.filter(p => notDrafted(p) && !isLegacy(p) && p.orig === teamAbbr && p.owner === teamAbbr), 'own');
  const uncertain = tag(dedupeByGroup(picks.filter(p => notDrafted(p) && !isLegacy(p) && isTBD(p)), teamAbbr), 'uncertain');
  const acquired  = tag(picks.filter(p => notDrafted(p) && !isLegacy(p) && p.orig !== teamAbbr && !isTBD(p)), 'acquired');
  // Traded-away picks aren't picks this team has — kept out of the merged,
  // sorted "picks I hold" list below and shown as its own section instead.
  const legacyTraded = tag(allPicks.filter(p => notDrafted(p) && isLegacy(p)
                           && p.orig === teamAbbr && p.owner !== teamAbbr), 'legacy');
  // Traded away = this team's own slot, missing from this team's list. A
  // contingent pick it has no stake in (owner "PHX|LAC|DET|GSW") counts too;
  // filtering on a single settled owner hid OKC's whole 2027 draft.
  const held = new Set(picks.map(p => `${p.year}:${p.round}:${p.orig}`));
  const traded    = [
                       ...tag(allPicks.filter(p => notDrafted(p) && !isLegacy(p)
                             && p.orig === teamAbbr && p.owner !== teamAbbr
                             && !held.has(`${p.year}:${p.round}:${p.orig}`)), 'traded'),
                       ...legacyTraded,
                     ].sort((a, b) => a.year - b.year || a.round - b.round);

  const rows = [...own, ...uncertain, ...legacy, ...acquired]
    .sort((a, b) => a.year - b.year || a.round - b.round);

  if (!rows.length && !traded.length) return null;

  const stepienLocked = typeof computeStepienLocked === 'function'
    ? computeStepienLocked(picks, allPicks, teamAbbr) : new Set();

  // Year and round lead each row and are what a reader scans for, so the
  // year is printed once per group (with a rule above it) and the round is a
  // pill. Protection / Swap / Frozen / Notes are hidden when no row has one.
  const frozenLabel = p => p.legacy ? 'LEGACY' : (p.frozen ? 'FROZEN'
    : (p._kind !== 'traded' && stepienLocked.has(`${p.round}:${p.year}:${p.orig}`) ? 'STEPIEN' : ''));
  const COLS = [
    { key: 'year',   label: 'Year',       cls: 'pick-year' },
    { key: 'round',  label: 'Round',      cls: 'pick-rnd' },
    { key: 'orig',   label: 'Pick',       cls: 'pick-team', value: p => origCell(p, teamAbbr) },
    { key: 'owner',  label: 'Held by',    cls: 'pick-team', value: p => (PICK_KIND_DISPLAY[p._kind].ownerCell || ownerCell)(p) },
    { key: 'prot',   label: 'Protection', cls: 'muted', optional: true,
      value: p => p.protected != null ? `Top-${p.protected}` : formatProtectedLeaves(p) },
    { key: 'swap',   label: 'Swap',       cls: 'muted', optional: true, value: p => formatSwapLeaves(p) },
    { key: 'frozen', label: 'Restriction', cls: 'pick-frozen', optional: true, value: frozenLabel },
    { key: 'notes',  label: 'Notes',      cls: 'muted', optional: true, value: p => cleanNotes(p) },
  ];
  const shown = [...rows, ...traded];
  const cols = COLS.filter(c => !c.optional || shown.some(p => c.value(p)));

  const table = document.createElement('table');
  table.className = 'picks-table';
  const thead = table.createTHead();
  const hr = thead.insertRow();
  cols.forEach(col => {
    const th = document.createElement('th');
    th.textContent = col.label;
    if (col.key === 'frozen') th.className = 'pick-frozen';
    hr.appendChild(th);
  });

  const tbody = table.createTBody();

  let lastYear = null;
  const renderRow = p => {
    const { cls } = PICK_KIND_DISPLAY[p._kind];
    const tr = tbody.insertRow();
    if (cls) tr.className = cls;
    const newYear = p.year !== lastYear;
    if (newYear && lastYear !== null) tr.classList.add('pick-year-start');
    lastYear = p.year;

    const td = {};
    cols.forEach(col => {
      const cell = tr.insertCell();
      col.cls.split(' ').forEach(c => c && cell.classList.add(c));
      cell.classList.add('pick-c-' + col.key);
      // A phone lays each pick out as a block and labels each part (CSS).
      cell.dataset.label = col.label;
      td[col.key] = cell;
      if (col.key === 'year') {
        cell.textContent = newYear ? String(p.year) : '';
        // A phone shows the year on every pick, since each is its own block.
        cell.dataset.year = p.year;
      } else if (col.key === 'round') {
        const pill = document.createElement('span');
        pill.className = 'ui-badge pick-round' + (p.round === 1 ? ' ui-badge--accent' : '');
        pill.textContent = p.round === 1 ? '1st' : '2nd';
        cell.appendChild(pill);
        cell.appendChild(pickHistoryButton(p));
        if (canStartTrade() && p._kind !== 'traded' && !p.frozen && !p.legacy) {
          cell.appendChild(tradeButton(`${teamAbbr}|${p.year}|${p.round}|${p.orig}`,
            `${teamAbbr}'s ${p.year} ${p.round === 1 ? '1st' : '2nd'}${p.orig === teamAbbr ? '' : ` (${p.orig} pick)`}`));
        }
      } else if (col.key === 'orig' || col.key === 'owner') {
        cell.appendChild(teamMarks(col.value(p), p, teamAbbr));
      } else if (col.key === 'frozen') {
        const kind = col.value(p);
        if (kind) {
          // Stepien: a quiet lock, not an alarm. The pick is fine; it just
          // can't be traded right now (§ 7.2, the tooltip says why).
          const b = document.createElement('span');
          b.className = 'ui-badge pick-flag ' + (kind === 'STEPIEN' ? 'pick-flag-lock' : 'pick-flag-bad');
          if (kind === 'STEPIEN') {
            const i = document.createElement('span');
            i.className = 'ui-icon ui-icon--lock'; i.setAttribute('aria-hidden', 'true');
            b.append(i, document.createTextNode('Stepien'));
          } else {
            b.textContent = kind === 'FROZEN' ? 'Frozen' : 'Legacy';
          }
          cell.appendChild(b);
        }
      } else {
        cell.textContent = col.value(p);
      }
    });
    // A `legacy` pick is ALWAYS frozen from re-trade by design (until someone
    // manually converts its notes into real structure) regardless of the
    // flat FROZEN column, which was never set for it — so this can't just
    // reuse the `p.frozen` check above.
    const frozenTd = td.frozen;
    const kind = frozenLabel(p);
    if (frozenTd && kind === 'LEGACY') {
      attachTooltip(frozenTd, 'This pick predates the site\'s conveyance model and '
        + 'isn’t tracked automatically — the real terms are whatever Notes says. '
        + 'Frozen from re-trade until manually converted to real structure.');
    } else if (frozenTd && kind === 'FROZEN') {
      if (p.frozen_reason) attachTooltip(frozenTd, p.frozen_reason);
    } else if (frozenTd && kind === 'STEPIEN') {
      attachTooltip(frozenTd, `${teamAbbr}'s only first-round pick for ${p.year} — trading it away right `
        + 'now would leave a two-year gap with no first-round pick, violating the Stepien Rule (§ 7.2).');
    }
    if (p.leaves && p.leaves.length) {
      p.leaves.forEach(l => (l.txn_ids || []).forEach(t => _fetchTxnDesc(t.id)));
      attachTooltip(td.owner, () => buildLeavesTooltip(p));
    }
  };

  rows.forEach(renderRow);

  if (traded.length) {
    const sep = tbody.insertRow();
    sep.className = 'subheader';
    const td = sep.insertCell();
    td.colSpan = cols.length;
    td.textContent = 'Traded Away';
    lastYear = null;
    traded.forEach(renderRow);
  }

  const legend = document.createElement('div');
  legend.className = 'picks-legend';
  [
    ['Own',           null,               'var(--text-secondary)'],
    ['Acquired',      'picks-acquired',   'var(--link)'],
    ['Traded away',   'picks-traded',     'var(--text-muted)'],
    ['Uncertain owner', 'picks-uncertain', 'var(--warning)'],
    ['Legacy — unmodeled, see Notes', 'picks-legacy', 'var(--danger)'],
  ].forEach(([label, , color]) => {
    const item = document.createElement('span');
    item.className = 'picks-legend-item';
    const swatch = document.createElement('span');
    swatch.className = 'picks-swatch';
    swatch.style.background = color;
    item.appendChild(swatch);
    item.appendChild(document.createTextNode(label));
    legend.appendChild(item);
  });

  const wrap = document.createElement('div');
  wrap.appendChild(table);
  wrap.appendChild(legend);
  return wrap;
}

const SEASON_COLS = [
  { key: 'SEASON',         label: 'Season',  cls: 'bold',        sortField: 'SEASON',        defaultDir: -1 },
  { key: 'wl',             label: 'W–L',     cls: 'right',       sortField: 'PCT',           defaultDir: -1,
    display: r => `${r.W}–${r.L}` },
  { key: 'PCT',            label: 'W%',      cls: 'right muted', sortField: 'PCT',           defaultDir: -1,
    display: r => fmtPct(r.PCT) },
  { key: 'PPG',            label: 'PPG',     cls: 'right',       sortField: 'PPG',           defaultDir: -1,
    display: r => fmtNum1(r.PPG) },
  { key: 'OPPG',           label: 'OPPG',    cls: 'right',       sortField: 'OPPG',          defaultDir:  1,
    display: r => fmtNum1(r.OPPG) },
  { key: 'DIFF',           label: '+/−',     cls: 'right',       sortField: 'DIFF',          defaultDir: -1,
    display: r => fmtSigned(r.DIFF) },
  { key: 'SEED',           label: 'Seed',    cls: 'right',       sortField: 'SEED_NUM',      defaultDir:  1,
    display: r => r.SEED || '—' },
  // Per 100 possessions, from data/team-advanced.csv (joined in by
  // joinTeamAdvanced). Possessions are estimated; see stats_build/advanced.py.
  { key: 'PACE',           label: 'Pace',    cls: 'right muted', sortField: 'PACE',          defaultDir: -1,
    title: 'Possessions per 48 minutes (estimated)', display: r => fmtNum1(r.PACE) },
  { key: 'ORTG',           label: 'ORtg',    cls: 'right',       sortField: 'ORTG',          defaultDir: -1,
    title: 'Points scored per 100 possessions', display: r => fmtNum1(r.ORTG) },
  { key: 'DRTG',           label: 'DRtg',    cls: 'right',       sortField: 'DRTG',          defaultDir:  1,
    title: 'Points allowed per 100 possessions', display: r => fmtNum1(r.DRTG) },
  { key: 'NRTG',           label: 'Net',     cls: 'right',       sortField: 'NRTG',          defaultDir: -1,
    title: 'ORtg minus DRtg', display: r => r.NRTG === '' || r.NRTG == null ? '—' : fmtSigned(r.NRTG) },
  // Not per-possession ratings: points scored above what each opponent had
  // been allowing at the time, and held below what it had been scoring.
  { key: 'OFF_RTG',        label: 'Off +/−', cls: 'right',       sortField: 'OFF_RTG',       defaultDir: -1,
    title: 'Points a game above what each opponent had been allowing', display: r => fmtSigned(r.OFF_RTG, 2) },
  { key: 'DEF_RTG',        label: 'Def +/−', cls: 'right',       sortField: 'DEF_RTG',       defaultDir: -1,
    title: 'Points a game below what each opponent had been scoring', display: r => fmtSigned(r.DEF_RTG, 2) },
  { key: 'PLAYOFF_RESULT', label: 'Playoffs', cls: '',           sortField: 'PLAYOFF_RESULT', defaultDir: -1 },
];

const PLAYER_COLS = [
  { key: 'PLAYER',   label: 'Player',  cls: '',            sortField: 'PLAYER',   defaultDir:  1 },
  { key: 'GP',       label: 'G',       cls: 'right',       sortField: 'GP',       defaultDir: -1 },
  { key: 'GMSC_TOT', label: 'GMSC',    cls: 'right',       sortField: 'GMSC_TOT', defaultDir: -1, title: 'Total Game Score with the team' },
  { key: 'GMSC_AVG', label: 'GMSC/G',  cls: 'right muted', sortField: 'GMSC_AVG', defaultDir: -1 },
  { key: 'PPG',      label: 'PTS',     cls: 'right',       sortField: 'PPG',      defaultDir: -1 },
  { key: 'RPG',      label: 'REB',     cls: 'right',       sortField: 'RPG',      defaultDir: -1 },
  { key: 'APG',      label: 'AST',     cls: 'right',       sortField: 'APG',      defaultDir: -1 },
  { key: 'SPG',      label: 'STL',     cls: 'right muted', sortField: 'SPG',      defaultDir: -1 },
  { key: 'BPG',      label: 'BLK',     cls: 'right muted', sortField: 'BPG',      defaultDir: -1 },
  { key: '3PMPG',    label: '3PM',     cls: 'right muted', sortField: '3PMPG',    defaultDir: -1 },
  { key: 'SEASONS',  label: 'Seasons', cls: 'muted',       sortField: 'SEASONS',  defaultDir:  1,
    display: r => formatSeasonsCell(r.SEASONS) },
];

// The All-Time table's Totals view: the six per-game columns swap for the
// franchise totals the build writes after SEASONS (PTS, REB, ...).
const fmtTotal = v => (v === '' || v == null) ? '—' : Number(v).toLocaleString('en-US');
const PLAYER_TOTAL_COLS = PLAYER_COLS.map(c => {
  const tot = { PPG: 'PTS', RPG: 'REB', APG: 'AST', SPG: 'STL', BPG: 'BLK', '3PMPG': '3PM' }[c.key];
  return tot ? { ...c, key: tot, sortField: tot, title: `Total ${c.label} with the team`,
                 display: r => fmtTotal(r[tot]) } : c;
});

// "20-21, 21-22, 22-23, 24-25" -> "3 (20-23, 24-25)": season count, then a
// compact run-length-encoded range list collapsing consecutive seasons.
function formatSeasonsCell(seasonsStr) {
  const seasons = (seasonsStr || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!seasons.length) return '—';

  const ranges = [];
  let rangeStart = seasons[0], rangeEnd = seasons[0];
  for (let i = 1; i < seasons.length; i++) {
    const s = seasons[i];
    if (rangeEnd.split('-')[1] === s.split('-')[0]) {
      rangeEnd = s;
    } else {
      ranges.push([rangeStart, rangeEnd]);
      rangeStart = s; rangeEnd = s;
    }
  }
  ranges.push([rangeStart, rangeEnd]);

  const rangeStrs = ranges.map(([a, b]) => `${a.split('-')[0]}-${b.split('-')[1]}`);
  return `${seasons.length} (${rangeStrs.join(', ')})`;
}

const PO_CLASS = {
  'Champion':     'po-champion',
  'Runner-Up':    'po-runnerup',
  'Conf Finals':  'po-conffinals',
  'Second Round': 'po-other',
  'First Round':  'po-other',
  'Missed':       'po-missed',
};

const SEASON_COLOR_COLS = new Set(['DIFF', 'NRTG', 'OFF_RTG', 'DEF_RTG']);

const fmtNum1 = v => (v === '' || v == null || isNaN(+v) ? '—' : (+v).toFixed(1));

// Pace and the per-100 ratings onto each Season History row, from
// data/team-advanced.csv's regular-season rows for this team.
function joinTeamAdvanced(seasonRows, advRows) {
  const bySeason = new Map(advRows.filter(r => r.TEAM === abbr && r.TYPE === 'REG')
    .map(r => [r.SEASON, r]));
  seasonRows.forEach(r => {
    const a = bySeason.get(r.SEASON);
    if (!a) return;
    r.PACE = a.PACE; r.ORTG = a.ORTG; r.DRTG = a.DRTG; r.NRTG = a.NRTG;
  });
}

function makeSeasonRenderCell(rows) {
  const ranges = {};
  SEASON_COLOR_COLS.forEach(key => {
    const vals = rows.map(r => parseFloat(r[key])).filter(v => !isNaN(v));
    if (vals.length > 0) {
      const absMax = Math.max(...vals.map(Math.abs));
      ranges[key] = { absMax };
    }
  });

  return function(td, col, row) {
    if (col.key === 'SEASON') {
      // Each season opens its recap.
      const a = document.createElement('a');
      a.href = `/recap/?team=${abbr}&season=${encodeURIComponent(row.SEASON)}`;
      a.textContent = row.SEASON;
      a.title = `${row.SEASON} season recap`;
      td.appendChild(a);
      if (row.FOTY === 'TRUE') {
        const b = document.createElement('span');
        b.className = 'badge ui-icon ui-icon--star';
        attachTooltip(b, 'Franchise of the Year');
        td.appendChild(b);
      }
      if (row.COTY === 'TRUE') {
        const b = document.createElement('span');
        b.className = 'badge ui-icon ui-icon--medal';
        attachTooltip(b, 'Coach of the Year');
        td.appendChild(b);
      }
    } else if (col.key === 'PLAYOFF_RESULT') {
      const cls = PO_CLASS[row.PLAYOFF_RESULT];
      if (cls) td.classList.add(cls);
      td.textContent = row.PLAYOFF_RESULT || '—';
    } else if (col.display) {
      td.textContent = col.display(row);
    } else {
      td.textContent = row[col.key] ?? '—';
    }

    if (ranges[col.key]) {
      const n = parseFloat(row[col.key]);
      if (!isNaN(n)) {
        const { absMax } = ranges[col.key];
        const t = absMax === 0 ? 0.5 : Math.min(1, Math.max(0, n / absMax * 0.5 + 0.5));
        td.classList.add('ui-heat');
        td.style.setProperty('--heat', t.toFixed(3));
      }
    }
  };
}

// The Franchise tab's Rivalries: this team's record against every opponent,
// from the same game list the Personnel section reads, plus playoff series
// from playoff-brackets.csv (fetched here; nothing else on the page uses it).
// Four cards up top name the stories — the most-played playoff rival, the
// team this one owns, its nemesis, and the biggest win and worst loss.
function renderRivalries(allGames) {
  const section = document.getElementById('rivals-section');
  const cards = document.getElementById('rivals-cards');
  const wrap = document.getElementById('rivals-wrap');
  if (!section || !allGames || !allGames.length) return;

  const by = new Map();
  let best = null, worst = null;
  allGames.forEach(g => {
    const home = g.home_team === abbr;
    if (!home && g.away_team !== abbr) return;
    const opp = home ? g.away_team : g.home_team;
    const us = home ? g.home_score : g.away_score;
    const them = home ? g.away_score : g.home_score;
    if (us == null || them == null || us === them || g.gametype === 'CUP') return;
    const r = by.get(opp) || by.set(opp, { opp, G: 0, W: 0, L: 0, PO_G: 0, MARGIN: 0, SER_W: 0, SER_L: 0, last: '' }).get(opp);
    r.G++; r.MARGIN += us - them;
    if (us > them) r.W++; else r.L++;
    if (g.gametype === 'PLAYOFF') r.PO_G++;
    if (g.date > r.last) r.last = g.date;
    const m = { opp, date: g.date, us, them, margin: us - them, po: g.gametype === 'PLAYOFF' };
    if (!best || m.margin > best.margin) best = m;
    if (!worst || m.margin < worst.margin) worst = m;
  });
  if (!by.size) return;

  fetch('/standings/playoff-brackets.csv')
    .then(r => (r.ok ? r.text() : ''))
    .catch(() => '')
    .then(text => {
      (text ? parseCSV(text) : []).forEach(s => {
        if (s.T1 !== abbr && s.T2 !== abbr) return;
        const opp = s.T1 === abbr ? s.T2 : s.T1;
        const r = by.get(opp);
        if (!r) return;
        if (s.WINNER === abbr) r.SER_W++; else if (s.WINNER) r.SER_L++;
      });

      const rows = [...by.values()].map(r => ({ ...r, PCT: r.W / r.G, AVG: r.MARGIN / r.G, SER: r.SER_W + r.SER_L }));
      const MIN_G = 8;   // a record over fewer games says little
      const enough = rows.filter(r => r.G >= MIN_G);
      const rival = [...rows].sort((a, b) => b.SER - a.SER || b.PO_G - a.PO_G || b.G - a.G)[0];
      const owns = [...enough].sort((a, b) => b.PCT - a.PCT || b.G - a.G)[0];
      const nemesis = [...enough].sort((a, b) => a.PCT - b.PCT || b.G - a.G)[0];

      const fmtDay = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
      const logo = t => `<img src="/logos/sm/logo-${t.toLowerCase()}.webp" alt="">`;
      const card = (label, team, main, sub) => team ? `<a class="rival-card" href="/teams/${team}/" data-team="${team}">`
        + `<span class="rival-label">${label}</span>`
        + `<span class="rival-team">${logo(team)}${teamNick(team)}</span>`
        + `<span class="rival-main">${main}</span><span class="rival-sub">${sub}</span></a>` : '';
      const game = m => `${m.us}–${m.them} ${m.po ? 'in the playoffs, ' : ''}${fmtDay(m.date)}`;
      cards.innerHTML = [
        rival && rival.SER ? card('Playoff rival', rival.opp, `${rival.SER} series`,
          `${rival.SER_W}–${rival.SER_L} in series · ${rival.W}–${rival.L} overall`) : '',
        owns && owns.PCT > 0.5 ? card('Has their number', owns.opp, `${owns.W}–${owns.L}`, `${fmtPct(owns.PCT)} all-time`) : '',
        nemesis && nemesis.PCT < 0.5 ? card('Nemesis', nemesis.opp, `${nemesis.W}–${nemesis.L}`, `${fmtPct(nemesis.PCT)} all-time`) : '',
        best ? card('Biggest win', best.opp, `+${best.margin}`, game(best)) : '',
        worst && worst.margin < 0 ? card('Worst loss', worst.opp, `${worst.margin}`, game(worst)) : '',
      ].join('');

      const COLS = [
        { key: 'opp', label: 'Opponent', cls: '', sortField: 'opp', defaultDir: 1 },
        { key: 'G', label: 'G', cls: 'right', sortField: 'G', defaultDir: -1 },
        { key: 'wl', label: 'W–L', cls: 'right', sortField: 'PCT', defaultDir: -1 },
        { key: 'PCT', label: 'W%', cls: 'right muted', sortField: 'PCT', defaultDir: -1 },
        { key: 'AVG', label: 'Avg margin', cls: 'right', sortField: 'AVG', defaultDir: -1 },
        { key: 'SER', label: 'Playoff series', cls: 'right', sortField: 'SER', defaultDir: -1 },
        { key: 'last', label: 'Last met', cls: 'right muted', sortField: 'last', defaultDir: -1 },
      ];
      wrap.innerHTML = '';
      wrap.appendChild(buildTable(COLS, rows, 'G', -1, (td, col, r) => {
        if (col.key === 'opp') {
          td.innerHTML = `<a class="rival-opp" href="/teams/${r.opp}/">${logo(r.opp)}<b class="sched-full">${teamNick(r.opp)}</b><b class="sched-abbr">${r.opp}</b></a>`;
        } else if (col.key === 'wl') td.textContent = `${r.W}–${r.L}`;
        else if (col.key === 'PCT') td.textContent = fmtPct(r.PCT);
        else if (col.key === 'AVG') {
          td.textContent = (r.AVG > 0 ? '+' : '') + r.AVG.toFixed(1);
          td.style.color = r.AVG > 0 ? 'var(--market-positive)' : r.AVG < 0 ? 'var(--danger)' : '';
        } else if (col.key === 'SER') td.textContent = r.SER ? `${r.SER_W}–${r.SER_L}` : '—';
        else if (col.key === 'last') td.textContent = r.last ? fmtDay(r.last) : '';
        else td.textContent = r[col.key];
      }));
      section.style.display = '';
    });
}

// One line of franchise facts under the name in the team band: who runs it
// now, titles, all-time record, playoff trips. Everything here is also on the
// Franchise tab; this is the summary a visitor sees without clicking.
function renderHeaderFacts(seasonRows, members) {
  const el = document.getElementById('team-header-facts');
  if (!el) return;
  const facts = [];
  const owners = [];
  (members || []).forEach(m => (m.tenures || []).forEach(t => {
    if (t.team === abbr && t.end == null && t.position === 'owner') owners.push(m.name);
  }));
  // Each fact is a figure and its label, the figure in the scoreboard face.
  const fact = (fig, label) => {
    const f = document.createElement('span');
    f.className = 'thf';
    const b = document.createElement('b');
    b.textContent = fig;
    f.append(b, ' ' + label);
    return f;
  };
  const rows = (seasonRows || []).filter(r => r.SEASON);
  if (rows.length) {
    const titles = rows.filter(r => r.PLAYOFF_RESULT === 'Champion').length;
    const trips = rows.filter(r => r.PLAYOFF_RESULT && r.PLAYOFF_RESULT !== 'Missed').length;
    const w = rows.reduce((s, r) => s + (+r.W || 0), 0);
    const l = rows.reduce((s, r) => s + (+r.L || 0), 0);
    facts.push(fact(`${w}–${l}`, 'all-time'));
    if (titles) facts.push(fact(titles, titles === 1 ? 'title' : 'titles'));
    facts.push(fact(trips, `NBN playoff trip${trips === 1 ? '' : 's'}`));
  }
  if (owners.length) {
    const o = document.createElement('span');
    o.className = 'thf-owner';
    o.textContent = `Owner ${owners.join(' & ')}`;
    facts.push(o);
  }
  // The market cap arrives on its own fetch (renderHeaderValue); keep it.
  const value = el.querySelector('.thf-value');
  el.replaceChildren(...facts, ...(value ? [value] : []));
}

// The franchise's market cap from /finances: share price × 30M shares, with
// its rank and today's move in the tooltip. Links to the team's market row.
function renderHeaderValue() {
  fetch('/api/fair-value').then(r => (r.ok ? r.json() : null)).then(run => {
    const el = document.getElementById('team-header-facts');
    if (!run || !el) return;
    const mkt = t => t.market ?? t.price;
    const me = (run.teams || []).find(t => t.team === abbr);
    if (!me) return;
    const shares = run.league.shares;
    const cap = mkt(me) * shares;
    const rank = run.teams.filter(t => mkt(t) > mkt(me)).length + 1;
    const prev = (run.prev_market || {})[abbr] ?? (run.prev || {})[abbr];
    const day = prev ? (mkt(me) / prev - 1) * 100 : null;
    const a = document.createElement('a');
    a.className = 'thf thf-value';
    a.href = `/finances/?team=${abbr}`;
    a.title = `Market cap: NB¥${mkt(me).toFixed(2)} a share × ${shares / 1e6}M shares. ${_ordinal(rank)} of ${run.teams.length}`
      + (day == null ? '' : `, ${day >= 0 ? '+' : '−'}${Math.abs(day).toFixed(1)}% since ${run.prev_date}`);
    const b = document.createElement('b');
    b.textContent = `NB¥${(cap / 1e9).toFixed(2)}B`;
    a.append(b, ' franchise value');
    el.querySelector('.thf-value')?.remove();
    el.append(a);
  }).catch(() => {});
}

function buildPersonnelSection(members, allGames) {
  const POS_LABEL = { owner: 'Owner', gm: 'GM', coach: 'Coach' };

  const rows = [];
  for (const member of members) {
    for (const tenure of (member.tenures || [])) {
      if (tenure.team !== abbr || tenure.position === 'none') continue;

      const ts = tenure.start;
      const te = tenure.end ?? '9999-99-99';

      const games = allGames.filter(g =>
        g.date >= ts && g.date <= te &&
        (g.home_team === abbr || g.away_team === abbr)
      );

      let W = 0, L = 0;
      for (const g of games) {
        const won = g.home_team === abbr ? g.home_score > g.away_score : g.away_score > g.home_score;
        if (won) W++; else L++;
      }
      const pct    = W + L > 0 ? W / (W + L) : null;
      const active = tenure.end === null;

      rows.push({
        name: member.name, posLabel: POS_LABEL[tenure.position] || tenure.position,
        startDate: tenure.start, endDate: tenure.end,
        active, n: games.length, W, L, pct,
      });
    }
  }

  if (!rows.length) return;

  function fmtTenureDate(iso) {
    return new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  }

  const POS_ORDER = { owner: 0, gm: 1, coach: 2 };
  rows.sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    if (a.active) {
      const pa = POS_ORDER[a.posLabel.toLowerCase()] ?? 9;
      const pb = POS_ORDER[b.posLabel.toLowerCase()] ?? 9;
      if (pa !== pb) return pa - pb;
    }
    return b.startDate.localeCompare(a.startDate);
  });

  const section = document.getElementById('personnel-section');
  const wrap    = document.getElementById('personnel-wrap');

  const table = document.createElement('table');
  const hrow  = table.createTHead().insertRow();
  ['Name', 'Role', 'Tenure', 'W', 'L', 'PCT'].forEach((h, i) => {
    const th = document.createElement('th');
    th.textContent = h;
    if (i >= 3) th.className = 'right';
    hrow.appendChild(th);
  });

  const tbody = table.createTBody();
  // Current and Former as bands, like the roster's Bench and Two-way rows.
  let band = null;
  rows.forEach(row => {
    const want = row.active ? 'Current' : 'Former';
    if (want !== band) {
      band = want;
      const divTr = tbody.insertRow();
      divTr.className = 'subheader';
      const divTd = divTr.insertCell();
      divTd.colSpan = 6;
      divTd.textContent = want;
    }

    const tr = tbody.insertRow();
    tr.className = row.active ? 'personnel-active' : 'personnel-former';

    const tdN = tr.insertCell(); tdN.className = 'personnel-name';
    const nameLink = document.createElement('a');
    nameLink.href = `/members/${encodeURIComponent(row.name)}/`;
    nameLink.textContent = row.name;
    tdN.appendChild(nameLink);

    const tdP = tr.insertCell();
    if (row.active) {
      tdP.innerHTML = `<span class="cur-role">${row.posLabel}</span>`;
    } else {
      tdP.className = 'muted'; tdP.textContent = row.posLabel;
    }

    const tdS = tr.insertCell();
    if (row.active) {
      tdS.innerHTML = `<span class="cur-since">Since ${fmtTenureDate(row.startDate)}</span>`;
    } else {
      tdS.textContent = fmtTenureDate(row.startDate) + ' – ' + fmtTenureDate(row.endDate);
    }

    const tdW   = tr.insertCell(); tdW.className   = 'right'; tdW.textContent   = row.n ? row.W   : '—';
    const tdL   = tr.insertCell(); tdL.className   = 'right'; tdL.textContent   = row.n ? row.L   : '—';
    const tdPct = tr.insertCell(); tdPct.className = 'right'; tdPct.textContent = row.pct !== null ? fmtPct(row.pct) : '—';
  });

  wrap.appendChild(table);
  section.style.display = '';
}

function buildTimeline(rows) {
  const wrap = document.getElementById('timeline-wrap');
  if (!wrap) return;
  const TL_CLASS = {
    'Champion':     'tl-champion',
    'Runner-Up':    'tl-runnerup',
    'Conf Finals':  'tl-conffinals',
    'Second Round': 'tl-second',
    'First Round':  'tl-second',
    'Missed':       'tl-missed',
  };
  const sorted = [...rows].sort((a, b) => (a.SEASON > b.SEASON ? 1 : -1));
  sorted.forEach(row => {
    const card = document.createElement('div');
    card.className = 'tl-card ' + (TL_CLASS[row.PLAYOFF_RESULT] || '');
    const tip = `${row.SEASON}: ${row.W}–${row.L} · ${row.SEED || '—'} · ${row.PLAYOFF_RESULT || '—'}`;
    attachTooltip(card, tip);
    card.innerHTML = `
      <span class="tl-season">${row.SEASON}</span>
      <span class="tl-wins">${row.W}</span>
      <span class="tl-seed">${(row.SEED || '').replace('East-', 'E').replace('West-', 'W')}</span>
    `;
    wrap.appendChild(card);
  });
}

function playerSlug(name) {
  return String(name || '').toLowerCase().replace(/, /g, '-').replace(/ /g, '-').replace(/[^a-z0-9-]/g, '');
}

// rosterRows: current roster rows (SLUG), used to mark
// which all-time players are still on the team.
function computeCurrentSlugSet(rosterRows) {
  const slugs = new Set();
  (rosterRows || []).forEach(r => {
    if (r.SLUG) slugs.add(r.SLUG.trim());
  });
  return slugs;
}

function makePlayerRenderCell(currentSlugs) {
  return function(td, col, row) {
    if (col.key === 'PLAYER') {
      const slug = row.SLUG || playerSlug(row.PLAYER);
      const top = playerNameCell(td, slug, row.PLAYER);
      if (currentSlugs.has(slug)) {
        const dot = document.createElement('span');
        dot.className = 'on-roster-dot';
        attachTooltip(dot, 'Currently on roster');
        top.appendChild(dot);
      }
    } else if (col.display) {
      td.textContent = col.display(row);
    } else if (col.key === 'GP') {
      td.textContent = row.GP ?? '—';
    } else {
      td.textContent = fmt1(row[col.key]);
    }
  };
}

// ── Edit mode ────────────────────────────────────────────────────────────────

const TOKEN_KEY = 'nbn_token';
const getToken = () => localStorage.getItem(TOKEN_KEY);
const setToken = t => localStorage.setItem(TOKEN_KEY, t);

// Roles for the current token, populated once on load from GET /api/auth/me.
// Used to decide whether to render edit buttons at all — the API still enforces
// permissions on write, this only hides affordances the user can't actually use.
let AUTH_ROLES = [];
// Mirror the server's has_role logic: admin satisfies anything; bod implies rosters.
function hasAuthRole(role) {
  if (AUTH_ROLES.includes('admin')) return true;
  if (AUTH_ROLES.includes(role)) return true;
  if (role === 'rosters' && AUTH_ROLES.includes('bod')) return true;
  return false;
}
// Anyone in a front office can propose a trade. /trade adds their own team.
const canStartTrade = () => AUTH_ROLES.includes('admin') || AUTH_ROLES.some(r => TEAMS[r.toUpperCase()]);
// key: TEAM|slug, or TEAM|year|round|orig for a pick.
const tradeHref = key => `/trade/?add=${encodeURIComponent(key)}`;
// The clock beside a pick's round opens its history (/pick-history.js, loaded
// on the first click): every trade that moved it since the league's founding.
let _pickHistoryLoad = null;
function pickHistoryButton(p) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'move-btn pick-history-btn';
  b.title = `History of the ${p.year} ${p.orig} ${p.round === 1 ? '1st' : '2nd'}`;
  b.setAttribute('aria-label', b.title);
  b.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  b.addEventListener('click', () => {
    _pickHistoryLoad = _pickHistoryLoad || new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = '/pick-history.js';
      sc.onload = resolve;
      sc.onerror = () => { _pickHistoryLoad = null; reject(); };
      document.head.appendChild(sc);
    });
    _pickHistoryLoad.then(() => PickHistory.open(p.year, p.round, p.orig))
      .catch(() => typeof toast === 'function' && toast('Couldn\'t load the pick history.', true));
  });
  return b;
}

function tradeButton(key, name) {
  const a = document.createElement('a');
  a.className = 'move-btn trade-btn';
  a.href = tradeHref(key);
  a.title = `Start a trade with ${name}`;
  a.setAttribute('aria-label', a.title);
  a.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/></svg>';
  return a;
}
// Roster, picks, dead cap, and team state all gate on the 'rosters' role.
const canEditRosters = () => hasAuthRole('rosters');
// Team Settings (jersey number, secondary position) are gated by the team's own
// role only (e.g. 'phx' on /teams/PHX) — deliberately not by rosters/bod/admin,
// since these are the team's own cosmetic identity choices, not league-administered
// roster data.
const canEditTeamSettings = abbr => AUTH_ROLES.includes(abbr.toLowerCase());
// Coaching Settings is the same "this team's own call" predicate as Team
// Settings, for the same reason — a team's coach profile isn't
// league-administered data, so admin is deliberately not OR'd in here.
const canEditCoachingSettings = abbr => AUTH_ROLES.includes(abbr.toLowerCase());
// Who sees the Coaching tab at all: the team itself, plus the streamers who
// enter it into 2K (and admin). GET /api/coaching-settings scopes the same way.
const canViewCoachingSettings = abbr =>
  AUTH_ROLES.includes(abbr.toLowerCase()) || AUTH_ROLES.includes('streamer') || AUTH_ROLES.includes('admin');
// The trading block takes the team's own role OR admin — mirroring
// put_trading_block in roster_picks.py. Deliberately not the same predicate as
// canEditTeamSettings above, which excludes admin on purpose: a jersey number is
// the team's own cosmetic choice, while the block is league-visible listing data
// the office does administer.
const canEditTradeBlock = abbr => AUTH_ROLES.includes(abbr.toLowerCase()) || AUTH_ROLES.includes('admin');

// Teams whose front office (owner, GM or coach) this member is on now, from
// GET /api/auth/me's `owner_of` (named before 2026-11-01, when the moves were
// opened up from owners only). It reads current tenures, not the team role. The
// server computes it with the same `is_front_office` its write endpoints gate
// on, so the menu can't offer a move the API would refuse.
let AUTH_OWNER_OF = [];
const canRenounce = abbr => AUTH_OWNER_OF.includes(abbr.toUpperCase());

const SEL_STYLE = 'background:var(--bg-page);border:1px solid var(--border);border-radius:var(--radius-sm);color:var(--text-secondary);font-size:var(--text-xs);padding:0.15rem 0.3rem;font-family:inherit;cursor:pointer;outline:none';

const CAP_OPTIONS = [
  { value: '',           label: '—'          },
  { value: 'UFA',        label: 'UFA'        },
  { value: 'RFA',        label: 'RFA'        },
  { value: 'PLAYER_OPT', label: 'Player Opt' },
  { value: 'TEAM_OPT',   label: 'Team Opt'   },
  { value: 'NON_GTD',    label: 'Non-Gtd'    },
];

const CAP_HOLD_COLORS = {
  UFA:        'var(--cap-ufa)',
  RFA:        'var(--cap-rfa)',
  PLAYER_OPT: 'var(--cap-player-opt)',
  TEAM_OPT:   'var(--cap-team-opt)',
};

// The cap-hold picker wears its choice: tinted like the salary cell it sets.
function applyCapHoldColor(sel) {
  const c = CAP_HOLD_COLORS[sel.value];
  sel.style.background = c ? `color-mix(in srgb, ${c} 18%, var(--bg-page))` : 'var(--bg-page)';
  sel.style.color = c ? 'var(--text-primary)' : sel.value === 'NON_GTD' ? 'var(--text-dim)' : 'var(--text-secondary)';
  sel.style.borderColor = c || 'var(--border)';
}

function promptToken(onSuccess) {
  const overlay = document.createElement('div');
  overlay.className = 'token-overlay';
  overlay.innerHTML = `
    <div class="token-modal">
      <h3>Access token required</h3>
      <p>Enter your committee token. It will be saved in this browser.</p>
      <input type="password" id="token-input" placeholder="Paste token…" autocomplete="off" />
      <div class="token-modal-actions">
        <button style="padding:0.35rem 0.8rem;border:1px solid var(--border);border-radius:var(--radius-sm);font-size:var(--text-sm);font-weight:600;cursor:pointer;background:transparent;color:var(--text-secondary);font-family:inherit" id="tok-cancel">Cancel</button>
        <button style="padding:0.35rem 0.8rem;border:1px solid var(--accent);border-radius:var(--radius-sm);font-size:var(--text-sm);font-weight:600;cursor:pointer;background:transparent;color:var(--link);font-family:inherit" id="tok-submit">Continue</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  const input = overlay.querySelector('#token-input');
  input.focus();
  overlay.querySelector('#tok-cancel').addEventListener('click', () => overlay.remove());
  overlay.querySelector('#tok-submit').addEventListener('click', () => {
    const val = input.value.trim();
    if (!val) return;
    setToken(val);
    overlay.remove();
    onSuccess(val);
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') overlay.querySelector('#tok-submit').click();
    if (e.key === 'Escape') overlay.remove();
  });
}

function withToken(fn) {
  const t = getToken();
  if (t) { fn(t); return; }
  promptToken(fn);
}

// ── Owner roster moves ───────────────────────────────────────────────────────
// The per-player "Moves" menu on a team's own roster. Every move here writes for
// real through the API; nothing in this section is a simulation. The what-if
// tab's row buttons look similar on purpose but are purely hypothetical, so
// each real action confirms explicitly and says what it will change.

function openConfirmModal({ title, sub, render, confirmLabel, danger, onConfirm }) {
  const overlay = document.createElement('div');
  overlay.className = 'token-overlay';
  const modal = document.createElement('div');
  modal.className = 'confirm-modal';
  overlay.appendChild(modal);

  const h = document.createElement('h3'); h.textContent = title;
  const s = document.createElement('div'); s.className = 'sub'; s.textContent = sub || '';
  const bodyEl = document.createElement('div');
  const actions = document.createElement('div'); actions.className = 'confirm-actions';
  const err = document.createElement('div'); err.className = 'spacer';
  const cancel = document.createElement('button'); cancel.className = 'btn-plain'; cancel.textContent = 'Cancel';
  const go = document.createElement('button');
  go.className = danger ? 'btn-danger' : 'btn-go';
  go.textContent = confirmLabel;
  actions.append(err, cancel, go);
  modal.append(h, s, bodyEl, actions);

  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  cancel.addEventListener('click', close);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });

  go.addEventListener('click', async () => {
    go.disabled = true; cancel.disabled = true; err.textContent = '';
    const prev = go.textContent; go.textContent = 'Working…';
    try {
      await onConfirm();
      close();
    } catch (e) {
      err.textContent = e.message || 'Failed.';
      go.disabled = false; cancel.disabled = false; go.textContent = prev;
    }
  });

  document.body.appendChild(overlay);
  // `render` gets the body element plus a handle to gate the confirm button, so
  // a dialog can require typed confirmation or block on a failed check.
  render(bodyEl, { setEnabled: v => { go.disabled = !v; }, close });
  return overlay;
}

function factRow(label, value, color) {
  const d = document.createElement('div'); d.className = 'confirm-fact';
  const a = document.createElement('span'); a.textContent = label;
  const b = document.createElement('span'); b.textContent = value;
  if (color) b.style.color = color;
  d.append(a, b);
  return d;
}

function checkRow(c) {
  const d = document.createElement('div');
  d.className = 'confirm-check ' + (c.passed ? 'ok' : c.level === 'error' ? 'error' : 'warn');
  d.dataset.icon = c.passed ? 'check' : c.level === 'error' ? 'x' : 'warning';
  d.textContent = c.message;
  return d;
}

// The API stores trading-block entries by display name; the roster works in
// slugs. Same transform the API's _display_name applies, so membership tests
// line up on both sides.
const blockNameFor = bio => displayNameFromBio((bio && bio.name) || '');

// Mirror of the API's _renounce_eligibility (§ 3.10), so the menu greys out
// exactly what the server would reject. Note it can't be read off the current
// season's cap-hold cell: a player whose contract runs through this season sits
// as a hold for *next* season, and that is the common renounceable case. The
// test is on the player's EARLIEST hold, not the current year's.
function renounceEligibility(bio) {
  // Unsigned draft rights carry no cap hold at all — the rights themselves
  // are what's given up, so they're renounceable without one (§ 7.1's
  // "retaining unsigned draft rights").
  if (bio && bio.type === 'draft-rights') {
    return { ok: true, why: '', holdType: 'DRAFT_RIGHTS', holdSeason: null };
  }
  const holds = (bio && bio.cap_holds) || {};
  const years = Object.keys(holds).sort();
  if (!years.length) return { ok: false, why: 'No cap hold on file — nothing to renounce (§ 3.10).' };
  const earliest = years[0];
  const type = holds[earliest];
  const cur = currentSeasonYr();
  const m = cur.match(/^(\d{2})-(\d{2})$/);
  const next = m ? `${m[2]}-${String((parseInt(m[2], 10) + 1) % 100).padStart(2, '0')}` : cur;
  if (type === 'PLAYER_OPT' || type === 'TEAM_OPT') {
    return { ok: false, why: 'Decline the option first (§ 6.1) — only a UFA/RFA hold can be renounced.' };
  }
  if (type !== 'UFA' && type !== 'RFA') {
    return { ok: false, why: 'Under contract — a player still under contract must be released (§ 5.1), not renounced.' };
  }
  if (earliest > next) {
    return { ok: false, why: `Contract runs through ${earliest} — renounce applies once they reach free agency (§ 3.10).` };
  }
  // A hold for next season means the contract still runs through this one, so
  // he is only a free agent once this season's games are over. Until then it's
  // a release (§ 5.1). No schedule on file counts as not over, as on the API.
  if (earliest === next) {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (!SEASON_LAST_GAME || today <= SEASON_LAST_GAME) {
      return { ok: false, why: `Under contract for ${cur} — release him instead (§ 5.1). Renounce applies once the season is over (§ 3.10).` };
    }
  }
  return { ok: true, why: '', holdType: type, holdSeason: earliest };
}

// § 3.1 qualifying offer: mirrors the API's _qo_target_season and the window
// check in _validate_qualifying_offer, so the menu greys out what the server
// would reject. `relevant` is false for a player with no RFA tag and no QO on
// file, and the menu leaves the items off entirely — a QO means nothing there.
function qoEligibility(bio) {
  const holds = (bio && bio.cap_holds) || {};
  const qos = (bio && bio.qualifying_offers) || {};
  const extended = Object.keys(qos).filter(s => qos[s].status === 'extended').sort();
  const fa = Object.keys(holds).filter(s => holds[s] === 'UFA' || holds[s] === 'RFA').sort();
  const relevant = extended.length > 0 || Object.values(holds).includes('RFA');
  const out = { relevant, extend: { ok: false, why: '' }, withdraw: { ok: false, why: '' } };
  if (extended.length) {
    out.season = extended[0];
    out.amount = qos[extended[0]].amount;
    out.extend.why = `A ${extended[0]} qualifying offer is already out (§ 3.1).`;
    out.withdraw.ok = true;   // the round-opened cutoff is the server's call, shown in the dialog
    return out;
  }
  out.withdraw.why = 'No qualifying offer is out to withdraw (§ 3.1).';
  const season = fa[0];
  if (!season || holds[season] !== 'RFA') {
    out.extend.why = 'Not RFA-eligible — no qualifying offer applies (§ 3.1).';
    return out;
  }
  out.season = season;
  const rec = qos[season];
  if (rec) { out.extend.why = `The ${season} qualifying offer was ${rec.status} (§ 3.1).`; return out; }
  const finalYear = seasonShift(season, -1);
  const cur = currentSeasonYr();
  if (cur === finalYear) out.extend.ok = true;
  else if (cur > finalYear) out.extend.why = `The deadline for a ${season} qualifying offer was July 1 — he is a UFA (§ 3.1).`;
  else out.extend.why = `A ${season} qualifying offer can be made during ${finalYear}, the final year of his deal (§ 3.1).`;
  return out;
}

function seasonShift(season, delta) {
  const m = String(season).match(/^(\d{2})-(\d{2})$/);
  if (!m) return season;
  const f = n => String((parseInt(n, 10) + delta + 100) % 100).padStart(2, '0');
  return `${f(m[1])}-${f(m[2])}`;
}

// § 6.1: only a TEAM_OPT is the team's own call. A PLAYER_OPT decision
// belongs to PDC — the team never even initiates it (docs/pdc-free-agency-spec.md)
// — so it's never offered here at all, not just disabled.
function optionEligibility(bio) {
  const holds = (bio && bio.cap_holds) || {};
  const teamOptYears = Object.keys(holds).filter(y => holds[y] === 'TEAM_OPT').sort();
  if (teamOptYears.length) return { ok: true, why: '', year: teamOptYears[0] };
  const hasPlayerOpt = Object.values(holds).includes('PLAYER_OPT');
  if (hasPlayerOpt) {
    return { ok: false, why: 'This is a player option — that decision belongs to PDC, not the team (§ 6.1).' };
  }
  return { ok: false, why: 'No team option on file (§ 6.1).' };
}

// § 5.1: mirrors _validate_release's own eligibility test — a player with
// only a UFA/RFA/TEAM_OPT hold and no real salary left has nothing to
// release, and is renounced instead (§ 3.10). A two-way's contract years pay
// $0 (§ 2.2) but are still a contract, so they count.
function releaseEligibility(bio) {
  const salaries = (bio && bio.salaries) || {};
  const holds = (bio && bio.cap_holds) || {};
  const cur = currentSeasonYr();
  const twoWay = bio && bio.type === 'two-way';
  const hasRealYear = Object.keys(salaries).some(season =>
    season >= cur && !['UFA', 'RFA', 'TEAM_OPT'].includes(holds[season]) &&
    (twoWay || parseSalaryNum(salaries[season]) > 0));
  if (!hasRealYear) {
    return { ok: false, why: 'Nothing real left to release — renounce instead (§ 3.10).' };
  }
  return { ok: true, why: '' };
}

// § 2.2: only a currently two-way player is eligible at all. Whether a
// like-for-like minimum conversion is actually possible right now (real
// contract history on file, a resolvable experience tier) is server-side
// only — GET /api/self/convert_twoway/preview/{slug} is the source of
// truth, not a client-side guess.
function twoWayEligibility(bio) {
  if ((bio && bio.type) !== 'two-way') {
    return { ok: false, why: 'Not on a two-way contract (§ 2.2).' };
  }
  return { ok: true, why: '' };
}

// § 7.1: only unsigned draft rights are eligible, and only a 1st-round pick
// self-serve — a 2nd-rounder has no contract generator anywhere in the API
// (see _self_sign_pick_contract), so it's never offered here at all.
function signPickEligibility(bio) {
  if ((bio && bio.type) !== 'draft-rights') {
    return { ok: false, why: 'Not unsigned draft rights (§ 7.1).' };
  }
  if (bio.draft_round !== 1) {
    return { ok: false, why: 'Only a 1st-round pick can be signed here — a 2nd-rounder still needs the office form.' };
  }
  return { ok: true, why: '' };
}

// § 7.1 / § 7.4: any unsigned draft rights can be stashed, 1st or 2nd round.
// Whether the grounds hold is the server's call (/api/validate/stash).
function stashEligibility(bio) {
  if ((bio && bio.type) !== 'draft-rights') {
    return { ok: false, why: 'Only unsigned draft rights can be stashed (§ 7.1).' };
  }
  return { ok: true, why: '' };
}

async function apiFetch(url, opts, token) {
  const res = await fetch(url, {
    ...opts,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(opts.headers || {}) },
  });
  if (res.status === 401) {
    localStorage.removeItem(TOKEN_KEY);
    throw new Error('Token rejected — cleared, reload and try again.');
  }
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const j = await res.json();
      if (typeof j.detail === 'string') detail = j.detail;
      else if (j.detail && j.detail.checks) {
        const bad = j.detail.checks.filter(c => !c.passed && c.level === 'error');
        detail = bad.length ? bad[0].message : detail;
      }
    } catch {}
    throw new Error(detail);
  }
  return res.status === 204 ? null : res.json();
}

function openRenounceDialog(slug, bio, abbr) {
  const name = displayNameFromBio(bio.name || slug);
  // Typed confirmation, using the surname alone so it's short enough to type but
  // still specific to this player. Renounce has no self-serve undo — restoring
  // one is a committee `rescind_renounce` — so a stray click must not be enough.
  const surname = String(bio.name || '').split(',')[0].trim() || name;

  const sub = bio.type === 'draft-rights'
    ? `${abbr} gives up ${name}'s unsigned draft rights under § 3.10. Checking against the rulebook…`
    : `${abbr} gives up this cap hold under § 3.10. Checking against the rulebook…`;
  openConfirmModal({
    title: `Renounce ${name}?`,
    sub,
    confirmLabel: 'Renounce',
    danger: true,
    render: async (body, ctl) => {
      ctl.setEnabled(false);
      const loading = document.createElement('div');
      loading.className = 'confirm-check ok';
      loading.textContent = 'Running § 3.10 checks…';
      body.appendChild(loading);

      let data;
      try {
        data = await apiFetchPublic('/api/validate/renounce', { player: slug });
      } catch (e) {
        loading.className = 'confirm-check error';
        loading.textContent = `Could not validate: ${e.message}`;
        return;
      }
      loading.remove();

      const f = data.fact_sheet || {};
      const isDraftRights = f.hold_type === 'DRAFT_RIGHTS';
      const facts = document.createElement('div'); facts.className = 'confirm-facts';
      facts.appendChild(isDraftRights
        ? factRow('Status', 'Unsigned draft rights')
        : factRow('Cap hold', `${f.hold_type || '—'} · ${f.hold_season || '—'}`));
      facts.appendChild(factRow('Hold removed', formatSalary(f.hold_amount)));
      if (f.cap_room_before != null) {
        facts.appendChild(factRow('Cap room', `${formatSalary(f.cap_room_before)} → ${formatSalary(f.cap_room_after)}`));
      }
      facts.appendChild(factRow('Team salary', `${formatSalary(f.team_salary_before)} → ${formatSalary(f.team_salary_after)}`));
      facts.appendChild(factRow('Roster', `${f.standard_count_before} → ${f.standard_count_after} players`,
        f.standard_count_after < f.roster_min ? 'var(--danger)' : ''));
      facts.appendChild(factRow('Bird Rights forfeited', f.bird_tier || 'none on record',
        (f.bird_tier === 'QVFA' || f.bird_tier === 'EQVFA') ? 'var(--gold)' : ''));
      body.appendChild(facts);

      (data.checks || []).forEach(c => body.appendChild(checkRow(c)));

      const note = document.createElement('div');
      note.className = 'confirm-check warn';
      note.textContent = 'This cannot be undone from here. ' + name +
        ' becomes an unsigned free agent, free to sign anywhere, and only the committee can restore them.';
      body.appendChild(note);

      if (!data.legal) {
        const stop = document.createElement('div');
        stop.className = 'confirm-check error';
        stop.textContent = 'This renounce is not legal, so it cannot be submitted.';
        body.appendChild(stop);
        return;   // confirm stays disabled
      }

      const label = document.createElement('label');
      label.textContent = `Type ${surname} to confirm`;
      const input = document.createElement('input');
      input.type = 'text'; input.autocomplete = 'off';
      body.append(label, input);
      input.addEventListener('input', () => {
        ctl.setEnabled(input.value.trim().toLowerCase() === surname.toLowerCase());
      });
      input.focus();
    },
    onConfirm: () => new Promise((resolve, reject) => {
      withToken(async token => {
        try {
          await apiFetch('/api/self/renounce', {
            method: 'POST',
            body: JSON.stringify({ player: slug, description: `${abbr} renounce ${name}` }),
          }, token);
          resolve();
          // Team salary, cap room, the exceptions panel, the hard-cap banner and
          // the roster table all derive from the roster that just changed. There
          // is no partial re-render path that keeps them consistent, so reload.
          location.reload();
        } catch (e) { reject(e); }
      });
    }),
  });
}

// § 3.1 — extend or withdraw a qualifying offer. Neither is undoable from
// here, but neither destroys anything either (a withdrawal keeps the hold and
// Bird Rights), so a plain confirm rather than renounce's typed one.
function openQualifyingOfferDialog(slug, bio, abbr, action) {
  const name = displayNameFromBio(bio.name || slug);
  const extend = action === 'extend';
  openConfirmModal({
    title: extend ? `Extend a qualifying offer to ${name}?` : `Withdraw ${name}’s qualifying offer?`,
    sub: (extend
      ? `${name} becomes a restricted free agent: ${abbr} can match any offer sheet, and the PDC can keep him on the QO.`
      : `${name} becomes an unrestricted free agent. ${abbr} keeps his cap hold and Bird Rights until he signs elsewhere.`)
      + ' Checking against the rulebook…',
    confirmLabel: extend ? 'Extend' : 'Withdraw',
    danger: !extend,
    render: async (body, ctl) => {
      ctl.setEnabled(false);
      const loading = document.createElement('div');
      loading.className = 'confirm-check ok';
      loading.textContent = 'Running § 3.1 checks…';
      body.appendChild(loading);

      let data;
      try {
        data = await apiFetchPublic('/api/validate/qualifying_offer', { player: slug, action });
      } catch (e) {
        loading.className = 'confirm-check error';
        loading.textContent = `Could not validate: ${e.message}`;
        return;
      }
      loading.remove();

      const f = data.fact_sheet || {};
      const facts = document.createElement('div'); facts.className = 'confirm-facts';
      facts.appendChild(factRow('Season', f.season || '—'));
      facts.appendChild(factRow('Qualifying offer', f.two_way ? 'One-year two-way contract'
        : (f.amount != null ? `${formatSalary(f.amount)} for one year` : 'set by the office')));
      if (!f.two_way) {
        facts.appendChild(factRow('Cap hold', f.hold_after !== f.hold_before
          ? `${formatSalary(f.hold_before)} → ${formatSalary(f.hold_after)}` : formatSalary(f.hold_before)));
      }
      if (extend && f.deadline) facts.appendChild(factRow('Deadline', f.deadline));
      body.appendChild(facts);

      (data.checks || []).forEach(c => body.appendChild(checkRow(c)));

      if (!data.legal) {
        const stop = document.createElement('div');
        stop.className = 'confirm-check error';
        stop.textContent = `This ${extend ? 'offer' : 'withdrawal'} is not legal, so it cannot be submitted.`;
        body.appendChild(stop);
        return;   // confirm stays disabled
      }
      ctl.setEnabled(true);
    },
    onConfirm: () => new Promise((resolve, reject) => {
      withToken(async token => {
        try {
          await apiFetch('/api/self/qualifying-offer', {
            method: 'POST',
            body: JSON.stringify({ player: slug, action }),
          }, token);
          resolve();
          location.reload();
        } catch (e) { reject(e); }
      });
    }),
  });
}

// § 6.1 — TEAM_OPT only; the Moves menu never offers this for a PLAYER_OPT at
// all (optionEligibility), so `decision`/`year` here are always a real team
// option. Unlike renounce, exercising or declining moves no cap dollars
// (§ 1.3 already counts the option year's salary before it's exercised) —
// so there's no cap-room fact sheet to show, just the eligibility/roster
// checks the validator actually reports.
function openOptionDialog(slug, bio, abbr, decision, year) {
  const name = displayNameFromBio(bio.name || slug);
  const verb = decision === 'accept' ? 'Exercise' : 'Decline';
  let eapsSelect;
  openConfirmModal({
    title: `${verb} ${name}’s ${year} team option?`,
    sub: decision === 'accept'
      ? `${abbr} keeps ${name} at the ${year} option salary. Checking against the rulebook…`
      : `${name} enters free agency for ${year} (§ 6.1). Checking against the rulebook…`,
    confirmLabel: verb,
    danger: decision === 'decline',
    render: async (body, ctl) => {
      ctl.setEnabled(false);

      // A Full Bird hold is 150% or 190% of his salary depending on which side
      // of EAPS it is (§ 3.10). Until the season has an EAPS, the owner says
      // which; the API suggests one from this season's average salary.
      let eapsWrap;
      // UFA vs RFA isn't asked: § 3.1 decides it from his experience, and the
      // checks below say which.
      if (decision === 'decline') {
        eapsWrap = document.createElement('div');
        eapsWrap.hidden = true;
        const eapsLabel = document.createElement('label');
        eapsLabel.textContent = `His salary vs ${year} EAPS (sets the cap hold, § 3.10)`;
        eapsSelect = document.createElement('select');
        [['', 'Choose…'], ['below', 'At or below EAPS (190% hold)'], ['above', 'Above EAPS (150% hold)']]
          .forEach(([v, l]) => {
            const opt = document.createElement('option'); opt.value = v; opt.textContent = l;
            eapsSelect.appendChild(opt);
          });
        eapsWrap.append(eapsLabel, eapsSelect);
        body.appendChild(eapsWrap);
      }

      const results = document.createElement('div');
      body.appendChild(results);

      const run = async () => {
        ctl.setEnabled(false);
        results.replaceChildren();
        const loading = document.createElement('div');
        loading.className = 'confirm-check ok';
        loading.textContent = 'Running § 6.1 checks…';
        results.appendChild(loading);

        let data;
        try {
          data = await apiFetchPublic('/api/validate/option', {
            player: slug, decision, option_type: 'TEAM_OPT', year,
            eaps_assumption: (eapsSelect && eapsSelect.value) || null,
          });
        } catch (e) {
          loading.className = 'confirm-check error';
          loading.textContent = `Could not validate: ${e.message}`;
          return;
        }
        loading.remove();

        const hold = (data.fact_sheet || {}).hold;
        if (eapsWrap && hold && hold.needs_eaps) {
          eapsWrap.hidden = false;
          if (!eapsSelect.value && hold.suggested) {
            eapsSelect.value = hold.suggested;   // re-runs with the suggestion
            return run();
          }
        }

        (data.checks || []).forEach(c => results.appendChild(checkRow(c)));

        if (!data.legal) {
          const stop = document.createElement('div');
          stop.className = 'confirm-check error';
          stop.textContent = `This ${decision} is not legal, so it cannot be submitted.`;
          results.appendChild(stop);
          return;   // confirm stays disabled
        }
        ctl.setEnabled(true);
      };
      if (eapsSelect) eapsSelect.addEventListener('change', run);
      await run();
    },
    onConfirm: () => new Promise((resolve, reject) => {
      withToken(async token => {
        try {
          await apiFetch('/api/self/option', {
            method: 'POST',
            body: JSON.stringify({
              player: slug, decision,
              eaps_assumption: (eapsSelect && eapsSelect.value) || null,
              description: `${abbr} ${decision}s ${name}’s ${year} team option`,
            }),
          }, token);
          resolve();
          location.reload();
        } catch (e) { reject(e); }
      });
    }),
  });
}

// § 5.1 — the two payment methods _apply_release implements: the original
// schedule (default) and the stretch, whose length the rule fixes. Both are
// drawn by /release-terms.js from the validate endpoint's fact sheet. Buying
// out with cap space has no implementation anywhere in the API.
function openReleaseDialog(slug, bio, abbr) {
  const name = displayNameFromBio(bio.name || slug);
  const surname = String(bio.name || '').split(',')[0].trim() || name;
  let stretchYears = () => null;
  openConfirmModal({
    title: `Release ${name}?`,
    sub: `${abbr} releases ${name} under § 5.1. Checking against the rulebook…`,
    confirmLabel: 'Release',
    danger: true,
    render: async (body, ctl) => {
      ctl.setEnabled(false);
      const loading = document.createElement('div');
      loading.className = 'confirm-check ok';
      loading.textContent = 'Running § 5.1 checks…';
      body.appendChild(loading);

      let data;
      try {
        [data] = await Promise.all([apiFetchPublic('/api/validate/release', { player: slug }), releaseTermsReady]);
      } catch (e) {
        loading.className = 'confirm-check error';
        loading.textContent = `Could not validate: ${e.message}`;
        return;
      }
      loading.remove();

      (data.checks || []).forEach(c => body.appendChild(checkRow(c)));

      if (!data.legal) {
        const stop = document.createElement('div');
        stop.className = 'confirm-check error';
        stop.textContent = 'This release is not legal, so it cannot be submitted.';
        body.appendChild(stop);
        return;   // confirm stays disabled
      }

      const terms = document.createElement('div');
      body.appendChild(terms);
      stretchYears = renderReleaseTerms(terms, data.fact_sheet);

      const confirmLabel = document.createElement('label');
      confirmLabel.textContent = `Type ${surname} to confirm`;
      const confirmInput = document.createElement('input');
      confirmInput.type = 'text'; confirmInput.autocomplete = 'off';
      body.append(confirmLabel, confirmInput);
      confirmInput.addEventListener('input', () => {
        ctl.setEnabled(confirmInput.value.trim().toLowerCase() === surname.toLowerCase());
      });
      confirmInput.focus();
    },
    onConfirm: () => new Promise((resolve, reject) => {
      withToken(async token => {
        try {
          await apiFetch('/api/self/release', {
            method: 'POST',
            body: JSON.stringify({
              player: slug,
              stretch_years: stretchYears(),
              description: `${abbr} release ${name}`,
            }),
          }, token);
          resolve();
          location.reload();
        } catch (e) { reject(e); }
      });
    }),
  });
}

// § 2.2 — the only case this needs no PDC involvement: a minimum contract
// matching the length of the existing two-way deal. Nothing is submitted;
// the preview endpoint shows exactly what the server would build (same
// figures, same helper POST /api/self/convert_twoway itself uses), so
// there's no client-side re-derivation of the minimum scale to get wrong.
function openConvertTwoWayDialog(slug, bio, abbr) {
  const name = displayNameFromBio(bio.name || slug);
  // § 2.2: Year 2 of a 2-year conversion may be guaranteed, a team option or
  // non-guaranteed. Keys match SELF_CONVERT_YEAR2_TERMS on the API.
  const YEAR2_TERMS = [
    ['guaranteed', 'Fully guaranteed'],
    ['team_option', 'Team option'],
    ['non_guaranteed', 'Non-guaranteed'],
  ];
  const YEAR2_TAG_LABEL = { TEAM_OPT: 'team option', NON_GTD: 'non-guaranteed' };
  let year2 = 'guaranteed';
  openConfirmModal({
    title: `Convert ${name} to a standard contract?`,
    sub: `${abbr} signs ${name} to a minimum contract matching their two-way deal's own length (§ 2.2). Checking against the rulebook…`,
    confirmLabel: 'Convert',
    danger: false,
    render: async (body, ctl) => {
      // The select survives a re-check; everything below it is redrawn.
      let year2Wrap = null;
      const results = document.createElement('div');
      body.appendChild(results);

      const check = async () => {
        ctl.setEnabled(false);
        results.innerHTML = '';
        const loading = document.createElement('div');
        loading.className = 'confirm-check ok';
        loading.textContent = 'Running § 2.2 checks…';
        results.appendChild(loading);

        let data;
        try {
          const res = await fetch(`/api/self/convert_twoway/preview/${encodeURIComponent(slug)}?year2=${year2}`);
          if (!res.ok) {
            const j = await res.json().catch(() => ({}));
            throw new Error(typeof j.detail === 'string' ? j.detail : `Request failed (${res.status})`);
          }
          data = await res.json();
        } catch (e) {
          loading.className = 'confirm-check error';
          loading.textContent = `Could not validate: ${e.message}`;
          return;
        }
        loading.remove();

        const seasons = Object.keys(data.salaries || {});
        if (seasons.length === 2 && !year2Wrap) {
          year2Wrap = document.createElement('div');
          const label = document.createElement('label');
          label.textContent = `Year 2 (${seasons[1]})`;
          const sel = document.createElement('select');
          YEAR2_TERMS.forEach(([v, l]) => {
            const opt = document.createElement('option'); opt.value = v; opt.textContent = l;
            sel.appendChild(opt);
          });
          sel.addEventListener('change', () => { year2 = sel.value; check(); });
          year2Wrap.append(label, sel);
          body.insertBefore(year2Wrap, results);
        }

        const facts = document.createElement('div'); facts.className = 'confirm-facts';
        Object.entries(data.salaries || {}).forEach(([season, amount]) => {
          let tag = YEAR2_TAG_LABEL[(data.cap_holds || {})[season]];
          const gtdDate = (data.guarantee_dates || {})[season];
          if (tag && gtdDate) tag += ` until ${gtdDate}`;
          facts.appendChild(factRow(season, formatSalary(parseSalaryNum(amount)) + (tag ? ` (${tag})` : '')));
        });
        results.appendChild(facts);

        (data.checks || []).forEach(c => results.appendChild(checkRow(c)));

        if (!data.legal) {
          const stop = document.createElement('div');
          stop.className = 'confirm-check error';
          stop.textContent = 'This conversion is not legal, so it cannot be submitted.';
          results.appendChild(stop);
          return;   // confirm stays disabled
        }
        ctl.setEnabled(true);
      };
      await check();
    },
    onConfirm: () => new Promise((resolve, reject) => {
      withToken(async token => {
        try {
          await apiFetch('/api/self/convert_twoway', {
            method: 'POST',
            body: JSON.stringify({ player: slug, year2, description: `${abbr} converts ${name} to a standard contract` }),
          }, token);
          resolve();
          location.reload();
        } catch (e) { reject(e); }
      });
    }),
  });
}

// § 7.1 — 1st-round only, same "server builds it, nothing submitted" shape
// as two-way conversion: the rookie scale is deterministic (120% of the NBA
// scale for the slot, 4 years, Years 3-4 as team options), so there's
// nothing for the owner to choose.
function openSignPickDialog(slug, bio, abbr) {
  const name = displayNameFromBio(bio.name || slug);
  openConfirmModal({
    title: `Sign ${name} to the rookie scale?`,
    sub: `${abbr} signs ${name} to their § 7.1 rookie-scale contract. Checking against the rulebook…`,
    confirmLabel: 'Sign',
    danger: false,
    render: async (body, ctl) => {
      ctl.setEnabled(false);
      const loading = document.createElement('div');
      loading.className = 'confirm-check ok';
      loading.textContent = 'Running § 7.1 checks…';
      body.appendChild(loading);

      let data;
      try {
        const res = await fetch(`/api/self/sign_pick/preview/${encodeURIComponent(slug)}`);
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(typeof j.detail === 'string' ? j.detail : `Request failed (${res.status})`);
        }
        data = await res.json();
      } catch (e) {
        loading.className = 'confirm-check error';
        loading.textContent = `Could not validate: ${e.message}`;
        return;
      }
      loading.remove();

      const facts = document.createElement('div'); facts.className = 'confirm-facts';
      Object.entries(data.salaries || {}).forEach(([season, amount]) => {
        const tag = data.cap_holds && data.cap_holds[season];
        facts.appendChild(factRow(season, formatSalary(parseSalaryNum(amount)) + (tag ? ` (${tag})` : '')));
      });
      body.appendChild(facts);

      (data.checks || []).forEach(c => body.appendChild(checkRow(c)));

      if (!data.legal) {
        const stop = document.createElement('div');
        stop.className = 'confirm-check error';
        stop.textContent = 'This signing is not legal, so it cannot be submitted.';
        body.appendChild(stop);
        return;   // confirm stays disabled
      }
      ctl.setEnabled(true);
    },
    onConfirm: () => new Promise((resolve, reject) => {
      withToken(async token => {
        try {
          await apiFetch('/api/self/sign_pick', {
            method: 'POST',
            body: JSON.stringify({ player: slug, description: `${abbr} signs ${name} to the rookie scale` }),
          }, token);
          resolve();
          location.reload();
        } catch (e) { reject(e); }
      });
    }),
  });
}

// § 7.1 / § 7.4 — keep an unsigned pick's rights past the signing deadline.
// Nothing about the player changes (still draft rights, no hold, off the 15);
// what's recorded is the grounds, which is what a reviewer checks. The checks
// re-run as the owner picks a basis and types the reason, since both change
// the verdict.
function openStashDialog(slug, bio, abbr) {
  const name = displayNameFromBio(bio.name || slug);
  let basisSel, noteInput;
  openConfirmModal({
    title: `Stash ${name}?`,
    sub: `${abbr} keeps ${name}'s draft rights without signing him. He stays off the roster count and carries no cap hold.`,
    confirmLabel: 'Stash',
    danger: false,
    render: (body, ctl) => {
      ctl.setEnabled(false);
      if (bio.stash) {
        body.appendChild(factRow('Current stash',
          `§ ${bio.stash.basis} · ${bio.stash.date || bio.stash.season}`));
      }
      const l1 = document.createElement('label');
      l1.textContent = 'Grounds';
      basisSel = makeSelect([
        { value: '7.4', label: '§ 7.4 — under contract overseas' },
        { value: '7.1', label: '§ 7.1 — not in 2K and sitting out' },
      ], (bio.stash && bio.stash.basis) || '7.4');
      const l2 = document.createElement('label');
      l2.textContent = 'Why he qualifies';
      noteInput = document.createElement('input');
      noteInput.type = 'text';
      noteInput.placeholder = 'e.g. Real Madrid, contract through 2028';
      const checksEl = document.createElement('div');
      body.append(l1, basisSel, l2, noteInput, checksEl);

      let seq = 0, timer = null;
      const run = async () => {
        const mine = ++seq;
        ctl.setEnabled(false);
        let data;
        try {
          data = await apiFetchPublic('/api/validate/stash',
            { player: slug, basis: basisSel.value, note: noteInput.value });
        } catch (e) {
          if (mine !== seq) return;
          checksEl.innerHTML = '';
          const d = document.createElement('div');
          d.className = 'confirm-check error';
          d.textContent = `Could not validate: ${e.message}`;
          checksEl.appendChild(d);
          return;
        }
        if (mine !== seq) return;
        checksEl.innerHTML = '';
        (data.checks || []).forEach(c => checksEl.appendChild(checkRow(c)));
        ctl.setEnabled(!!data.legal);
      };
      const later = () => { clearTimeout(timer); timer = setTimeout(run, 300); };
      basisSel.addEventListener('change', run);
      noteInput.addEventListener('input', later);
      run();
      noteInput.focus();
    },
    onConfirm: () => new Promise((resolve, reject) => {
      withToken(async token => {
        try {
          await apiFetch('/api/self/stash', {
            method: 'POST',
            body: JSON.stringify({ player: slug, basis: basisSel.value, note: noteInput.value.trim(),
              description: `${abbr} stashes ${name}` }),
          }, token);
          resolve();
          location.reload();
        } catch (e) { reject(e); }
      });
    }),
  });
}

async function apiFetchPublic(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try { const j = await res.json(); if (typeof j.detail === 'string') detail = j.detail; } catch {}
    throw new Error(detail);
  }
  return res.json();
}

function openBlockDialog(slug, bio, abbr, onBlock, currentNotes, afterChange) {
  const name = displayNameFromBio(bio.name || slug);
  let notesInput;
  openConfirmModal({
    title: onBlock ? `Remove ${name} from the trade block?` : `Put ${name} on the trade block?`,
    sub: onBlock
      ? `${name} stops being listed as available in the trade hub.`
      : `${name} is listed as available in the trade hub. This is a listing only — it moves no salary and makes no trade.`,
    confirmLabel: onBlock ? 'Remove' : 'Add to block',
    danger: false,
    render: (body, ctl) => {
      ctl.setEnabled(true);
      if (onBlock) return;
      const label = document.createElement('label');
      label.textContent = 'Note for other teams (optional)';
      notesInput = document.createElement('input');
      notesInput.type = 'text';
      notesInput.placeholder = 'e.g. looking for a wing / expiring';
      notesInput.value = currentNotes || '';
      body.append(label, notesInput);
      notesInput.focus();
    },
    onConfirm: () => new Promise((resolve, reject) => {
      withToken(async token => {
        try {
          const url = `/api/trading-block/${abbr}/player/${encodeURIComponent(slug)}`;
          if (onBlock) await apiFetch(url, { method: 'DELETE' }, token);
          else await apiFetch(url, { method: 'PUT', body: JSON.stringify({ notes: (notesInput?.value || '').trim() }) }, token);
          afterChange(!onBlock, (notesInput?.value || '').trim());
          resolve();
        } catch (e) { reject(e); }
      });
    }),
  });
}

function openMovesMenu(anchor, slug, bio, abbr, blockState, afterBlockChange, poextEntry) {
  document.querySelectorAll('.move-menu').forEach(m => m.remove());
  const menu = document.createElement('div');
  menu.className = 'move-menu';

  const head = document.createElement('div');
  head.className = 'move-menu-head';
  head.textContent = displayNameFromBio(bio.name || slug);
  menu.appendChild(head);

  const close = () => { menu.remove(); document.removeEventListener('click', onDoc, true); };
  const onDoc = e => { if (!menu.contains(e.target) && e.target !== anchor) close(); };

  const addItem = (label, { enabled, why, danger, onClick }) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (danger) b.className = 'danger';
    b.disabled = !enabled;
    if (enabled) b.addEventListener('click', () => { close(); onClick(); });
    menu.appendChild(b);
    if (!enabled && why) {
      const w = document.createElement('span');
      w.className = 'move-menu-why';
      w.textContent = why;
      menu.appendChild(w);
    }
  };

  if (canStartTrade()) {
    addItem('Start a trade', { enabled: true, onClick: () => { location.href = tradeHref(`${abbr}|${slug}`); } });
  }

  const onBlock = blockState.on;
  addItem(onBlock ? 'Remove from trade block' : 'Add to trade block', {
    enabled: canEditTradeBlock(abbr),
    why: 'Only this team’s front office can edit the trade block.',
    onClick: () => openBlockDialog(slug, bio, abbr, onBlock, blockState.notes, afterBlockChange),
  });

  // § 3.10: a UFA/RFA cap hold is renounceable, and so are unsigned draft
  // rights (§ 7.1). A player under contract is released (§ 5.1); one with a
  // live option has it declined first (§ 6.1).
  const elig = renounceEligibility(bio);
  const owner = canRenounce(abbr);
  addItem('Renounce…', {
    enabled: elig.ok && owner,
    danger: true,
    why: !owner ? 'Only the team’s front office can renounce.' : elig.why,
    onClick: () => openRenounceDialog(slug, bio, abbr),
  });

  // A new contract for a free agent is an offer on /free-agency, never a move
  // made here: it goes to the PDC like any other bid, Bird Rights included.
  // Shown for the holds renounce would accept, since those are the team's
  // free agents; whether the board is taking offers is /free-agency's call.
  if (elig.ok && (elig.holdType === 'UFA' || elig.holdType === 'RFA')) {
    addItem('Make an offer…', {
      enabled: canEditTradeBlock(abbr),
      why: 'Only this team’s front office can make an offer.',
      onClick: () => { location.href = `/free-agency/?player=${encodeURIComponent(slug)}&team=${abbr}`; },
    });
  }

  // § 3.1 — the qualifying offer, same owner gate. Withdrawing one is how a
  // team lets an RFA go unrestricted without renouncing his Bird Rights.
  const qo = qoEligibility(bio);
  if (qo.relevant) {
    addItem('Extend qualifying offer…', {
      enabled: qo.extend.ok && owner,
      why: !owner ? 'Only the team’s front office can make a qualifying offer.' : qo.extend.why,
      onClick: () => openQualifyingOfferDialog(slug, bio, abbr, 'extend'),
    });
    addItem('Withdraw qualifying offer…', {
      enabled: qo.withdraw.ok && owner,
      danger: true,
      why: !owner ? 'Only the team’s front office can withdraw a qualifying offer.' : qo.withdraw.why,
      onClick: () => openQualifyingOfferDialog(slug, bio, abbr, 'withdraw'),
    });
  }

  // § 6.1 — TEAM_OPT is the team's own unilateral call, same owner gate as
  // renounce. A PLAYER_OPT is never offered here at all (optionEligibility) —
  // that decision is PDC's, and the team never initiates it.
  const optElig = optionEligibility(bio);
  addItem('Exercise team option…', {
    enabled: optElig.ok && owner,
    why: !owner ? 'Only the team’s front office can act on a team option.' : optElig.why,
    onClick: () => openOptionDialog(slug, bio, abbr, 'accept', optElig.year),
  });
  addItem('Decline team option…', {
    enabled: optElig.ok && owner,
    danger: true,
    why: !owner ? 'Only the team’s front office can act on a team option.' : optElig.why,
    onClick: () => openOptionDialog(slug, bio, abbr, 'decline', optElig.year),
  });

  // § 5.1 — same owner gate; a player with nothing real left to release
  // (only a UFA/RFA/TEAM_OPT hold) is renounced instead (releaseEligibility).
  const relElig = releaseEligibility(bio);
  addItem('Release…', {
    enabled: relElig.ok && owner,
    danger: true,
    why: !owner ? 'Only the team’s front office can release.' : relElig.why,
    onClick: () => openReleaseDialog(slug, bio, abbr),
  });

  // § 2.2 — same owner gate. Only the like-for-like minimum case is offered
  // here at all; anything else needs the PDC pitch-and-bid process, same
  // split as options/releases route their non-self-serve case elsewhere.
  const twElig = twoWayEligibility(bio);
  addItem('Convert to standard contract…', {
    enabled: twElig.ok && owner,
    why: !owner ? 'Only the team’s front office can act on a two-way contract.' : twElig.why,
    onClick: () => openConvertTwoWayDialog(slug, bio, abbr),
  });

  // § 7.1 — same owner gate. Only a 1st-round pick is offered here; a
  // 2nd-rounder still needs the office form (signPickEligibility).
  const spElig = signPickEligibility(bio);
  addItem('Sign to rookie scale…', {
    enabled: spElig.ok && owner,
    why: !owner ? 'Only the team’s front office can sign a draft pick.' : spElig.why,
    onClick: () => openSignPickDialog(slug, bio, abbr),
  });

  // § 7.1 / § 7.4 — same owner gate. Offered for any unsigned pick, either
  // round; the grounds are checked in the dialog.
  const stElig = stashEligibility(bio);
  addItem(bio.stash ? 'Update stash…' : 'Stash draft rights…', {
    enabled: stElig.ok && owner,
    why: !owner ? 'Only the team’s front office can stash a draft pick.' : stElig.why,
    onClick: () => openStashDialog(slug, bio, abbr),
  });

  // § 6.2 — same "team role, not owner-tenure" gate as the trade block, since
  // proposing an extension is a front-office move, not one that touches a
  // player's actual contract state the way renounce does. Deep-links into
  // /extensions rather than duplicating the proposal form here — that page is
  // also where a proposal's status (returned for revision, voided, decided)
  // lives, so it's the one place to go either way, not a second entry point
  // with its own copy of the form.
  addItem('Propose extension…', {
    enabled: canEditTradeBlock(abbr) && !!(poextEntry && poextEntry.eligible),
    why: !canEditTradeBlock(abbr) ? 'Only this team’s front office can propose an extension.'
       : (poextEntry ? poextEntry.reason : 'Not eligible for an extension right now.'),
    onClick: () => { location.href = `/extensions/?player=${encodeURIComponent(slug)}`; },
  });

  document.body.appendChild(menu);
  const r = anchor.getBoundingClientRect();
  const mr = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - mr.width - 8))}px`;
  menu.style.top = `${r.bottom + 4 + mr.height > window.innerHeight ? Math.max(8, r.top - mr.height - 4) : r.bottom + 4}px`;
  setTimeout(() => document.addEventListener('click', onDoc, true), 0);
}


// Any § 3.15 offer sheet this team is on either side of. Shown to everyone, not
// just the teams involved — an unresolved offer is exactly the state that used
// to go unnoticed, and the offering team is carrying a real cap hold for it.
function renderOfferSheetBanner(offers) {
  const el = document.getElementById('offer-sheet-banner');
  if (!el || !offers.length) return;
  el.style.display = '';
  el.innerHTML = offers.map(o => {
    const offering = o.offering_team === abbr;
    const who = `<a href="/players/?p=${o.player}">${o.player_name || o.player}</a>`;
    const line = offering
      ? `Offer sheet out for <b>${who}</b> — ${o.retaining_team} has the right to match.`
      : `<b>${o.offering_team}</b> has an offer sheet out for <b>${who}</b> — ${abbr} must decide whether to match.`;
    const cost = offering
      ? `Holding ${formatSalary(o.hold)} against the cap until it's resolved (§ 3.15).`
      : `${o.offering_team} is holding ${formatSalary(o.hold)} against their cap until this is resolved.`;
    return `<div class="offer-banner${o.overdue ? ' overdue' : ''}">
      ${line}${o.overdue ? ' <span class="tag">overdue</span>' : ''}
      <span class="meta">${cost} Offered ${o.date}${o.deadline ? ` · due ${o.deadline}` : ''} ·
        <a href="/transactions">resolve on the Transactions page</a></span>
    </div>`;
  }).join('');
}

// Trades this team is in that aren't decided yet.
// Only the team's own front office sees it: GET /api/trade-requests answers
// the parties and the committee, nobody else. Decided requests drop off here
// and stay in the TRC page's history. Each links to its own trade page.
// ── The top of the page: hero record, next game, owner panel, season ───────
// Everything here comes from GET /api/home/team/{abbr} (the homepage team
// card's one request) plus the bios and OVRs the page already loaded. The
// cap figures are cap history's, computed by the API's own helpers, so this
// does no cap math.
// ── Front Office: Trade Block and Staffing ───────────────────────────────────
// The Trade Block tab is the quick version of /trade's desk: each player's
// stance and note, and the team's direction. One player is saved at a time
// (PUT/DELETE /api/trading-block/{team}/player|off-limits/{slug}), so it can
// never wipe what the desk saved. Picks and what the team wants back stay on
// /trade. A visitor sees what is listed, read-only.
const TB_STANCES = [['', 'Not listed'], ['listening', 'Listening'], ['shopping', 'Shopping'], ['off_limits', 'Off limits']];
const TB_DIRECTIONS = { buying: 'Buying', retooling: 'Retooling', selling: 'Selling' };
const TB_CHIP = { shopping: 'ui-chip ui-chip--accent', listening: 'ui-chip', off_limits: 'ui-chip ui-chip--danger' };

function renderTradeBlockTab({ abbr, block, biosData, rosterRows, currentOvr, attributesData }) {
  const wrap = document.getElementById('tb-wrap');
  const canEdit = canEditTradeBlock(abbr);
  document.getElementById('tb-full').href = canEdit ? '/trade/#desk' : '/trade/#teams';
  document.getElementById('tb-full').textContent = canEdit ? 'Open the full desk' : 'Open in the trade hub';
  block = block || {};
  const listed = block.players || [];
  const off = (block.off_limits && block.off_limits.players) || [];
  const picks = block.picks || [];
  const motive = block.motive || null;

  // Display name (lowercased, as the API matches) -> {stance, notes}.
  const byName = new Map();
  listed.forEach(e => byName.set((e.player || '').toLowerCase(), { stance: e.stance || 'listening', notes: e.notes || '' }));
  off.forEach(e => byName.set((e.player || '').toLowerCase(), { stance: 'off_limits', notes: e.notes || '' }));
  const players = rosterRows
    .map(r => r.SLUG && biosData[r.SLUG] ? { slug: r.SLUG, bio: biosData[r.SLUG] } : null)
    .filter(p => p && p.bio.type !== 'dead')
    .map(p => ({ ...p, name: displayNameFromBio(p.bio.name || p.slug), ovr: currentOvr[p.slug] ?? null,
      pos: primaryPos(p.bio, attributesData[p.slug]),
      state: byName.get(blockNameFor(p.bio).toLowerCase()) || { stance: '', notes: '' } }))
    .sort((a, b) => (b.ovr ?? 0) - (a.ovr ?? 0));
  const pickLabel = p => `${p.year} ${p.round}${p.team && p.team !== 'Own' && p.team !== abbr ? ` (from ${p.team})` : ''}`;

  wrap.replaceChildren();
  if (!canEdit) {
    const stand = document.createElement('div');
    stand.className = 'tb-stand';
    if (motive && (motive.direction || motive.note)) {
      if (motive.direction) {
        const c = document.createElement('span'); c.className = 'ui-chip ui-chip--accent';
        c.textContent = TB_DIRECTIONS[motive.direction] || motive.direction;
        stand.append(c);
      }
      if (motive.note) { const n = document.createElement('span'); n.textContent = motive.note; stand.append(n); }
      wrap.append(stand);
    }
    const section = (title, rows) => {
      if (!rows.length) return;
      const h = document.createElement('h3'); h.className = 'tb-h3'; h.textContent = title;
      const ul = document.createElement('ul'); ul.className = 'tb-list';
      rows.forEach(({ link, label, stance, notes }) => {
        const li = document.createElement('li');
        const name = link ? document.createElement('a') : document.createElement('span');
        if (link) name.href = link;
        name.textContent = label;
        const chip = document.createElement('span'); chip.className = TB_CHIP[stance] || 'ui-chip';
        chip.textContent = (TB_STANCES.find(s => s[0] === stance) || [, ''])[1];
        li.append(name, chip);
        if (notes) { const n = document.createElement('span'); n.className = 'tb-note'; n.textContent = notes; li.append(n); }
        ul.append(li);
      });
      wrap.append(h, ul);
    };
    const playerRow = p => ({ link: `/players/?p=${encodeURIComponent(p.slug)}`, label: p.name, ...p.state });
    section('Available', players.filter(p => p.state.stance && p.state.stance !== 'off_limits').map(playerRow));
    section('Picks', picks.map(p => ({ label: pickLabel(p), stance: p.stance || 'listening', notes: p.notes || '' })));
    section('Off limits', players.filter(p => p.state.stance === 'off_limits').map(playerRow));
    if (!wrap.querySelector('.tb-list')) {
      const e = document.createElement('p'); e.className = 'tb-empty'; e.textContent = 'Nothing on the block.';
      wrap.append(e);
    }
    return;
  }

  // The team's own front office (or an admin): edit in place.
  const stand = document.createElement('div');
  stand.className = 'tb-stand';
  const label = document.createElement('span'); label.className = 'tb-stand-label'; label.textContent = 'Direction';
  const seg = document.createElement('div');
  seg.className = 'ui-segmented'; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Direction');
  const save = document.createElement('span');
  save.className = 'tb-save'; save.setAttribute('role', 'status');
  save.textContent = 'Changes save as you make them';
  const said = (text, err) => { save.textContent = text; save.classList.toggle('err', !!err); };
  let current = (motive && motive.direction) || null;
  const drawSeg = () => seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.v || null) === current)));
  [['', 'Not set'], ...Object.entries(TB_DIRECTIONS)].forEach(([v, text]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.v = v; b.textContent = text;
    b.addEventListener('click', () => {
      const was = current;
      current = v || null;
      drawSeg();
      said('Saving…');
      withToken(async token => {
        try {
          // The motive PUT replaces it whole, so send back what /trade set too.
          const m = block.motive || {};
          const res = await apiFetch(`/api/trading-block/${abbr}/motive`, { method: 'PUT', body: JSON.stringify({
            direction: current, salary: m.salary || null, wants_positions: m.wants_positions || [],
            wants_assets: m.wants_assets || [], note: m.note || '' }) }, token);
          block.motive = res.motive;
          said('Saved');
        } catch (e) { current = was; drawSeg(); said(e.message || 'Couldn’t save', true); }
      });
    });
    seg.append(b);
  });
  drawSeg();
  stand.append(label, seg, save);

  const tw = document.createElement('div'); tw.className = 'ui-table-wrap';
  const table = document.createElement('table'); table.className = 'ui-table tb-table';
  table.innerHTML = '<thead><tr><th>Player</th><th>Pos</th><th class="num">OVR</th><th>Stance</th><th>Note</th></tr></thead>';
  const tbody = table.createTBody();
  players.forEach(p => {
    const tr = tbody.insertRow();
    const tdN = tr.insertCell();
    const a = document.createElement('a'); a.href = `/players/?p=${encodeURIComponent(p.slug)}`; a.textContent = p.name;
    tdN.append(a);
    tr.insertCell().textContent = p.pos;
    const tdO = tr.insertCell(); tdO.className = 'num'; tdO.textContent = p.ovr ?? '—';
    const sel = document.createElement('select');
    sel.className = 'ui-select';
    sel.setAttribute('aria-label', `Stance for ${p.name}`);
    TB_STANCES.forEach(([v, text]) => { const o = new Option(text, v); o.selected = v === p.state.stance; sel.add(o); });
    tr.insertCell().append(sel);
    const note = document.createElement('input');
    note.className = 'ui-input'; note.type = 'text'; note.maxLength = 120;
    note.placeholder = 'Note for other teams';
    note.setAttribute('aria-label', `Note on ${p.name}`);
    note.value = p.state.notes;
    note.disabled = !p.state.stance;
    tr.insertCell().append(note);

    const write = (stance, notes) => {
      const prev = { ...p.state };
      p.state = { stance, notes };
      note.disabled = !stance;
      said('Saving…');
      withToken(async token => {
        try {
          const slug = encodeURIComponent(p.slug);
          if (!stance) await apiFetch(`/api/trading-block/${abbr}/player/${slug}`, { method: 'DELETE' }, token);
          else if (stance === 'off_limits') await apiFetch(`/api/trading-block/${abbr}/off-limits/${slug}`, { method: 'PUT', body: JSON.stringify({ notes }) }, token);
          else await apiFetch(`/api/trading-block/${abbr}/player/${slug}`, { method: 'PUT', body: JSON.stringify({ stance, notes }) }, token);
          said(`Saved ${p.name}`);
        } catch (e) {
          p.state = prev; sel.value = prev.stance; note.value = prev.notes; note.disabled = !prev.stance;
          said(e.message || 'Couldn’t save', true);
        }
      });
    };
    sel.addEventListener('change', () => write(sel.value, note.value.trim()));
    note.addEventListener('change', () => { if (p.state.stance) write(p.state.stance, note.value.trim()); });
  });
  tw.append(table);
  wrap.append(stand, tw);

  const pk = document.createElement('p');
  pk.className = 'tb-empty';
  pk.textContent = picks.length
    ? `Picks on the block: ${picks.map(pickLabel).join(', ')}. Picks, payroll and what you want back are on the full desk.`
    : 'Picks, payroll and what you want back are on the full desk.';
  wrap.append(pk);
}

const STAFF_ROLES = [['gm', 'General Manager'], ['coach', 'Coach']];

// Staffing: the team's front office marks it as hiring a GM or a coach, with a
// note. A notice only; it changes no one's tenure. The openings show on the
// members page's Teams tab, not here, so only the front office sees this tab.
function renderStaffingTab(abbr, entry) {
  if (!canEditTradeBlock(abbr)) return;
  document.querySelector('#office-subnav [data-osub="staffing"]').hidden = false;
  if (location.hash === '#staffing') goToSection('staffing');
  const wrap = document.getElementById('staffing-wrap');
  wrap.replaceChildren();

  const form = document.createElement('form');
  form.className = 'staff-form';
  const intro = document.createElement('p'); intro.className = 'tb-empty';
  intro.innerHTML = 'Mark an opening and it shows on the <a href="/members/?view=teams">members page</a>, under Teams. It hires no one by itself.';
  const boxes = document.createElement('div'); boxes.className = 'staff-roles';
  const checks = {};
  STAFF_ROLES.forEach(([k, l]) => {
    const lab = document.createElement('label');
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!(entry && entry[k]);
    checks[k] = cb;
    lab.append(cb, document.createTextNode(`Hiring a ${l}`));
    boxes.append(lab);
  });
  const note = document.createElement('textarea');
  note.className = 'ui-textarea'; note.rows = 3; note.maxLength = 300;
  note.placeholder = 'What you’re looking for, and how to reach you (optional)';
  note.setAttribute('aria-label', 'Note on the opening');
  note.value = (entry && entry.note) || '';
  const actions = document.createElement('div'); actions.className = 'staff-actions';
  const btn = document.createElement('button'); btn.type = 'submit'; btn.className = 'ui-btn ui-btn--primary ui-btn--sm'; btn.textContent = 'Save';
  const status = document.createElement('span'); status.className = 'tb-save'; status.setAttribute('role', 'status');
  status.style.marginLeft = '0';
  actions.append(btn, status);
  form.append(intro, boxes, note, actions);
  form.addEventListener('submit', e => {
    e.preventDefault();
    btn.disabled = true; status.textContent = 'Saving…'; status.classList.remove('err');
    withToken(async token => {
      try {
        const res = await apiFetch(`/api/staffing/${abbr}`, { method: 'PUT', body: JSON.stringify({
          gm: checks.gm.checked, coach: checks.coach.checked, note: note.value }) }, token);
        note.value = (res.staffing && res.staffing.note) || '';
        status.textContent = res.staffing ? 'Saved. The opening shows on the members and join pages.' : 'Saved. Not hiring.';
      } catch (err) { status.textContent = err.message || 'Couldn’t save'; status.classList.add('err'); }
      btn.disabled = false;
    });
  });
  wrap.append(form);
}

const _etDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
const _shortDay = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const _ordinal = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
const _logoSrc = t => `/logos/sm/logo-${String(t).toLowerCase()}.webp`;
const _headshot = slug => `/api/players/${encodeURIComponent(slug)}/headshot`;

function renderSeasonTop(home, { openOffers, poextEligible, myBlockEntries, calendar, biosData, currentOvr }) {
  const esc = NBN.esc;
  const grid = document.getElementById('season-grid');
  if (!home) { grid.innerHTML = '<div class="status">Couldn’t load this season.</div>'; return; }
  const today = _etDate.format(new Date());
  const season = home.season;
  const lines = home.lines || {};
  const bios = biosData || {};
  const pname = s => nbnPlayerName((bios[s] || {}).name || s);
  const money = n => compactContractMoney(n || 0);

  // Results, from this team's side.
  const res = (home.results || []).slice().sort((a, b) => a.date.localeCompare(b.date)).map(r => {
    const h = r.home_team === abbr, us = h ? r.home_score : r.away_score, them = h ? r.away_score : r.home_score;
    return { ...r, home: h, us, them, opp: h ? r.away_team : r.home_team, won: us > them, margin: us - them };
  });
  const standings = (home.standings || []).filter(r => r.SEASON === season);
  const me = standings.find(r => r.TEAM === abbr) || {};
  const [conf, seed] = String(me.SEED || '').split('-');
  let streak = '';
  if (res.length) {
    const last = res[res.length - 1].won; let n = 0;
    for (let i = res.length - 1; i >= 0 && res[i].won === last; i--) n++;
    streak = (last ? 'W' : 'L') + n;
  }
  const played = new Set(res.map(r => `${r.date}|${r.away_team}|${r.home_team}`));
  const next = (home.games || []).filter(g => g.date >= today && !played.has(`${g.date}|${g.away_team}|${g.home_team}`))
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const nextOpp = next ? (next.home_team === abbr ? next.away_team : next.home_team) : null;
  const previewHref = next ? `/preview/?away=${next.away_team}&home=${next.home_team}&date=${next.date}` : '';

  // Hero: this season's record and the next game.
  document.getElementById('hero-record').innerHTML = (me.W != null ? `
    <span class="big">${esc(me.W)}–${esc(me.L)}</span>
    ${seed ? `<span class="stat"><b>${_ordinal(+seed)}</b><span>in the ${esc(conf)}</span></span>` : ''}
    ${streak ? `<span class="stat"><b>${streak}</b><span>streak</span></span>` : ''}
    ${me.DIFF ? `<span class="stat"><b>${+me.DIFF > 0 ? '+' : ''}${esc(me.DIFF)}</b><span>point diff</span></span>` : ''}` : '');
  if (next) document.getElementById('hero-next').innerHTML = `<a class="tn-next" href="${previewHref}">
    <div class="lbl">Next game</div>
    <div class="match">${next.home_team === abbr ? 'vs' : '@'} <img src="${_logoSrc(nextOpp)}" alt=""> ${esc(nextOpp)}</div>
    <div class="when">${_shortDay(next.date)}${next.arena ? ' · ' + esc(next.arena) : ''}</div>
    <div class="go">Game preview</div></a>`;
  document.getElementById('season-title').innerHTML = `${esc(season)} Season <small>${res.length} game${res.length === 1 ? '' : 's'}</small>`;

  // Season dashboard.
  const last10 = res.slice(-10);
  const maxM = Math.max(10, ...last10.map(r => Math.abs(r.margin)));
  const bars = last10.map(r => {
    const bar = `<div class="bar ${r.won ? 'w' : 'l'}" style="height:${Math.max(6, Math.round(Math.abs(r.margin) / maxM * 100))}%"></div>`;
    return `<a href="/boxscores/?date=${r.date}&game=${r.away_team}-${r.home_team}" title="${r.won ? 'W' : 'L'} ${r.us}–${r.them} ${r.home ? 'vs' : '@'} ${r.opp}, ${_shortDay(r.date)}">
      <div class="half top">${r.won ? bar : ''}</div><div class="half bot">${r.won ? '' : bar}</div></a>`;
  }).join('');
  const axis = last10.map(r => `<span title="${r.home ? 'vs' : 'at'} ${r.opp}">${r.home ? '' : '<i class="at">@</i>'}${r.opp}</span>`).join('');
  const rec = arr => `${arr.filter(r => r.won).length}–${arr.filter(r => !r.won).length}`;
  const confRows = standings.filter(r => String(r.SEED).startsWith(conf + '-')).sort((a, b) => +a.SEED_NUM - +b.SEED_NUM);
  const at = confRows.findIndex(r => r.TEAM === abbr);
  const from = Math.max(0, Math.min(at - 3, confRows.length - 7));
  // Games back from the team furthest ahead on games, as /standings does.
  const best = Math.max(...confRows.map(r => +r.W - +r.L));
  const gb = r => { const v = (best - (+r.W - +r.L)) / 2; return v ? String(v) : '—'; };
  const stand = confRows.slice(from, from + 7).map(r => `<tr class="${r.TEAM === abbr ? 'me' : ''}${+r.SEED_NUM === 6 || +r.SEED_NUM === 10 ? ' cut' : ''}">
    <td class="r seed">${esc(r.SEED_NUM)}</td><td><a href="/teams/${r.TEAM}/"><img src="${_logoSrc(r.TEAM)}" alt="">${esc(r.TEAM)}</a></td>
    <td class="r">${esc(r.W)}–${esc(r.L)}</td><td class="r">${gb(r)}</td></tr>`).join('');
  const withGames = Object.keys(lines).filter(s => lines[s] && lines[s].gp);
  const top = k => withGames.slice().sort((a, b) => lines[b][k] - lines[a][k])[0];
  const leaders = [['pts', 'Points'], ['reb', 'Rebounds'], ['ast', 'Assists']].map(([k, label]) => {
    const s = top(k); if (!s) return '';
    return `<a class="tn-leader" href="/players/?p=${s}"><img src="${_headshot(s)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
      <div class="v">${lines[s][k].toFixed(1)}</div><div class="k">${label}</div><div class="n">${esc(pname(s))}</div></a>`;
  }).join('');
  const myFive = (home.five || {}).players || [];
  const opp = home.opponent || {};
  const theirFive = (opp.five || {}).players || [];
  const fiveCell = (p, other, side) => {
    if (!p) return `<div class="p ${side}">—</div>`;
    const edge = other && p.ovr > other.ovr ? ' edge' : '';
    const n = esc(nbnPlayerName(p.name));
    return `<div class="p ${side}${edge}">${side === 'r' ? `<b>${p.ovr ?? '—'}</b> ${n}` : `${n} <b>${p.ovr ?? '—'}</b>`}</div>`;
  };
  const fives = nextOpp ? `<div class="tn-fives"><div class="hd">${abbr}</div><div></div><div class="hd r">${esc(opp.team || nextOpp)}</div>
    ${DEPTH_SLOTS.map((pos, k) => fiveCell(myFive[k], theirFive[k], 'l') + `<div class="pos">${pos}</div>` + fiveCell(theirFive[k], myFive[k], 'r')).join('')}</div>`
    : '<div class="status">No game left on the schedule</div>';
  const injured = (home.injuries || {}).players || [];
  grid.innerHTML = `
    <div class="tn-card span-7"><h3>Form · last ${last10.length}<a href="#schedule" data-goto="schedule">Full schedule</a></h3>
      ${last10.length ? `<div class="tn-form">${bars}</div><div class="tn-form-axis">${axis}</div>` : '<div class="status">No games yet</div>'}
      <div class="tn-form-sum"><span>Home <b>${rec(res.filter(r => r.home))}</b></span><span>Road <b>${rec(res.filter(r => !r.home))}</b></span>
        <span>Scoring <b>${esc(me.PPG || '—')}</b> · allowing <b>${esc(me.OPPG || '—')}</b></span></div></div>
    <div class="tn-card span-5"><h3>${esc(conf || '')} standings<a href="/standings/">All</a></h3><table class="tn-stand"><tbody>${stand}</tbody></table></div>
    <div class="tn-card span-5"><h3>Team leaders · per game</h3><div class="tn-leaders">${leaders || '<div class="status">No games yet</div>'}</div></div>
    <div class="tn-card span-7"><h3>${nextOpp ? `Next: ${next.home_team === abbr ? 'vs' : '@'} ${esc(nextOpp)} · projected starters` : 'Next game'}${next ? `<a href="${previewHref}">Preview</a>` : ''}</h3>${fives}</div>
    ${injured.length ? `<div class="tn-card span-12"><h3>Injuries</h3><ul class="tn-inj">${injured.map(p => `<li><a href="/players/?p=${p.slug}">${esc(pname(p.slug))}</a>
      <span>${esc(p.status)}${p.injury ? ' · ' + esc(p.injury) : ''}${p.duration ? ' · ' + esc(p.duration) : ''}</span></li>`).join('')}</ul></div>` : ''}`;
  grid.querySelectorAll('[data-goto]').forEach(a => a.onclick = e => { e.preventDefault(); goToSection(a.dataset.goto, true); });

  // Starting five as cards, above the full roster table.
  const age = dob => { if (!dob) return ''; const d = new Date(dob), n = new Date(); return n.getFullYear() - d.getFullYear() - ((n.getMonth() < d.getMonth() || (n.getMonth() === d.getMonth() && n.getDate() < d.getDate())) ? 1 : 0); };
  document.getElementById('starter-cards').innerHTML = myFive.map((p, k) => {
    if (!p) return '';
    const b = bios[p.slug] || {}, l = lines[p.slug] || {};
    const deal = summarizeContract({ salaries: b.salaries || {}, cap_holds: b.cap_holds || {} }, currentSeasonYr());
    return `<a class="tn-pc" href="/players/?p=${p.slug}"><div class="top"><span class="slot">${DEPTH_SLOTS[k]}</span><span class="ovr">${currentOvr[p.slug] ?? p.ovr ?? '—'}</span>
      <img src="${_headshot(p.slug)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"></div>
      <div class="body"><div class="nm">${esc(pname(p.slug))}</div><div class="sub">${esc((b.pos || p.pos || []).join(' · '))}${b.dob ? ` · ${age(b.dob)} yrs` : ''}</div>
      <div class="line">${['pts', 'reb', 'ast'].map(k2 => `<div><b>${l.gp ? l[k2].toFixed(1) : '—'}</b><span>${k2.toUpperCase()}</span></div>`).join('')}</div>
      ${deal ? `<div class="deal">${esc(deal)}</div>` : ''}</div></a>`;
  }).join('');
  const cap = home.cap || {};
  document.getElementById('roster-head').innerHTML = `Roster <small>${cap.roster ?? '—'} players · ${cap.two_way ?? 0} two-way</small>`;

  // Cap bar, above cap health and the picks table.
  if (cap.salary != null) {
    const scaleMax = Math.max(cap.salary || 0, cap.apron2 || 0) * 1.08 || 1;
    const pct = v => (v / scaleMax * 100).toFixed(2) + '%';
    const mk = (v, label, side) => v ? `<div class="mk ${side}" style="left:${pct(v)}"><span>${label} <b>${money(v)}</b></span></div>` : '';
    const card = document.getElementById('cap-card');
    card.innerHTML = `<h3>Team salary · ${esc(season)}</h3>
      <div class="tn-capbar"><div class="fill" style="width:${pct(cap.salary)}"></div>${mk(cap.cap, 'Cap', 'up')}${mk(cap.apron1, '1st apron', 'down')}${mk(cap.apron2, '2nd apron', 'up')}</div>
      <div class="tn-caplegend"><span>Cap <b>${money(cap.cap)}</b></span><span>1st apron <b>${money(cap.apron1)}</b></span><span>2nd apron <b>${money(cap.apron2)}</b></span></div>
      <div class="tn-capfacts"><div><b>${money(cap.salary)}</b><span>Team salary</span></div>
        <div><b>${cap.apron2 ? money(cap.apron2 - cap.salary) : '—'}</b><span>${cap.salary > cap.apron2 ? 'Over' : 'Under'} 2nd apron</span></div>
        <div><b>${cap.roster ?? '—'} + ${cap.two_way ?? 0}</b><span>Roster + two-way</span></div>
        <div><b>${cap.hard_cap ? (cap.hard_cap === 'second_apron' ? '2nd apron' : '1st apron') : 'None'}</b><span>Hard cap</span></div></div>`;
    card.hidden = false;
  }

  // Owner panel: the team's own front office only. Open on desktop, one line
  // on a phone.
  const mine = AUTH_ROLES.includes(abbr.toLowerCase()) || AUTH_OWNER_OF.includes(abbr);
  const panel = document.getElementById('owner-panel');
  if (!mine) return;
  // apron_position is null between the cap and the 1st apron (and when the
  // snapshot has no thresholds), so read the band off the figures then.
  const ex = cap.salary_ex_holds ?? cap.salary;
  const where = { under_cap: 'under the cap', over_cap: 'over the cap', first_apron: 'over the 1st apron', second_apron: 'over the 2nd apron' }[cap.apron_position]
    || (cap.apron2 && ex > cap.apron2 ? 'over the 2nd apron' : cap.apron1 && ex > cap.apron1 ? 'over the 1st apron'
      : cap.cap && cap.salary > cap.cap ? 'over the cap' : cap.cap ? 'under the cap' : '');
  const [y1, y2] = String(season).split('-').map(Number);
  const nextSeason = `${String((y1 + 1) % 100).padStart(2, '0')}-${String((y2 + 1) % 100).padStart(2, '0')}`;
  // home.lines is keyed by this roster's players.
  const options = Object.keys(lines).filter(s => ((bios[s] || {}).cap_holds || {})[nextSeason] === 'TEAM_OPT');
  const days = d => Math.round((Date.parse(d) - Date.parse(today)) / 864e5);
  const dl = [['Team option deadline (rookie scale)', calendar.team_option_deadline], ['Trade deadline', calendar.trade_deadline],
              ...(calendar.draft_days || []).map(d => ['Draft', d])]
    .filter(([, d]) => d && d >= today).sort((a, b) => a[1].localeCompare(b[1])).slice(0, 3)
    .map(([label, d]) => `<li><span>${label}</span><span class="when">${_shortDay(d)} · ${days(d) === 0 ? 'today' : days(d) === 1 ? 'tomorrow' : `${days(d)} days`}</span></li>`).join('');
  const extensionCount = Object.values(poextEligible || {}).filter(e => e.eligible).length;
  const waiting = [
    openOffers.length ? `<li><a href="#offer-sheet-banner" data-goto="roster">${openOffers.length} offer sheet${openOffers.length === 1 ? '' : 's'} to answer</a></li>` : '',
    options.length ? `<li><a href="#roster" data-goto="roster">${options.length} team option${options.length === 1 ? '' : 's'} for ${nextSeason}: ${options.map(s => esc(pname(s))).join(', ')}</a></li>` : '',
    extensionCount ? `<li><a href="/extensions/">${extensionCount} player${extensionCount === 1 ? '' : 's'} eligible for an extension</a></li>` : '',
    myBlockEntries.length ? `<li><a href="/trade/#desk">${myBlockEntries.length} on your trading block</a></li>` : '',
  ].join('') || '<li class="none">Nothing waiting on you</li>';
  panel.innerHTML = `<summary><span class="os-title">Your front office</span><span class="os-brief">${money(cap.salary)}${where ? ` · ${where}` : ''}</span></summary>
    <div class="os-grid">
      <div><div class="lbl">Coming up</div><ul>${dl || '<li class="none">No league deadline ahead this season</li>'}</ul></div>
      <div><div class="lbl">Waiting on you</div><ul>${waiting}</ul></div>
      <div><div class="lbl">Tools</div><div class="tools">
        <button type="button" class="ui-btn ui-btn--sm" id="os-whatif">What If Mode</button>
        <a class="ui-btn ui-btn--sm" href="/trade/?teams=${abbr}">Trade builder</a>
        <a class="ui-btn ui-btn--sm" href="/free-agency/">Free agency</a>
        <a class="ui-btn ui-btn--sm" href="/extensions/">Extensions</a></div></div>
    </div>`;
  panel.hidden = false;
  if (matchMedia('(min-width: 641px)').matches) panel.open = true;
  panel.querySelectorAll('[data-goto]').forEach(a => a.onclick = e => { e.preventDefault(); goToSection(a.dataset.goto, true); });
  document.getElementById('os-whatif').onclick = () => {
    goToSection('roster', true);
    document.getElementById('whatif-enter-btn')?.click();
  };
}

async function renderTradeRequestBanner(biosData) {
  const el = document.getElementById('trade-request-banner');
  const mine = AUTH_ROLES.includes(abbr.toLowerCase()) || AUTH_OWNER_OF.includes(abbr);
  if (!el || !mine || !getToken()) return;
  let items = [];
  try {
    const r = await fetch(`/api/trade-requests?team=${abbr}`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!r.ok) return;
    items = (await r.json()).filter(i => ['awaiting_consent', 'awaiting_extension', 'balloting', 'ready_to_finalize'].includes(i.status));
  } catch (e) { return; }
  if (!items.length) return;

  const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const asset = a => {
    if (a.type === 'pick') return `${a.year} ${a.round === 1 ? '1st' : '2nd'}${a.orig && a.orig !== abbr ? ` (${a.orig})` : ''}`;
    if (a.type === 'swap') return `${a.year} ${a.round === 1 ? '1st' : '2nd'} swap rights`;
    const bio = biosData[a.slug];
    return esc(bio ? displayNameFromBio(bio.name) : a.slug);
  };
  const side = (transfers, key) => transfers.filter(t => t[key] === abbr)
    .flatMap(t => t.assets.map(asset)).join(', ') || 'nothing';
  const stage = i => {
    if (i.status === 'awaiting_consent') {
      const waiting = Object.entries(i.consents).filter(([, c]) => !c.consented).map(([t]) => t);
      const mineToGive = AUTH_ROLES.includes(abbr.toLowerCase()) || (!AUTH_ROLES.includes('admin') && AUTH_OWNER_OF.includes(abbr));
      return waiting.includes(abbr) && mineToGive
        ? 'Waiting on your consent' + (waiting.length > 1 ? ` and ${waiting.filter(t => t !== abbr).join(', ')}’s` : '')
        : `Waiting on consent from ${waiting.join(', ')}`;
    }
    if (i.status === 'awaiting_extension') {
      const x = i.extension, who = asset({ slug: x.player });
      if (i.validation?.extension?.status === 'submitted') return `Waiting on ${who}’s answer to the extension`;
      return x.team === abbr
        ? `Every team has consented · <a href="/extensions/?player=${encodeURIComponent(x.player)}">submit ${who}’s extension</a>`
        : `Waiting on ${x.team} to submit ${who}’s extension`;
    }
    const approvals = Object.values(i.ballots || {}).filter(b => b.decision === 'approve').length;
    if (i.status === 'balloting') return `With the TRC for a vote · ${approvals}/3 approvals`;
    return `Approved by the TRC · waiting on ${i.head_approved ? 'a committee member' : 'the committee head'} to finalize`;
  };

  el.style.display = '';
  el.innerHTML = items.map(i => {
    const others = i.parties.filter(p => p !== abbr).join(', ');
    const legal = !i.validation || i.validation.legal;
    return `<div class="trade-banner">
      Trade with <b>${others}</b> ${i.status === 'awaiting_consent' ? 'proposed, not with the TRC yet' : 'agreed, awaiting approval'}.${legal ? '' : ' <span class="tag">fails a check</span>'}
      <span class="meta">${abbr} gets ${side(i.trade.transfers, 'to_team')} · sends ${side(i.trade.transfers, 'from_team')}</span>
      <span class="meta">${stage(i)} · proposed by ${esc(i.created_by)} ${String(i.created_at).slice(0, 10)} ·
        <a href="/trades/view/?id=${encodeURIComponent(i.id)}">open the trade</a></span>
    </div>`;
  }).join('');
}

// Builds the `rowActions` callback for the live roster table. Returns null when
// the viewer has no move available at all, which keeps the extra column off
// every public page load.
// Another team's front office gets one button instead, which starts a trade.
function makeRosterMoveActions(abbr, biosData, blockEntries, poextEligible) {
  if (!canEditTradeBlock(abbr) && !canRenounce(abbr)) {
    if (!canStartTrade()) return null;
    const trade = (row, td) => {
      const bio = row.SLUG && !row._erc && row._type !== 'dead' && (biosData || {})[row.SLUG];
      if (bio) td.append(tradeButton(`${abbr}|${row.SLUG}`, displayNameFromBio(bio.name || row.SLUG)));
    };
    trade.inline = true;
    return trade;
  }

  // slug -> {on, notes}, seeded from the team's current block listing.
  // Keyed lowercase: older entries are hand-cased ("Jared McCain") where the bio
  // renders "Jared Mccain", and the API matches without regard to case too.
  const byName = new Map((blockEntries || []).map(e => [(e.player || '').toLowerCase(), e.notes || '']));
  const state = {};
  Object.keys(biosData || {}).forEach(slug => {
    const n = blockNameFor(biosData[slug]).toLowerCase();
    if (n && byName.has(n)) state[slug] = { on: true, notes: byName.get(n) };
  });
  const stateFor = slug => state[slug] || (state[slug] = { on: false, notes: '' });

  const actions = (row, td) => {
    if (!row.SLUG || row._erc || row._type === 'dead') return;
    const bio = (biosData || {})[row.SLUG];
    if (!bio) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'move-btn';
    btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
    btn.title = 'Roster moves';
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-label', `Roster moves for ${displayNameFromBio(bio.name || row.SLUG)}`);
    const st = stateFor(row.SLUG);

    btn.addEventListener('click', e => {
      e.stopPropagation();
      openMovesMenu(btn, row.SLUG, bio, abbr, st,
        (nowOn, notes) => { st.on = nowOn; st.notes = notes; },
        (poextEligible || {})[row.SLUG]);
    });
    td.append(btn);
  };
  actions.inline = true;
  return actions;
}

function makeSelect(options, selectedValue) {
  const sel = document.createElement('select');
  sel.style.cssText = SEL_STYLE;
  options.forEach(opt => {
    const o = document.createElement('option');
    const v = typeof opt === 'string' ? opt : opt.value;
    const l = typeof opt === 'string' ? opt : opt.label;
    o.value = v;
    o.textContent = l;
    if (v === selectedValue) o.selected = true;
    sel.appendChild(o);
  });
  return sel;
}

function nextSalaryYear(yr) {
  const b = parseInt(yr.split('-')[1], 10);
  return `${String(b).padStart(2,'0')}-${String((b + 1) % 100).padStart(2,'0')}`;
}

function prevSalaryYear(yr) {
  const a = parseInt(yr.split('-')[0], 10);
  return `${String((a - 1 + 100) % 100).padStart(2,'0')}-${String(a).padStart(2,'0')}`;
}

function makeEditCell(header, value, config, pickerCtx) {
  const td = document.createElement('td');
  let getValue;
  let capHoldRef = null;

  if (config?.type === 'select') {
    const sel = makeSelect(config.options, value);
    td.style.cssText = 'padding:0.4rem 0.5rem;vertical-align:middle';
    td.appendChild(sel);
    getValue = () => sel.value;

  } else if (config?.type === 'cap-holds') {
    const holdMap = {};
    (value || '').split(',').forEach(pair => {
      const [yr, type] = pair.split(':');
      if (yr && type) holdMap[yr.trim()] = type.trim();
    });
    td.style.cssText = 'padding:0.4rem 0.5rem;vertical-align:middle';
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:0.2rem 0.5rem;align-items:center';
    const selects = {};
    config.years.forEach(yr => {
      const lbl = document.createElement('span');
      lbl.textContent = yr;
      lbl.style.cssText = 'font-size:var(--text-xs);color:var(--text-muted);white-space:nowrap';
      const sel = makeSelect(CAP_OPTIONS, holdMap[yr] || '');
      applyCapHoldColor(sel);
      sel.addEventListener('change', () => applyCapHoldColor(sel));
      selects[yr] = sel;
      wrap.appendChild(lbl);
      wrap.appendChild(sel);
    });
    td.appendChild(wrap);
    capHoldRef = { wrap, selects };
    getValue = () => config.years
      .filter(yr => selects[yr].value !== '')
      .map(yr => `${yr}:${selects[yr].value}`)
      .join(',');

  } else if (config?.type === 'salary') {
    td.contentEditable = 'true';
    td.textContent = value;
    td.style.outline = 'none';
    td.addEventListener('focus', () => {
      td.style.background = 'var(--bg-hover)';
      td.style.boxShadow = 'inset 0 0 0 1px var(--accent)';
    });
    td.addEventListener('blur', () => {
      td.style.background = '';
      td.style.boxShadow = '';
      const raw = td.textContent.replace(/[$,\s]/g, '');
      const n = parseInt(raw, 10);
      if (!isNaN(n) && n > 0) td.textContent = '$' + n.toLocaleString('en-US');
      else if (raw === '') td.textContent = '';
    });
    getValue = () => td.textContent.trim();

  } else if (config?.type === 'player-picker') {
    const ctx = pickerCtx || {};
    const input = document.createElement('input');
    input.type = 'text';
    if (ctx.listId) input.setAttribute('list', ctx.listId);
    input.value = value && ctx.slugToDisplay ? (ctx.slugToDisplay.get(value) || value) : (value || '');
    input.style.cssText = 'background:var(--bg-page);border:1px solid var(--border);border-radius:var(--radius-sm);color:var(--text-secondary);font-size:var(--text-sm);padding:0.2rem 0.4rem;font-family:inherit;width:180px;box-sizing:border-box';
    td.style.cssText = 'padding:0.4rem 0.5rem;vertical-align:middle';
    td.appendChild(input);
    getValue = () => {
      const typed = input.value.trim();
      return (ctx.nameToSlug && ctx.nameToSlug.get(typed.toLowerCase())) || '';
    };

  } else {
    td.contentEditable = 'true';
    td.textContent = value;
    td.style.outline = 'none';
    td.addEventListener('focus', () => {
      td.style.background = 'var(--bg-hover)';
      td.style.boxShadow = 'inset 0 0 0 1px var(--accent)';
    });
    td.addEventListener('blur', () => {
      td.style.background = '';
      td.style.boxShadow = '';
    });
    getValue = () => td.textContent.trim();
  }

  return { td, getValue, capHoldRef };
}

// Shared "type a name, resolve to a slug" datalist, built fresh from biosData
// each time (biosData is already the full league-wide player-bios.json, so
// this is a league-wide picker regardless of caller). `excludeSlugs` hides
// players already spoken for by the caller (e.g. already on the roster grid
// being edited, or already added to a What-If Mode roster).
function buildPlayerDatalist(biosData, excludeSlugs = new Set()) {
  const nameToSlug = new Map();
  const slugToDisplay = new Map();
  const listId = `nbn-pdl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const dl = document.createElement('datalist');
  dl.id = listId;
  Object.entries(biosData || {}).sort(([, a], [, b]) => {
    return displayNameFromBio(a.name || '').localeCompare(displayNameFromBio(b.name || ''));
  }).forEach(([s, bio]) => {
    if (excludeSlugs.has(s)) return;
    const dn = displayNameFromBio(bio.name || '');
    if (!dn) return;
    nameToSlug.set(dn.toLowerCase(), s);
    slugToDisplay.set(s, dn);
    const opt = document.createElement('option');
    opt.value = dn;
    dl.appendChild(opt);
  });
  document.body.appendChild(dl);
  return { listId, dl, nameToSlug, slugToDisplay };
}

function buildEditableGrid(headers, rows, cellConfig = {}) {
  const mutableHeaders = [...headers];
  const capHoldCells = [];

  // Build shared datalist for any player-picker column
  let pickerCtx = null;
  const pickerConf = Object.values(cellConfig).find(c => c?.type === 'player-picker');
  if (pickerConf) {
    pickerCtx = buildPlayerDatalist(pickerConf.biosData || {});
  }

  const table = document.createElement('table');
  const thead = table.createTHead();
  const headerRow = thead.insertRow();
  const emptyTh = document.createElement('th');
  emptyTh.style.cssText = 'width:28px;padding:0 0.4rem';
  headerRow.appendChild(emptyTh);
  mutableHeaders.forEach(h => {
    const th = document.createElement('th');
    th.textContent = cellConfig[h]?.label || h;
    headerRow.appendChild(th);
  });

  const tbody = table.createTBody();

  function makeRow(data = {}) {
    const tr = document.createElement('tr');
    const getters = [];

    const delTd = document.createElement('td');
    delTd.style.cssText = 'width:28px;padding:0 0.4rem;text-align:center;vertical-align:middle';
    const delBtn = document.createElement('button');
    delBtn.textContent = '×';
    delBtn.style.cssText = 'background:none;border:none;color:var(--text-dim);cursor:pointer;font-size:var(--text-md);line-height:1;padding:0;font-family:inherit';
    delBtn.onmouseenter = () => { delBtn.style.color = 'var(--danger)'; };
    delBtn.onmouseleave = () => { delBtn.style.color = 'var(--text-dim)'; };
    delBtn.addEventListener('click', () => tr.remove());
    delTd.appendChild(delBtn);
    tr.appendChild(delTd);

    mutableHeaders.forEach(h => {
      const { td, getValue, capHoldRef } = makeEditCell(h, data[h] ?? '', cellConfig[h], pickerCtx);
      getters.push(getValue);
      if (capHoldRef) capHoldCells.push(capHoldRef);
      tr.appendChild(td);
    });

    tr._getters = getters;
    return tr;
  }

  rows.forEach(row => tbody.appendChild(makeRow(row)));

  const addTr = document.createElement('tr');
  const addTd = document.createElement('td');
  addTd.colSpan = mutableHeaders.length + 1;
  addTd.style.cssText = 'padding:0.5rem 1rem;border-top:1px solid var(--border)';
  const addBtn = document.createElement('button');
  addBtn.textContent = '+ Add row';
  addBtn.style.cssText = 'background:none;border:1px dashed var(--border);border-radius:var(--radius-sm);color:var(--text-muted);cursor:pointer;font-size:var(--text-sm);padding:0.25rem 0.75rem;font-family:inherit';
  addBtn.onmouseenter = () => { addBtn.style.color = 'var(--text-secondary)'; addBtn.style.borderColor = 'var(--text-muted)'; };
  addBtn.onmouseleave = () => { addBtn.style.color = 'var(--text-muted)'; addBtn.style.borderColor = 'var(--border)'; };
  addBtn.addEventListener('click', () => tbody.insertBefore(makeRow({}), addTr));
  addTd.appendChild(addBtn);
  addTr.appendChild(addTd);
  tbody.appendChild(addTr);

  function addYearColumn(yr) {
    // Insert at the correct sorted position among salary year columns
    const rawIdx = mutableHeaders.findIndex(h => /^\d{2}-\d{2}$/.test(h) && h > yr);
    const insertAt = rawIdx === -1 ? mutableHeaders.length : rawIdx;

    mutableHeaders.splice(insertAt, 0, yr);
    cellConfig[yr] = { type: 'salary' };
    addTd.colSpan = mutableHeaders.length + 1;

    // Insert in CAP_HOLDS years list in sorted order
    if (cellConfig.CAP_HOLDS?.years) {
      const capYrs = cellConfig.CAP_HOLDS.years;
      const capIdx = capYrs.findIndex(y => y > yr);
      if (capIdx === -1) capYrs.push(yr);
      else capYrs.splice(capIdx, 0, yr);
    }

    // Add th at correct position (children[0] = emptyTh, so headers index i → children[i+1])
    const thRef = headerRow.children[insertAt + 1] || null;
    const th = document.createElement('th');
    th.textContent = yr;
    headerRow.insertBefore(th, thRef);

    // Add td to each existing data row at correct position
    [...tbody.rows].filter(tr => tr !== addTr).forEach(tr => {
      const { td, getValue } = makeEditCell(yr, '', { type: 'salary' });
      tr.insertBefore(td, tr.children[insertAt + 1] || null);
      tr._getters.splice(insertAt, 0, getValue);
    });

    // Add year select to each CAP_HOLDS cell in sorted order
    capHoldCells.forEach(({ wrap, selects }) => {
      const lbl = document.createElement('span');
      lbl.textContent = yr;
      lbl.style.cssText = 'font-size:var(--text-xs);color:var(--text-muted);white-space:nowrap';
      const sel = makeSelect(CAP_OPTIONS, '');
      applyCapHoldColor(sel);
      sel.addEventListener('change', () => applyCapHoldColor(sel));
      selects[yr] = sel;
      const posInNewYears = cellConfig.CAP_HOLDS.years.indexOf(yr);
      const wrapRef = wrap.children[posInNewYears * 2] || null;
      wrap.insertBefore(lbl, wrapRef);
      wrap.insertBefore(sel, wrapRef);
    });
  }

  function getRows() {
    return [...tbody.rows]
      .filter(tr => tr !== addTr)
      .map(tr => {
        const obj = {};
        tr._getters.forEach((get, i) => { obj[mutableHeaders[i]] = get(); });
        return obj;
      });
  }

  function getHeaders() { return [...mutableHeaders]; }

  return { table, getRows, getHeaders, addYearColumn };
}

function rosterCellConfig(headers, biosData = {}) {
  if (headers.includes('SLUG') && !headers.includes('PLAYER')) {
    const salaryYears = headers.filter(h => /^\d{2}-\d{2}$/.test(h));
    const config = {
      SLUG: { type: 'player-picker', biosData, label: 'Player' },
    };
    salaryYears.forEach(yr => { config[yr] = { type: 'salary' }; });
    return config;
  }
  const salaryYears = headers.filter(h => /^\d{2}-\d{2}$/.test(h));
  const config = {
    TYPE: { type: 'select', options: [
      { value: 'player',       label: 'Player'       },
      { value: 'two-way',      label: 'Two-Way'      },
      { value: 'draft-rights', label: 'Draft Rights' },
      { value: 'dead',         label: 'Dead Cap'     },
    ]},
    CAP_HOLDS: { type: 'cap-holds', years: salaryYears },
  };
  salaryYears.forEach(yr => { config[yr] = { type: 'salary' }; });
  return config;
}


function enterEditMode(wrapEl, headers, rows, apiPath, renderView, cellConfig = {}) {
  const { table, getRows, getHeaders, addYearColumn } = buildEditableGrid(headers, rows, cellConfig);

  const toolbar = document.createElement('div');
  toolbar.className = 'roster-edit-toolbar';
  toolbar.style.cssText = 'display:flex;gap:0.5rem;align-items:center;margin-bottom:0.75rem';

  const saveBtn = document.createElement('button');
  saveBtn.textContent = 'Save';
  saveBtn.style.cssText = 'padding:0.35rem 0.8rem;border:1px solid var(--accent);border-radius:var(--radius-sm);font-size:var(--text-sm);font-weight:600;cursor:pointer;background:transparent;color:var(--link);font-family:inherit';

  const cancelBtn = document.createElement('button');
  cancelBtn.textContent = 'Cancel';
  cancelBtn.style.cssText = 'padding:0.35rem 0.8rem;border:1px solid var(--border);border-radius:var(--radius-sm);font-size:var(--text-sm);font-weight:600;cursor:pointer;background:transparent;color:var(--text-secondary);font-family:inherit';

  const statusEl = document.createElement('span');
  statusEl.style.cssText = 'font-size:var(--text-xs);color:var(--text-muted);margin-left:auto';

  toolbar.appendChild(saveBtn);
  toolbar.appendChild(cancelBtn);

  const salaryYears = headers.filter(h => /^\d{2}-\d{2}$/.test(h));
  if (salaryYears.length && (cellConfig.CAP_HOLDS || cellConfig.SLUG)) {
    const YR_BTN = 'padding:0.35rem 0.8rem;border:1px solid var(--border);border-radius:var(--radius-sm);font-size:var(--text-sm);font-weight:500;cursor:pointer;background:transparent;color:var(--text-muted);font-family:inherit';
    const onYrEnter = e => { e.target.style.color = 'var(--text-secondary)'; e.target.style.borderColor = 'var(--text-muted)'; };
    const onYrLeave = e => { e.target.style.color = 'var(--text-muted)'; e.target.style.borderColor = 'var(--border)'; };

    let pendingPrevYr = prevSalaryYear(salaryYears[0]);
    const addPrevBtn = document.createElement('button');
    addPrevBtn.style.cssText = YR_BTN;
    addPrevBtn.onmouseenter = onYrEnter;
    addPrevBtn.onmouseleave = onYrLeave;
    const updatePrevLabel = () => { addPrevBtn.textContent = `+ ${pendingPrevYr}`; };
    updatePrevLabel();
    addPrevBtn.addEventListener('click', () => {
      addYearColumn(pendingPrevYr);
      pendingPrevYr = prevSalaryYear(pendingPrevYr);
      updatePrevLabel();
    });
    toolbar.appendChild(addPrevBtn);

    let pendingNextYr = nextSalaryYear(salaryYears[salaryYears.length - 1]);
    const addNextBtn = document.createElement('button');
    addNextBtn.style.cssText = YR_BTN;
    addNextBtn.onmouseenter = onYrEnter;
    addNextBtn.onmouseleave = onYrLeave;
    const updateNextLabel = () => { addNextBtn.textContent = `+ ${pendingNextYr}`; };
    updateNextLabel();
    addNextBtn.addEventListener('click', () => {
      addYearColumn(pendingNextYr);
      pendingNextYr = nextSalaryYear(pendingNextYr);
      updateNextLabel();
    });
    toolbar.appendChild(addNextBtn);
  }

  toolbar.appendChild(statusEl);

  const gridWrap = document.createElement('div');
  gridWrap.className = 'ui-table-wrap table-wrap';
  gridWrap.style.overflowX = 'auto';
  gridWrap.appendChild(table);

  wrapEl.innerHTML = '';
  wrapEl.appendChild(toolbar);
  wrapEl.appendChild(gridWrap);

  cancelBtn.addEventListener('click', () => renderView(rows));

  saveBtn.addEventListener('click', async () => {
    const updatedRows = getRows();
    saveBtn.disabled = true;
    cancelBtn.disabled = true;
    statusEl.textContent = 'Saving…';
    try {
      const res = await fetch(`/api${apiPath}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${getToken()}`,
        },
        body: JSON.stringify({ headers: getHeaders(), rows: updatedRows }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (res.status === 401) {
          localStorage.removeItem(TOKEN_KEY);
          statusEl.textContent = 'Invalid token — cleared. Try again.';
        } else {
          statusEl.textContent = `Error: ${err.detail || res.status}`;
        }
        saveBtn.disabled = false;
        cancelBtn.disabled = false;
        return;
      }
      statusEl.textContent = 'Saved!';
      setTimeout(() => renderView(updatedRows), 700);
    } catch {
      statusEl.textContent = 'Network error';
      saveBtn.disabled = false;
      cancelBtn.disabled = false;
    }
  });
}

function setupPicksEditable(titleId, wrapEl, picks, teamAbbr, bios = {}, allPicks = []) {
  const INP = 'background:var(--bg-page);border:1px solid var(--border);border-radius:var(--radius-sm);color:var(--text-secondary);font-size:var(--text-sm);padding:0.2rem 0.4rem;font-family:inherit;width:100%';

  const playerOpts = [{ slug: '', label: '—' },
    ...Object.entries(bios)
      .map(([slug, bio]) => {
        const parts = bio.name.split(',');
        const label = parts.length === 2 ? displayNameFromBio(bio.name) : bio.name;
        return { slug, label };
      })
      .sort((a, b) => a.label.localeCompare(b.label))
  ];

  function renderView(currentPicks) {
    wrapEl.innerHTML = '';
    const t = buildPicksTable(currentPicks, teamAbbr, allPicks);
    if (t) wrapEl.appendChild(t);
    else wrapEl.innerHTML = '<div class="status">No picks on file.</div>';
    attachBtn(currentPicks);
  }

  function attachBtn(currentPicks) {
    if (!canEditRosters()) return;
    const titleEl = document.getElementById(titleId);
    titleEl.querySelector('.section-edit-btn')?.remove();
    const btn = document.createElement('button');
    btn.className = 'section-edit-btn';
    btn.textContent = 'Edit';
    btn.style.cssText = 'font-size:var(--text-xs);padding:0.2rem 0.5rem;border:1px solid var(--border);border-radius:var(--radius-sm);background:transparent;color:var(--text-muted);cursor:pointer;font-weight:500;margin-left:0.6rem;font-family:inherit;vertical-align:middle';
    btn.onmouseenter = () => { btn.style.color = 'var(--text-secondary)'; btn.style.borderColor = 'var(--text-muted)'; };
    btn.onmouseleave = () => { btn.style.color = 'var(--text-muted)'; btn.style.borderColor = 'var(--border)'; };
    btn.addEventListener('click', () => withToken(() => enterPicksEdit(currentPicks)));
    titleEl.appendChild(btn);
  }

  function enterPicksEdit(currentPicks) {
    wrapEl.innerHTML = '';

    const toolbar = document.createElement('div');
    toolbar.style.cssText = 'display:flex;gap:0.5rem;align-items:center;margin-bottom:0.75rem';

    const saveBtn = document.createElement('button');
    saveBtn.textContent = 'Save';
    saveBtn.style.cssText = 'padding:0.35rem 0.8rem;border:1px solid var(--accent);border-radius:var(--radius-sm);font-size:var(--text-sm);font-weight:600;cursor:pointer;background:transparent;color:var(--link);font-family:inherit';

    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = 'Cancel';
    cancelBtn.style.cssText = 'padding:0.35rem 0.8rem;border:1px solid var(--border);border-radius:var(--radius-sm);font-size:var(--text-sm);font-weight:600;cursor:pointer;background:transparent;color:var(--text-secondary);font-family:inherit';

    const statusEl = document.createElement('span');
    statusEl.style.cssText = 'font-size:var(--text-xs);color:var(--text-muted);margin-left:auto';

    toolbar.appendChild(saveBtn);
    toolbar.appendChild(cancelBtn);
    toolbar.appendChild(statusEl);

    // Build editable table
    const gridWrap = document.createElement('div');
    gridWrap.className = 'ui-table-wrap table-wrap';
    gridWrap.style.overflowX = 'auto';

    const table = document.createElement('table');
    const thead = table.createTHead();
    const hr = thead.insertRow();
    ['Year', 'Rnd', 'Orig', 'Owner', 'Pick #', 'Player', 'Top-N Prot.', 'Swap Owner', 'Notes', 'Frozen'].forEach(label => {
      const th = document.createElement('th');
      th.textContent = label;
      hr.appendChild(th);
    });

    const teamOptions = Object.keys(TEAMS).sort();
    const rowGetters = [];

    const tbody = table.createTBody();
    currentPicks.forEach(p => {
      const tr = tbody.insertRow();

      // read-only: year, round, orig
      [String(p.year), p.round === 1 ? '1st' : '2nd', p.orig].forEach(v => {
        const td = tr.insertCell();
        td.textContent = v;
        td.style.color = 'var(--text-muted)';
      });

      // owner input (supports single team, pipe-separated candidates, or '?')
      const tdOwner = tr.insertCell();
      const inpOwner = document.createElement('input');
      inpOwner.type = 'text';
      inpOwner.style.cssText = INP;
      inpOwner.value = p.owner || '';
      inpOwner.placeholder = 'ATL or ATL|BKN or ?';
      inpOwner.style.textTransform = 'uppercase';
      tdOwner.appendChild(inpOwner);

      // pick number
      const tdPick = tr.insertCell();
      const inpPick = document.createElement('input');
      inpPick.type = 'number'; inpPick.min = '1'; inpPick.max = '60';
      inpPick.style.cssText = INP;
      if (p.pick != null) inpPick.value = p.pick;
      tdPick.appendChild(inpPick);

      // player
      const tdPlayer = tr.insertCell();
      const selPlayer = document.createElement('select');
      selPlayer.style.cssText = INP;
      playerOpts.forEach(({ slug, label }) => {
        const o = document.createElement('option');
        o.value = slug; o.textContent = label;
        if (slug === (p.player || '')) o.selected = true;
        selPlayer.appendChild(o);
      });
      tdPlayer.appendChild(selPlayer);

      // protected
      const tdProt = tr.insertCell();
      const inpProt = document.createElement('input');
      inpProt.type = 'number'; inpProt.min = '1'; inpProt.max = '30';
      inpProt.style.cssText = INP;
      if (p.protected != null) inpProt.value = p.protected;
      tdProt.appendChild(inpProt);

      // swap owner
      const tdSwap = tr.insertCell();
      const selSwap = document.createElement('select');
      selSwap.style.cssText = INP;
      [{ value: '', label: '—' }, ...teamOptions.map(t => ({ value: t, label: t }))].forEach(({ value, label }) => {
        const o = document.createElement('option');
        o.value = value; o.textContent = label;
        if (value === (p.swap_owner || '')) o.selected = true;
        selSwap.appendChild(o);
      });
      tdSwap.appendChild(selSwap);

      // notes
      const tdNotes = tr.insertCell();
      const inpNotes = document.createElement('input');
      inpNotes.type = 'text';
      inpNotes.style.cssText = INP;
      inpNotes.value = p.notes || '';
      tdNotes.appendChild(inpNotes);

      // frozen
      const tdFrozen = tr.insertCell();
      tdFrozen.style.cssText = 'display:flex;gap:0.35rem;align-items:center';
      const chkFrozen = document.createElement('input');
      chkFrozen.type = 'checkbox';
      chkFrozen.checked = !!p.frozen;
      const inpFrozenReason = document.createElement('input');
      inpFrozenReason.type = 'text';
      inpFrozenReason.placeholder = 'reason';
      inpFrozenReason.style.cssText = INP + ';width:8rem';
      inpFrozenReason.value = p.frozen_reason || '';
      tdFrozen.appendChild(chkFrozen);
      tdFrozen.appendChild(inpFrozenReason);

      rowGetters.push(() => ({
        year: p.year, round: p.round, orig: p.orig,
        owner:      inpOwner.value.trim().toUpperCase() || p.orig,
        pick:       inpPick.value  ? parseInt(inpPick.value)  : null,
        player:     selPlayer.value || null,
        protected:  inpProt.value  ? parseInt(inpProt.value)  : null,
        swap_owner: selSwap.value  || null,
        notes:      inpNotes.value.trim(),
        frozen:        chkFrozen.checked,
        frozen_reason: inpFrozenReason.value.trim(),
      }));
    });

    gridWrap.appendChild(table);
    wrapEl.appendChild(toolbar);
    wrapEl.appendChild(gridWrap);

    cancelBtn.addEventListener('click', () => renderView(currentPicks));

    saveBtn.addEventListener('click', async () => {
      const updated = rowGetters.map(g => g());
      saveBtn.disabled = true; cancelBtn.disabled = true;
      statusEl.textContent = 'Saving…';
      try {
        const token = getToken();
        let failed = null;
        for (const p of updated) {
          const r = await fetch(`/api/picks/${p.year}/${p.round}/${p.orig}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ owner: p.owner, pick: p.pick, player: p.player, protected: p.protected, swap_owner: p.swap_owner, notes: p.notes, frozen: p.frozen, frozen_reason: p.frozen_reason }),
          });
          if (!r.ok) { failed = r; break; }
        }
        if (failed) {
          if (failed.status === 401) { localStorage.removeItem(TOKEN_KEY); statusEl.textContent = 'Invalid token — cleared.'; }
          else statusEl.textContent = `Error ${failed.status}`;
          saveBtn.disabled = false; cancelBtn.disabled = false;
          return;
        }
        // Re-fetch to get server-computed conveys
        const fresh = await fetch(`/api/picks/${abbr}`).then(r => r.json());
        statusEl.textContent = 'Saved!';
        setTimeout(() => renderView(fresh), 700);
      } catch {
        statusEl.textContent = 'Network error';
        saveBtn.disabled = false; cancelBtn.disabled = false;
      }
    });
  }

  attachBtn(picks);
}

// Positions, mirroring "Positions" in nbn-api routers/players.py. A
// player's primary is 2K's as it was when frozen (bio.position), and stays
// put through 2K re-ratings until he changes teams. Without a frozen record
// yet, 2K's today stands in.
const POSITION_ORDER = ['PG', 'SG', 'SF', 'PF', 'C'];
function frozenPos(bio) {
  const rec = bio && bio.position;
  return rec && POSITION_ORDER.includes(rec.primary) ? rec : null;
}
function twoKPos(attrSnap) {
  const pos = attrSnap && attrSnap['2k_pos'];
  return Array.isArray(pos) ? pos.filter(p => POSITION_ORDER.includes(p)) : [];
}
function primaryPos(bio, attrSnap) {
  const rec = frozenPos(bio);
  if (rec) return rec.primary;
  return twoKPos(attrSnap)[0] || '—';
}
function secondaryPosOptions(primary) {
  const i = POSITION_ORDER.indexOf(primary);
  if (i < 0) return [];
  return [POSITION_ORDER[i - 1], POSITION_ORDER[i + 1]].filter(Boolean);
}
// § 2.3's pool: one step from the primary, or any position 2K has ever
// listed for him (`2k_pos_seen`, from /api/attributes/current). Mirrors
// secondary_pool.
function secondaryPool(bio, attrSnap) {
  const primary = primaryPos(bio, attrSnap);
  if (!POSITION_ORDER.includes(primary)) return [];
  const ok = new Set(secondaryPosOptions(primary));
  ((attrSnap && attrSnap['2k_pos_seen']) || twoKPos(attrSnap)).forEach(p => ok.add(p));
  const rec = frozenPos(bio);
  if (rec && POSITION_ORDER.includes(rec.secondary)) ok.add(rec.secondary);
  ok.delete(primary);
  return POSITION_ORDER.filter(p => ok.has(p));
}
// A team may still pick a secondary outside the pool: there are exceptions,
// so it is saved, flagged, and the streamer OKs it by setting it in 2K.
function secondaryIsLegal(bio, attrSnap, sec) {
  return !sec || sec === 'none' || secondaryPool(bio, attrSnap).includes(sec);
}

// The coaching tab's position panel for one player: keep his positions or
// take 2K's, pick a secondary, and the streamer's pin. Works on a draft of
// `pos` ({take2k, sec, pin}) and writes it back on Done; Save still sends.
// `sec` is '' for the default secondary, 'none' to drop it, or a position.
function openPositionPanel({ name, bio, attrSnap, twoKNow, rowPrimary, pos, onDone }) {
  const draft = { ...pos };
  const draftBio = () => (draft.take2k ? bioWith2K(bio, twoKNow) : bio);
  const segBtn = (label, on, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.setAttribute('aria-pressed', String(on));
    if (on) b.classList.add('active');
    b.addEventListener('click', fn);
    return b;
  };
  const describe = (primary, sec) => primary + (sec ? ` / ${sec}` : '');
  openConfirmModal({
    title: name,
    sub: 'Positions',
    confirmLabel: 'Done',
    onConfirm: () => { Object.assign(pos, draft); onDone(); },
    render(body) {
      const draw = () => {
        const primary = primaryPos(draftBio(), attrSnap);
        const dflt = defaultSecondary(draftBio(), attrSnap);
        const sec = draft.sec === 'none' ? null : (draft.sec || dflt);
        body.replaceChildren();
        const now = document.createElement('p');
        now.className = 'pp-now';
        now.innerHTML = `Plays as <b>${describe(primary, sec)}</b>`;
        body.appendChild(now);

        if (twoKNow) {
          const box = document.createElement('div');
          box.className = 'pp-block';
          const p = document.createElement('p');
          p.className = 'pp-note';
          p.innerHTML = `2K now lists him as <b>${twoKLabel(twoKNow)}</b>. He stays as he is until you take 2K's.`;
          const seg = document.createElement('div');
          seg.className = 'ui-segmented';
          seg.setAttribute('role', 'group');
          const pick = take => () => {
            draft.take2k = take;
            // A secondary that is now his primary falls back to the default.
            if (draft.sec === primaryPos(draftBio(), attrSnap)) draft.sec = '';
            draw();
          };
          seg.append(segBtn(`Keep ${rowPrimary}`, !draft.take2k, pick(false)),
                     segBtn(`Use 2K's (${twoKNow.primary})`, draft.take2k, pick(true)));
          box.append(p, seg);
          body.appendChild(box);
        }

        // § 2.3: one step from the primary, or a position 2K has listed for
        // him. Anything else counts once the streamer OKs it.
        const pool = secondaryPool(draftBio(), attrSnap);
        const others = POSITION_ORDER.filter(x => x !== primary && !pool.includes(x));
        const setSec = x => () => {
          draft.sec = x === null ? (dflt ? 'none' : '') : (x === dflt ? '' : x);
          draw();
        };
        const secBlock = (label, list, withNone, note) => {
          const box = document.createElement('div');
          box.className = 'pp-block';
          const h = document.createElement('div');
          h.className = 'pp-label';
          h.textContent = label;
          const seg = document.createElement('div');
          seg.className = 'ui-segmented';
          seg.setAttribute('role', 'group');
          seg.setAttribute('aria-label', label);
          list.forEach(x => seg.appendChild(segBtn(x, sec === x, setSec(x))));
          if (withNone) seg.appendChild(segBtn('None', !sec, setSec(null)));
          box.append(h, seg);
          if (note) {
            const n = document.createElement('p');
            n.className = 'pp-hint';
            n.textContent = note;
            box.appendChild(n);
          }
          body.appendChild(box);
        };
        secBlock('Secondary', pool, true);
        if (others.length) secBlock('Needs a streamer OK', others, false,
          `Not one step from ${primary}, and 2K has never listed him there (§ 2.3). It counts once a streamer sets it in 2K.`);

        const pinRow = document.createElement('label');
        pinRow.className = 'pp-pin';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = draft.pin;
        cb.addEventListener('change', () => { draft.pin = cb.checked; });
        const t = document.createElement('span');
        t.innerHTML = 'Streamer checks his positions before every game<small>2K resets positions when ratings update.</small>';
        pinRow.append(cb, t);
        body.appendChild(pinRow);
      };
      draw();
    },
  });
}

// § 2.3: a player keeps his positions until his team takes 2K's current
// ones. 2K's listing when it differs from his, or null. Mirrors
// differs_from_2k.
function twoKDiffers(bio, attrSnap) {
  const rec = frozenPos(bio);
  const pos = twoKPos(attrSnap);
  if (!rec || !pos.length) return null;
  const sec = pos.length > 1 && pos[1] !== pos[0] ? pos[1] : null;
  return rec.primary !== pos[0] || (rec.secondary || null) !== sec ? { primary: pos[0], secondary: sec } : null;
}
// His bio as it would be after taking 2K's positions.
function bioWith2K(bio, twoK) {
  return { ...bio, position: { ...(bio.position || {}), primary: twoK.primary, secondary: twoK.secondary } };
}
const twoKLabel = twoK => twoK.primary + (twoK.secondary ? `/${twoK.secondary}` : '');

// The secondary while the team hasn't chosen: the one frozen with his
// primary, or 2K's today if nothing is frozen. Mirrors default_secondary.
function defaultSecondary(bio, attrSnap) {
  const rec = frozenPos(bio);
  if (rec) return POSITION_ORDER.includes(rec.secondary) && rec.secondary !== rec.primary ? rec.secondary : null;
  const pos = twoKPos(attrSnap);
  return pos.length > 1 && pos[1] !== pos[0] ? pos[1] : null;
}

// The secondary a player actually has. bio.secondary_pos null: the team
// hasn't chosen, so the default stands. 'none': the team removed it. A
// position: the team's pick. Mirrors effective_secondary.
function effectiveSecondary(bio, attrSnap) {
  const sec = bio && bio.secondary_pos;
  if (sec === 'none') return null;
  return sec || defaultSecondary(bio, attrSnap);
}

// The Coaching tab's two sections, Roster Settings and the Coaching Profile,
// save to the same coaching-settings record (minutes and values). Each used
// to reload the page on save, which threw away whatever was unsaved in the
// other one. Both read the record from here, and a save that lands while the
// other section is mid-edit updates it in place instead of reloading.
const coachingTab = { record: undefined, history: null, redraw: {}, editing: { roster: false, profile: false } };

// Roster Settings — jersey #, secondary position (both from player-bios.json,
// via /api/players/{slug}/team-settings) merged with Player Minutes (from the
// coaching-settings record, via /api/coaching-settings/{team}), one row per
// roster player. Both were separately "list every player, edit something
// about them" tables; merging them means a player's name/position context is
// established once instead of twice. Minutes are stored slot-indexed (one of
// the 15 CS.MINUTES_SLOTS holds a slug), not player-indexed, so this table
// flips that lookup direction — a row's position is its slot — while
// leaving the stored shape untouched, since
// that shape is also what the streamer dashboard on /stream reads.
function setupTeamSettingsTab(wrapId, rosterRows, biosData, attributesData, currentOvr) {
  const wrapEl = document.getElementById(wrapId);
  const actionsEl = document.getElementById('team-settings-actions');
  const hasSlug = rosterRows.length && 'SLUG' in rosterRows[0];
  const activeRows = hasSlug ? rosterRows.filter(r => r.SLUG) : [];

  if (!activeRows.length) {
    wrapEl.innerHTML = '<div class="status">No roster data.</div>';
    return;
  }

  const canEdit = canEditTeamSettings(abbr);
  // Minutes columns only appear if the shared vocabulary loaded — same
  // graceful-degradation the Coaching Profile section uses, but here it's a
  // narrower miss (the minutes column and meter absent) rather than the whole
  // section.
  const CS = window.CoachingSettings || null;
  const STARTERS = 5;

  // Which players are pinned for a position check before every game, and
  // which secondaries the streamer hasn't set in 2K yet. From
  // GET /api/position-checks/{team}, fetched here and drawn when it lands.
  let posChecks = { items: [], pinned: [] };
  let editing = false;
  fetch(`/api/position-checks/${abbr}`).then(r => r.ok ? r.json() : null).then(v => {
    if (!v) return;
    posChecks = v;
    if (!editing) renderReadView();
  }).catch(() => {});
  const posLocked = slug => (posChecks.pinned || []).includes(slug);
  // slug -> {secondary, approved} for a secondary outside § 2.3's one step.
  const posException = slug => (posChecks.exceptions || {})[slug] || null;
  const posWaiting = slug => (posChecks.items || []).some(i => i.slug === slug && i.changed);

  // Who is on the current injury report (GET /api/injuries), so a coach
  // setting minutes sees it in the table. Drawn into the name cells when it
  // lands, in whichever view is up, so an edit in progress isn't re-rendered.
  let injuries = {};
  fetch('/api/injuries').then(r => r.ok ? r.json() : null).then(v => {
    if (!v || !Array.isArray(v.players)) return;
    injuries = Object.fromEntries(v.players.map(p => [p.slug, p]));
    wrapEl.querySelectorAll('.ts-name[data-slug]').forEach(td => addInjuryBadge(td, td.dataset.slug));
  }).catch(() => {});
  function addInjuryBadge(td, slug) {
    const inj = injuries[slug];
    if (!inj || td.querySelector('.ts-injury')) return;
    td.querySelector('.ts-who').appendChild(injuryBadge(inj, 'ts-injury'));
  }
  const jerseyWaiting = slug => (posChecks.items || []).some(i => i.slug === slug && i.jersey_changed);

  // A slot is which row a player is in, not a field they pick — table order
  // *is* the depth chart: row 0 is always PG, row 1 SG, ... row 4 C, row 5
  // the 6th man, ... row 14 the 15th man (CS.MINUTES_SLOTS, in order). This
  // orders the roster the same way for both views: whoever currently holds
  // each slot first, in slot order, then anyone not in a slot at all after —
  // so opening Edit shows the depth chart as last saved, not roster order.
  //
  // `line` is where the Inactive line sits: rows above it fill the slots in
  // order, rows below it hold none. The game takes exactly the 15 slotted
  // players, so a team with 14 standard players and a two-way it doesn't
  // want dressed needs slot 15 left empty, not the two-way parked in it at 0
  // minutes. A save writes an empty slot as `{slug: ''}`; seeing one is what
  // says the team left the rest out on purpose. A record with no empty slot
  // (never saved, or saved before the line existed) keeps the old reading:
  // the first 15 rows play.
  //
  // A slot whose saved player has left the roster (traded, released) goes to
  // someone who isn't in a slot yet, rather than everyone below moving up a
  // row: moving up put the 6th man at C after a starter was traded, which
  // blocked Save and slid every saved minute onto the wrong player. A
  // starter slot prefers a player who can start there; ties go to OVR, and
  // a standard player before a two-way.
  function orderedRows(minutes) {
    const bySlug = new Map(activeRows.map(r => [r.SLUG, r]));
    const used = new Set();
    const held = [];  // [slot index, row]; a vacated slot holds null for now
    const filled = [];  // {left, row}: who left, and who has his slot
    if (CS) {
      CS.MINUTES_SLOTS.forEach((slot, i) => {
        const slug = minutes[slot] && minutes[slot].slug;
        if (!slug) return;
        if (bySlug.has(slug) && !used.has(slug)) {
          held.push([i, bySlug.get(slug)]);
          used.add(slug);
        } else if (!bySlug.has(slug)) {
          held.push([i, null, slug]);
        }
      });
    }
    const ovrOf = r => parseFloat(currentOvr && currentOvr[r.SLUG]) || 0;
    const isTwoWay = r => (biosData[r.SLUG] || {}).type === 'two-way';
    held.forEach(h => {
      if (h[1]) return;
      const slot = CS.MINUTES_SLOTS[h[0]];
      const fits = r => {
        if (h[0] >= STARTERS) return true;
        const ok = startPositions(r.SLUG);
        return !ok || ok.includes(slot);
      };
      const pick = activeRows
        .filter(r => !used.has(r.SLUG))
        .sort((a, b) => (fits(b) - fits(a)) || (isTwoWay(a) - isTwoWay(b)) || (ovrOf(b) - ovrOf(a)))[0];
      if (pick) { h[1] = pick; used.add(pick.SLUG); filled.push({ left: h[2], row: pick }); }
    });
    const rows = held.filter(h => h[1]).map(h => h[1]);
    const slotted = rows.length;
    activeRows.forEach(r => { if (!used.has(r.SLUG)) rows.push(r); });
    const leftOpen = !!CS && CS.MINUTES_SLOTS.some(s => minutes[s] && !minutes[s].slug);
    const line = leftOpen ? slotted : Math.min(CS ? CS.MINUTES_SLOTS.length : 0, rows.length);
    return { rows, line, filled };
  }

  // Row classes that used to be nth-child rules: the slot count is no
  // longer the row index once the Inactive line is a row of its own.
  function markRow(tr, i, slotted) {
    tr.classList.toggle('ts-starter', slotted && i < STARTERS);
    tr.classList.toggle('ts-last-starter', slotted && i === STARTERS - 1);
    tr.classList.toggle('ts-inactive', !slotted);
  }

  // The Inactive line itself. In edit mode it heads the Inactive section,
  // and a player dropped under it is left out of the game. It isn't
  // dragged itself: players are moved across it.
  function dividerRow(tbody, colCount, forEdit) {
    const tr = sectionRow(colCount, 'Inactive');
    tr.className = 'ts-divider';
    tr._divider = true;
    setSectionMeta(tr, 'Not in the game');
    if (forEdit) {
      const hint = document.createElement('span');
      hint.className = 'ts-sec-hint';
      hint.textContent = ' · drop a player here to leave his slot empty';
      tr.querySelector('.ts-sec-meta').appendChild(hint);
    }
    tbody.appendChild(tr);
    return tr;
  }

  // Starters / Bench / Inactive headings: the name on the left, its minutes
  // (or a note) on the right. In edit mode where they sit is worked out from
  // the player rows after every move (layoutRows), never dragged.
  function sectionRow(colCount, label) {
    const tr = document.createElement('tr');
    tr.className = 'ts-section';
    const td = tr.insertCell();
    td.colSpan = colCount;
    td.innerHTML = '<div class="ts-sec-row"><span class="ts-sec-label"></span><span class="ts-sec-meta"></span></div>';
    td.querySelector('.ts-sec-label').textContent = label;
    return tr;
  }

  function setSectionMeta(tr, text, mins) {
    const el = tr.querySelector('.ts-sec-meta');
    el.textContent = text || '';
    if (mins != null) {
      const b = document.createElement('b');
      b.textContent = mins;
      el.append(b, ' min');
    }
  }

  // Minutes by part: the five starters, the bench (RES counts for nothing).
  function splitMinutes(minutes) {
    let start = 0, bench = 0;
    CS.MINUTES_SLOTS.forEach((slot, i) => {
      const m = minutes[slot];
      if (!m || m.res) return;
      if (i < STARTERS) start += Number(m.minutes) || 0;
      else bench += Number(m.minutes) || 0;
    });
    return { start, bench };
  }

  // A rating as the site's OVR badge, on the same heat scale as the Roster tab.
  function ovrBadge(ovr, cls) {
    const el = document.createElement('span');
    el.className = `ui-ovr ui-heat${cls ? ` ${cls}` : ''}`;
    el.style.setProperty('--heat', Math.max(0, Math.min(1, (ovr - 65) / 30)).toFixed(2));
    el.textContent = ovr;
    return el;
  }

  // Where a player may start: his 2K primary, one step either side of it,
  // or his secondary. A secondary outside § 2.3 counts only once a streamer
  // has OK'd it. Null when there's no 2K primary yet, which isn't checked.
  // Mirrors starter_positions / counted_secondary in nbn-api
  // routers/coaching_settings.py.
  function startPositions(slug) {
    const primary = primaryPos(biosData[slug], attributesData[slug]);
    const i = POSITION_ORDER.indexOf(primary);
    if (i < 0) return null;
    const ok = new Set([POSITION_ORDER[i - 1], primary, POSITION_ORDER[i + 1]].filter(Boolean));
    const secondary = effectiveSecondary(biosData[slug], attributesData[slug]);
    const exc = posException(slug);
    if (secondary && (secondaryIsLegal(biosData[slug], attributesData[slug], secondary) || (exc && exc.approved && exc.secondary === secondary))) {
      ok.add(secondary);
    }
    return POSITION_ORDER.filter(p => ok.has(p));
  }

  // The slot a starter may take only through a secondary outside § 2.3 that
  // no streamer has OK'd yet: it saves, and waits on the streamer (the API's
  // pending_starts). Null when he has no such secondary.
  function pendingStartPosition(slug) {
    const secondary = effectiveSecondary(biosData[slug], attributesData[slug]);
    if (!secondary || !POSITION_ORDER.includes(secondary)) return null;
    const ok = startPositions(slug);
    return ok && !ok.includes(secondary) ? secondary : null;
  }

  // "PG" for a starter, "6th" for the bench. The stored key stays the bare
  // CS.MINUTES_SLOTS value; this is display only.
  function slotLabel(i) {
    const slot = CS ? CS.MINUTES_SLOTS[i] : null;
    if (!slot) return '—';
    if (i < STARTERS) return slot;
    const n = +slot;
    const sfx = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th';
    return `${n}${sfx}`;
  }

  // The 240-minute budget as a stat strip above the table, so an unbalanced
  // depth chart is the first thing seen: starters, bench, and the total
  // against 240 with a chip saying how far off it is. The bar is the two
  // parts in order; over budget it turns red.
  function minutesMeter() {
    const el = document.createElement('div');
    el.className = 'ts-summary';
    el.innerHTML = `
      <div class="ts-sum-stats">
        <div class="ts-sum-stat"><span class="ts-sum-k"><i class="ts-sum-legend start"></i>Starters</span><b data-k="start"></b></div>
        <div class="ts-sum-stat"><span class="ts-sum-k"><i class="ts-sum-legend bench"></i>Bench</span><b data-k="bench"></b></div>
        <div class="ts-sum-stat ts-sum-total">
          <span class="ts-sum-k">Minutes <span class="ui-chip ui-chip--sm" data-k="state"></span></span>
          <span class="ui-statline"><b data-k="total"></b><small>/ ${CS.MINUTES_BUDGET}</small></span>
        </div>
      </div>
      <div class="ts-sum-track"><span class="ts-sum-start"></span><span class="ts-sum-bench"></span></div>`;
    const $ = k => el.querySelector(`[data-k="${k}"]`);
    el.update = minutes => {
      const { start, bench } = splitMinutes(minutes);
      const total = start + bench;
      const budget = CS.MINUTES_BUDGET;
      const diff = budget - total;
      $('start').textContent = start;
      $('bench').textContent = bench;
      $('total').textContent = total;
      const state = $('state');
      state.className = `ui-chip ui-chip--sm ${diff === 0 ? 'ui-chip--success' : diff > 0 ? 'ui-chip--warning' : 'ui-chip--danger'}`;
      state.textContent = diff === 0 ? 'Balanced' : diff > 0 ? `${diff} left` : `${-diff} over`;
      if (diff === 0) state.dataset.icon = 'check'; else delete state.dataset.icon;
      el.classList.toggle('over', diff < 0);
      const scale = Math.max(budget, total);
      el.querySelector('.ts-sum-start').style.width = `${start / scale * 100}%`;
      el.querySelector('.ts-sum-bench').style.width = `${bench / scale * 100}%`;
    };
    return el;
  }

  // Slot, #, Player, OVR, Pos, Min. The jersey number is its own narrow
  // column, not a prefix inside the Player cell: as a prefix, a player with
  // no number started his name a column's width left of everyone else's.
  // `forEdit` adds a leading drag-handle column.
  function buildHead(table, forEdit) {
    const hr = table.createTHead().insertRow();
    const cols = [];
    if (forEdit && CS) cols.push(['', 'ts-handle']);
    if (CS) cols.push(['Slot', 'ts-slot']);
    cols.push(['#', 'ts-num'], ['Player', 'ts-name'], ['OVR', 'ts-ovr'], ['Pos', 'ts-pos']);
    if (CS) cols.push(['Min', 'ts-min']);
    cols.forEach(([label, cls]) => {
      const th = document.createElement('th');
      th.textContent = label;
      th.className = cls;
      hr.appendChild(th);
    });
  }

  function nameCell(tr, row, bio) {
    const td = tr.insertCell();
    td.className = 'ts-name';
    const a = document.createElement('a');
    a.href = `/players/?p=${encodeURIComponent(row.SLUG)}`;
    a.textContent = displayNameFromBio(bio.name || '') || row.SLUG || '—';
    // .ts-who holds the name and what goes with it, so a phone can lay them
    // out as two lines (CSS).
    const who = document.createElement('div');
    who.className = 'ts-who';
    td.appendChild(who);
    who.appendChild(a);
    const ovr = (currentOvr && currentOvr[row.SLUG]) || '';
    // The edit table has no OVR column on a phone; this copy shows instead.
    if (ovr) who.appendChild(ovrBadge(ovr, 'ts-ovr-inline'));
    if (bio.type === 'two-way') who.appendChild(twoWayGamesBadge(row.SLUG, '2W · '));
    td.dataset.slug = row.SLUG;
    addInjuryBadge(td, row.SLUG);
    const ovrTd = tr.insertCell();
    ovrTd.className = 'ts-ovr';
    if (ovr) ovrTd.appendChild(ovrBadge(ovr)); else ovrTd.textContent = '—';
  }

  function setActions(...btns) {
    if (!actionsEl) return;
    actionsEl.innerHTML = '';
    btns.forEach(b => actionsEl.appendChild(b));
  }

  function button(label, variant) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `ui-btn ui-btn--sm${variant ? ` ui-btn--${variant}` : ''}`;
    b.textContent = label;
    return b;
  }

  function mountTable(table, meter) {
    const gridWrap = document.createElement('div');
    gridWrap.className = 'ui-table-wrap table-wrap';
    gridWrap.appendChild(table);
    wrapEl.innerHTML = '';
    delete wrapEl.dataset.view;
    if (meter) wrapEl.appendChild(meter);
    wrapEl.appendChild(gridWrap);
  }

  const waitDot = () => {
    const w = document.createElement('span');
    w.className = 'ts-pos-wait';
    w.textContent = '●';
    w.title = 'Not set in 2K yet — waiting on the streamer';
    return w;
  };

  function renderReadView() {
    editing = coachingTab.editing.roster = false;
    const minutes = (coachingTab.record && coachingTab.record.minutes) || {};
    const table = document.createElement('table');
    table.className = 'ts-table';
    buildHead(table, false);

    const tbody = table.createTBody();
    const changes = coachingChanges();
    renderRotationStatus(changes);
    const { rows, line, filled } = orderedRows(minutes);
    const colCount = table.tHead.rows[0].cells.length;
    const split = CS ? splitMinutes(minutes) : null;
    rows.forEach((row, i) => {
      const bio = biosData[row.SLUG] || {};
      if (CS && i === 0 && line > 0) {
        const h = tbody.appendChild(sectionRow(colCount, 'Starters'));
        setSectionMeta(h, '', split.start);
      }
      if (CS && i === STARTERS && i < line) {
        const h = tbody.appendChild(sectionRow(colCount, 'Bench'));
        setSectionMeta(h, '', split.bench);
      }
      if (CS && i === line) dividerRow(tbody, colCount, false);
      const tr = tbody.insertRow();

      const slot = CS && i < line ? CS.MINUTES_SLOTS[i] : '';
      if (CS) {
        markRow(tr, i, !!slot);
        const slotTd = tr.insertCell();
        slotTd.className = 'ts-slot';
        slotTd.textContent = slot ? slotLabel(i) : '—';
      }

      const numTd = tr.insertCell();
      numTd.className = 'ts-num';
      numTd.textContent = bio.jersey_number != null && bio.jersey_number !== '' ? bio.jersey_number : '';
      if (jerseyWaiting(row.SLUG)) numTd.appendChild(waitDot());

      nameCell(tr, row, bio);

      const primary = primaryPos(bio, attributesData[row.SLUG]);
      const drawPos = into => {
        into.append(primary);
        const secondary = effectiveSecondary(bio, attributesData[row.SLUG]);
        if (secondary) {
          const sec = document.createElement('span');
          sec.className = 'ts-pos2';
          sec.textContent = ` / ${secondary}`;
          if (!bio.secondary_pos) sec.title = "2K's secondary position when his positions were set";
          into.appendChild(sec);
          if (!secondaryIsLegal(bio, attributesData[row.SLUG], secondary)) {
            const exc = posException(row.SLUG);
            const ok = exc && exc.approved && exc.secondary === secondary;
            sec.classList.add('ts-pos2-illegal');
            sec.insertAdjacentHTML('beforeend', ' <i class="ui-icon ui-icon--warning" aria-hidden="true"></i>');
            sec.title = ok ? `Outside § 2.3 (one step from ${primary}, or a position 2K has listed). A streamer OK'd it.`
              : `Outside § 2.3 (one step from ${primary}, or a position 2K has listed). It counts once a streamer OKs it.`;
            if (ok) sec.classList.add('ok');
          }
        }
        // 2K has re-rated him since his positions were set. He keeps his own
        // until the team takes 2K's, which the marker opens for an editor.
        if (twoKDiffers(bio, attributesData[row.SLUG])) {
          const hint = document.createElement(canEdit ? 'button' : 'span');
          hint.className = 'ts-pos-2k';
          hint.textContent = '2K changed';
          hint.title = "2K lists him differently now. He keeps his own positions unless his team takes 2K's";
          if (canEdit) {
            hint.type = 'button';
            hint.addEventListener('click', () => withToken(() => renderEditView({ openPos: row.SLUG })));
          }
          into.appendChild(hint);
        }
        if (posWaiting(row.SLUG)) into.appendChild(waitDot());
      };
      const posTd = tr.insertCell();
      posTd.className = 'ts-pos';
      drawPos(posTd);
      // On a phone the # and Pos columns give way to this, under the name.
      const posSub = document.createElement('div');
      posSub.className = 'ts-pos-sub';
      if (numTd.textContent) {
        const num = document.createElement('span');
        num.className = 'ts-sub-num';
        num.textContent = bio.jersey_number != null && bio.jersey_number !== '' ? `#${bio.jersey_number}` : '#';
        if (jerseyWaiting(row.SLUG)) num.appendChild(waitDot());
        posSub.appendChild(num);
      }
      drawPos(posSub);
      tr.querySelector('.ts-who').appendChild(posSub);

      if (CS) {
        const m = slot ? minutes[slot] : null;
        const minTd = tr.insertCell();
        minTd.className = 'ts-min';
        if (m && m.res) {
          minTd.innerHTML = '<span class="ts-res-tag">RES</span>';
        } else if (m && +m.minutes) {
          const mins = +m.minutes;
          minTd.innerHTML = `<span class="ts-minbar"><span style="width:${Math.min(100, mins / 48 * 100)}%"></span></span>`
            + `<span class="ts-minval">${mins}</span>`;
        } else {
          minTd.innerHTML = '<span class="ts-minval dim">—</span>';
        }
      }
    });

    let meter = null;
    if (CS) { meter = minutesMeter(); meter.update(minutes); }
    mountTable(table, meter);

    // Things the table can't say for itself: a slot shown with someone the
    // team didn't put there, and what the ● means (its title needs a mouse).
    const addNote = text => {
      const n = document.createElement('div');
      n.className = 'sn-meta open';
      n.textContent = text;
      wrapEl.appendChild(n);
    };
    const nameOf = slug => displayNameFromBio((biosData[slug] || {}).name || '') || slug;
    filled.forEach(({ left, row }) => addNote(
      `${nameOf(left)} is in the saved rotation but has left the team. ${nameOf(row.SLUG)} is shown in the open slot until the rotation is saved again.`));
    if (rows.some(r => posWaiting(r.SLUG) || jerseyWaiting(r.SLUG))) {
      addNote('● Position or jersey number not set in 2K yet. Waiting for the streamer.');
    }

    if (canEdit) {
      const btn = button('Edit');
      btn.addEventListener('click', () => withToken(() => renderEditView()));
      setActions(btn);
    }
  }

  // `opts.openPos`: a slug whose position panel opens straight away, on
  // the Details view (the read view's "2K changed" marker).
  function renderEditView(opts = {}) {
    editing = coachingTab.editing.roster = true;
    const startMinutes = (coachingTab.record && coachingTab.record.minutes) || {};
    let minutesDirty = false;

    const saveBtn = button('Save', 'primary');
    const cancelBtn = button('Cancel', 'ghost');
    const statusEl = document.createElement('span');
    statusEl.className = 'ts-status';
    // The header keeps only what ends the edit; the sort tools sit with the
    // view switch in the toolbar above the table (Lineup view only).
    setActions(statusEl, cancelBtn, saveBtn);
    const sortTools = [];
    if (CS) {
      const autoSortBtn = button('Auto-sort');
      autoSortBtn.title = 'Fill PG/SG/SF/PF/C with the best eligible player at each position, then rank the bench by OVR. A starting point, not a save';
      autoSortBtn.addEventListener('click', () => autoSort());
      const benchBtn = button('Sort bench');
      benchBtn.title = 'Order the bench by minutes, most first (ties by OVR), with RES players last. Starters and Inactive stay put';
      benchBtn.addEventListener('click', () => sortBench());
      sortTools.push(autoSortBtn, benchBtn);
    }

    const table = document.createElement('table');
    table.className = 'ts-table editing ts-view-lineup';
    buildHead(table, true);

    const tbody = table.createTBody();
    const fields = [];
    const meter = CS ? minutesMeter() : null;

    // Each player row's slot, read off the live DOM: player rows above the
    // Inactive line take the slots in order, everything else gets none.
    // Nothing is kept in sync as rows get dragged around; this just reads
    // the current state.
    function slotPlan() {
      const plan = [];
      let n = 0;
      let above = true;
      Array.from(tbody.rows).forEach(tr => {
        if (tr._divider) { above = false; return; }
        if (!tr._rosterCtl) return;
        const slot = above && CS ? (CS.MINUTES_SLOTS[n] || '') : '';
        plan.push({ tr, ctl: tr._rosterCtl, slot, i: n });
        if (slot) n++;
      });
      return plan;
    }

    // Every slot is written, an empty one as `{slug: ''}`, so a slot left
    // open is recorded as open (orderedRows reads that back).
    function minutesFromDom() {
      if (!CS) return {};
      const out = CS.emptyMinutes();
      slotPlan().forEach(({ ctl, slot }) => {
        if (!slot) return;
        out[slot] = { slug: ctl.slug, minutes: +ctl.minInput.value || 0, res: ctl.resCheck.checked };
      });
      return out;
    }

    // Two-ways can play (§ 2.2 has no call-up step), but every game they
    // play counts toward their 50. Named here once they're given minutes,
    // so it is a choice made knowingly. Never blocks the save.
    const twoWayNote = document.createElement('div');
    twoWayNote.className = 'ts-alert warning';
    twoWayNote.dataset.icon = 'warning';
    twoWayNote.hidden = true;

    function refreshTwoWayNote(minutes) {
      const playing = Object.values(minutes)
        .filter(m => m.minutes > 0 && !m.res && (biosData[m.slug] || {}).type === 'two-way')
        .map(m => `${displayNameFromBio((biosData[m.slug] || {}).name || '') || m.slug} `
          + `(${TWO_WAY_GAMES[m.slug] || 0}/${TWO_WAY_GAME_LIMIT})`);
      twoWayNote.hidden = !playing.length;
      twoWayNote.textContent = playing.length
        ? `Two-way games count toward the ${TWO_WAY_GAME_LIMIT}-game limit (§ 2.2): ${playing.join(', ')}`
        : '';
    }

    // A starter has to play near his slot. A new illegal placement blocks
    // Save (the API refuses it too); one already saved that way is flagged
    // but not blocking, matching the API, so the team can still save.
    const startersNote = document.createElement('div');
    startersNote.className = 'ts-alert danger';
    startersNote.dataset.icon = 'warning';
    startersNote.hidden = true;

    // A starter at a secondary the streamer hasn't OK'd yet saves, and is
    // named here so the team knows the slot waits on the streamer.
    const pendingNote = document.createElement('div');
    pendingNote.className = 'ts-alert warning';
    pendingNote.dataset.icon = 'warning';
    pendingNote.hidden = true;

    function refreshStarters(minutes) {
      const bad = new Map();  // slug -> line
      const waiting = [];
      let blocking = 0;
      CS.MINUTES_SLOTS.slice(0, STARTERS).forEach(slot => {
        const slug = minutes[slot] && minutes[slot].slug;
        const ok = slug ? startPositions(slug) : null;
        if (!ok || ok.includes(slot)) return;
        if (pendingStartPosition(slug) === slot) {
          waiting.push(`${displayNameFromBio((biosData[slug] || {}).name || '') || slug} at ${slot}`);
          return;
        }
        const saved = startMinutes[slot] && startMinutes[slot].slug === slug;
        if (!saved) blocking++;
        const name = displayNameFromBio((biosData[slug] || {}).name || '') || slug;
        bad.set(slug, `${name} can't start at ${slot}: he can start at ${ok.join(', ')}`
          + (saved ? ' (saved that way before this rule; move him when you can)' : ''));
      });
      Array.from(tbody.rows).forEach(tr => {
        if (tr._rosterCtl) tr.classList.toggle('ts-illegal', bad.has(tr._rosterCtl.slug));
      });
      startersNote.hidden = !bad.size;
      startersNote.textContent = [...bad.values()].join('. ');
      pendingNote.hidden = !waiting.length;
      pendingNote.textContent = waiting.length
        ? `Waiting on a streamer: ${waiting.join(', ')}. That secondary is outside § 2.3, so the start counts once a streamer OKs it by setting it in 2K.`
        : '';
      saveBtn.disabled = blocking > 0;
      saveBtn.title = blocking ? 'A starter is out of position' : '';
    }

    // Secondaries outside § 2.3, named so the team knows the streamer has to
    // OK them. Never blocks the save.
    const secNote = document.createElement('div');
    secNote.className = 'ts-alert warning';
    secNote.hidden = true;

    function refreshSecNote() {
      const lines = fields.map(f => {
        const sec = f.secSel.value || defaultSecondary(f.rowBio(), attributesData[f.slug]);
        if (secondaryIsLegal(f.rowBio(), attributesData[f.slug], sec)) return null;
        const name = displayNameFromBio((biosData[f.slug] || {}).name || '') || f.slug;
        const exc = posException(f.slug);
        const ok = exc && exc.approved && exc.secondary === sec;
        return `${name} at ${sec}${ok ? " (OK'd)" : ''}`;
      }).filter(Boolean);
      fields.forEach(f => {
        const sec = f.secSel.value || defaultSecondary(f.rowBio(), attributesData[f.slug]);
        f.secSel.classList.toggle('ts-sec-illegal', !secondaryIsLegal(f.rowBio(), attributesData[f.slug], sec));
      });
      secNote.hidden = !lines.length;
      secNote.dataset.icon = 'warning';
      secNote.textContent = lines.length
        ? `Outside § 2.3, which allows one step from the primary or a position 2K has listed: ${lines.join(', ')}. `
          + 'You can start him there now; it counts once a streamer OKs it.'
        : '';
    }

    function refreshMinutesTotal() {
      const minutes = minutesFromDom();
      if (meter) meter.update(minutes);
      refreshTwoWayNote(minutes);
      if (CS) {
        refreshStarters(minutes);
        const { start, bench } = splitMinutes(minutes);
        setSectionMeta(startersHdr, '', start);
        setSectionMeta(benchHdr, '', bench);
      }
    }

    // Relabels every row's Slot cell and enables/disables its Min controls
    // to match its new position after a drag reorder. Values already typed
    // in are left alone — a row bumped out of the top 15 just stops
    // counting toward the save, and picks back up where it was if dragged
    // back in.
    function relabelSlots() {
      if (!CS) return;
      slotPlan().forEach(({ tr, ctl, slot, i }) => {
        markRow(tr, i, !!slot);
        ctl.slotTd.textContent = slot ? slotLabel(i) : '—';
        ctl.minInput.disabled = !slot;
        ctl.minusBtn.disabled = !slot;
        ctl.plusBtn.disabled = !slot;
        ctl.resCheck.disabled = !slot;
      });
    }

    // Auto-sort: the same best-legal-starting-five algorithm the Rosters
    // tab's Depth mode already uses (computeStartingFive, teams/lineup.js —
    // highest OVR at each position, without stranding a slot a dual-eligible
    // player was needed elsewhere for), then everyone left over ranked by
    // OVR into the bench slots. A starting point to drag from, not a save —
    // nothing here writes anything until Save is clicked. Minutes/RES a
    // player already had travel with their row, since a row is just moved,
    // not rebuilt.
    // The Inactive line keeps the same number of players above it.
    function autoSort() {
      if (!CS || typeof computeStartingFive !== 'function') return;
      const keep = slotPlan().filter(p => p.slot).length;
      const bySlug = new Map();
      Array.from(tbody.rows).forEach(tr => { if (tr._rosterCtl) bySlug.set(tr._rosterCtl.slug, tr); });

      const players = activeRows.map(row => ({
        slug: row.SLUG,
        OVR: currentOvr ? currentOvr[row.SLUG] : '',
        _posList: startPositions(row.SLUG) || (biosData[row.SLUG] || {}).pos || [],
        // startPositions is in PG→C order, not primary first.
        _primary: POSITION_ORDER.includes(primaryPos(biosData[row.SLUG], attributesData[row.SLUG]))
          ? primaryPos(biosData[row.SLUG], attributesData[row.SLUG]) : undefined,
      }));
      const five = computeStartingFive(players);
      const startedSlugs = new Set(five.filter(Boolean).map(p => p.slug));
      const bench = players
        .filter(p => !startedSlugs.has(p.slug))
        .sort((a, b) => (parseFloat(b.OVR) || 0) - (parseFloat(a.OVR) || 0));

      five.concat(bench).forEach(p => {
        if (!p) return;
        const tr = bySlug.get(p.slug);
        if (tr) tbody.appendChild(tr); // re-appending an existing row moves it — this is the reorder
      });
      const playerRows = Array.from(tbody.rows).filter(tr => tr._rosterCtl);
      tbody.insertBefore(divider, playerRows[keep] || null);

      afterReorder();
    }

    // The bench by minutes, most first; ties by OVR; RES players last.
    // Starters and the Inactive section don't move. A starting point like
    // Auto-sort: nothing is saved until Save.
    function sortBench() {
      if (!CS) return;
      const bench = slotPlan().filter(p => p.slot && p.i >= STARTERS);
      const ovrOf = slug => parseFloat(currentOvr && currentOvr[slug]) || 0;
      const sorted = bench
        .map((p, idx) => ({
          tr: p.tr, idx,
          res: p.ctl.resCheck.checked ? 1 : 0,
          min: +p.ctl.minInput.value || 0,
          ovr: ovrOf(p.ctl.slug),
        }))
        .sort((a, b) => (a.res - b.res) || (b.min - a.min) || (b.ovr - a.ovr) || (a.idx - b.idx));
      if (sorted.every((s, i) => s.idx === i)) return;
      sorted.forEach(s => tbody.insertBefore(s.tr, divider));
      afterReorder();
    }

    // Puts the section headers where the rows say they go: Starters on top,
    // Bench before the 6th slotted player, and the Inactive line after the
    // 15th at most (a 16th player above it would hold no slot, so he drops
    // under it).
    function layoutRows() {
      if (!CS) return;
      const above = [];
      for (const tr of tbody.rows) {
        if (tr === divider) break;
        if (tr._rosterCtl) above.push(tr);
      }
      const max = CS.MINUTES_SLOTS.length;
      if (above.length > max) tbody.insertBefore(divider, above[max]);
      if (tbody.firstChild !== startersHdr) tbody.insertBefore(startersHdr, tbody.firstChild);
      tbody.insertBefore(benchHdr, above[STARTERS] || divider);
    }

    function afterReorder() {
      layoutRows();
      minutesDirty = true;
      relabelSlots();
      refreshMinutesTotal();
    }

    // Dragging rows. Raw mouse and touch events on `document` while a drag
    // is live, not HTML5 drag-and-drop (no touch at all on iOS Safari) or
    // Pointer Events (a real phone's page scroll still won the drag). The
    // whole row is the grab area: a mouse drag starts once it has moved a
    // few pixels, so a click is still a click; a touch starts after a short
    // press and hold, so a swipe still scrolls the page, or at once on the
    // ⠿ handle, whose touch-action stops the scroll. `touchmove` is
    // `{ passive: false }` so preventDefault() actually holds the page still.
    //
    // Picking a player up lifts his row off the table: a copy scales up with
    // a shadow and floats just above the pointer, so neither it nor the drop
    // spot is under the finger. Where he came from is left as a hatched hole.
    // The rows don't move until the drop; the drop is shown in place, loud:
    // a lit row with a SWAP flag means the two swap, a thick bar with a MOVE
    // HERE flag means he goes in there and the rest shift. The strip under
    // the lifted row says where he'd end up. On the drop the copy settles
    // into his new row, which flashes; a cancel floats it back. All motion
    // is off under prefers-reduced-motion. The page scrolls on its own near
    // the top and bottom edges.
    const HOLD_MS = 280;
    const EDGE_PX = 70;
    let drag = null;

    const isControl = el => !!el.closest('input, select, textarea, label, a, .ts-stepper, button:not(.drag-handle)');

    // Swipe to set minutes: a finger on a player's minutes, slid left or
    // right, takes a minute off or adds one every SCRUB_PX, with a big
    // readout above it (and a tick on phones that can buzz). A mouse can
    // drag the number the same way. Up or down first is a scroll, which
    // touch-action: pan-y leaves to the page; a tap is still a tap (the
    // keyboard, or the − and + buttons). Nothing is saved until Save.
    const SCRUB_PX = 9;
    function attachScrub(stepper, input, label, set) {
      let st = null;
      let readout = null;
      function draw() {
        if (!readout) {
          readout = document.createElement('div');
          readout.className = 'ts-scrub';
          readout.setAttribute('aria-hidden', 'true');
          readout.innerHTML = '<div class="ts-scrub-name"></div>'
            + '<div class="ts-scrub-val"><b></b><small>min</small><span class="ui-chip ui-chip--sm ui-chip--accent"></span></div>'
            + '<div class="ts-scrub-track"><span></span></div>'
            + '<div class="ts-scrub-hint">Slide left or right</div>';
          readout.querySelector('.ts-scrub-name').textContent = label;
          document.body.appendChild(readout);
        }
        const v = +input.value || 0;
        const d = v - st.v0;
        readout.querySelector('b').textContent = v;
        const chip = readout.querySelector('.ui-chip');
        chip.textContent = d > 0 ? `+${d}` : d < 0 ? `\u2212${-d}` : '0';
        chip.hidden = d === 0;
        readout.querySelector('.ts-scrub-track > span').style.width = `${v / 48 * 100}%`;
        const r = stepper.getBoundingClientRect();
        const half = readout.offsetWidth / 2;
        readout.style.left = `${Math.max(half + 8, Math.min(window.innerWidth - half - 8, r.left + r.width / 2))}px`;
        readout.style.top = `${r.top - 10}px`;
      }
      function start(x, y, kind) {
        if (input.disabled || drag) return false;
        st = { x, y, v0: +input.value || 0, on: false, kind };
        return true;
      }
      function move(x, y, ev) {
        if (!st) return;
        const dx = x - st.x, dy = y - st.y;
        if (!st.on) {
          if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) { end(); return; } // a scroll
          if (Math.abs(dx) < 6) return;
          st.on = true;
          st.x = x; // count from here, so the first minute isn't a jump
          stepper.classList.add('scrubbing');
          document.body.classList.add('ts-scrubbing');
          input.blur();
        }
        if (ev && ev.cancelable) ev.preventDefault();
        const v = Math.max(0, Math.min(48, st.v0 + Math.round((x - st.x) / SCRUB_PX)));
        if (v !== (+input.value || 0)) {
          set(v);
          if (st.kind === 'touch' && navigator.vibrate) navigator.vibrate(4);
        }
        draw();
      }
      function end(ev) {
        if (!st) return;
        const was = st.on;
        st = null;
        stepper.classList.remove('scrubbing');
        document.body.classList.remove('ts-scrubbing');
        if (readout) { readout.remove(); readout = null; }
        // After a swipe, no click on the button the finger let go over.
        if (was && ev && ev.cancelable) ev.preventDefault();
      }
      stepper.addEventListener('touchstart', e => {
        if (e.touches.length === 1) start(e.touches[0].clientX, e.touches[0].clientY, 'touch');
      }, { passive: true });
      stepper.addEventListener('touchmove', e => {
        if (e.touches[0]) move(e.touches[0].clientX, e.touches[0].clientY, e);
      }, { passive: false });
      stepper.addEventListener('touchend', e => end(e));
      stepper.addEventListener('touchcancel', () => end());
      // The mouse scrubs from the number only; − and + stay buttons.
      input.addEventListener('mousedown', e => {
        if (e.button !== 0 || !start(e.clientX, e.clientY, 'mouse')) return;
        const mm = ev => move(ev.clientX, ev.clientY, ev);
        const mu = ev => {
          document.removeEventListener('mousemove', mm);
          document.removeEventListener('mouseup', mu);
          end(ev);
        };
        document.addEventListener('mousemove', mm);
        document.addEventListener('mouseup', mu);
      });
    }
    const lineupView = () => table.classList.contains('ts-view-lineup');

    function scrollerFor(el) {
      for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
        const oy = getComputedStyle(n).overflowY;
        if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight) return n;
      }
      return null; // the window
    }

    const reducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    // A copy of the row in a table of its own, its cells pinned to the
    // widths they have on the page, so the lifted row reads as the row.
    function liftedCopy(tr) {
      const t = document.createElement('table');
      t.className = table.className;
      const row = tr.cloneNode(true);
      row.classList.remove('dragging', 'ts-swap-target');
      Array.from(tr.cells).forEach((td, i) => {
        row.cells[i].style.width = `${td.getBoundingClientRect().width}px`;
      });
      t.createTBody().appendChild(row);
      return t;
    }

    function overlay(cls) {
      const el = document.createElement('div');
      el.className = cls;
      el.hidden = true;
      el.setAttribute('aria-hidden', 'true');
      document.body.appendChild(el);
      return el;
    }

    function beginDrag(tr, x, y) {
      const rect = tr.getBoundingClientRect();
      const ghost = document.createElement('div');
      ghost.className = 'ts-lift';
      ghost.setAttribute('aria-hidden', 'true');
      const tag = document.createElement('div');
      tag.className = 'ts-lift-tag';
      ghost.append(liftedCopy(tr), tag);
      ghost.style.left = `${rect.left}px`;
      ghost.style.width = `${rect.width}px`;
      ghost.style.top = `${rect.top}px`;
      document.body.appendChild(ghost);
      const bar = overlay('ts-drop-bar');
      bar.innerHTML = '<span class="ts-drop-tag"></span>';
      const flag = overlay('ts-drop-tag ts-drop-flag');
      tr.classList.add('dragging');
      document.body.classList.add('ts-dragging');
      drag = { tr, ghost, tag, bar, flag, x, y, target: null, lit: null, raf: 0, scroller: scrollerFor(table) };
      // Next frame, so the scale and the rise animate from the row itself.
      requestAnimationFrame(() => {
        ghost.classList.add('up');
        setTimeout(() => ghost.classList.add('tracking'), 170);
      });
      dragMove(x, y);
      drag.raf = requestAnimationFrame(autoScroll);
    }

    function dragMove(x, y) {
      if (!drag) return;
      drag.x = x; drag.y = y;
      findTarget();
      placeGhost();
    }

    // The lifted row sits with its bottom edge just above the pointer.
    function placeGhost() {
      const { ghost, y } = drag;
      ghost.style.top = `${Math.max(4, y - ghost.offsetHeight - 24)}px`;
    }

    // What a drop at the pointer would do: {swap: row} or {before: node}
    // (null = the end of the table).
    function findTarget() {
      const { y, tr: dragged } = drag;
      const rows = Array.from(tbody.rows);
      let target = null;
      let hit = null;
      for (const r of rows) {
        const b = r.getBoundingClientRect();
        if (y >= b.top && y < b.bottom) { hit = { r, b }; break; }
      }
      const firstPlayer = rows.find(r => r._rosterCtl);
      if (!hit) {
        target = y < rows[0].getBoundingClientRect().top ? { before: firstPlayer } : { before: null };
      } else if (hit.r === dragged) {
        target = null;
      } else if (hit.r._rosterCtl) {
        const f = (y - hit.b.top) / hit.b.height;
        target = f < 0.25 ? { before: hit.r } : f > 0.75 ? { before: hit.r.nextSibling } : { swap: hit.r };
      } else if (hit.r === startersHdr) {
        target = { before: firstPlayer };
      } else {
        // The Bench header or the Inactive line: the top of that section.
        target = { before: hit.r.nextSibling };
      }
      if (target && 'before' in target && (target.before === dragged || target.before === dragged.nextSibling)) target = null;
      drag.target = target;
      showTarget();
    }

    const nameOf = tr => tr.querySelector('.ts-name a').textContent;

    // Where the dragged player would land: his slot label, or 'Inactive'.
    function landing(target) {
      if (target.swap) {
        const t = target.swap._rosterCtl.slotTd.textContent;
        return t === '—' ? 'Inactive' : t;
      }
      const rows = Array.from(tbody.rows);
      const seq = rows.filter(r => (r._rosterCtl || r === divider) && r !== drag.tr);
      let at = seq.length;
      if (target.before) {
        for (let i = rows.indexOf(target.before); i < rows.length; i++) {
          const k = seq.indexOf(rows[i]);
          if (k >= 0) { at = k; break; }
        }
      }
      seq.splice(at, 0, drag.tr);
      const n = seq.indexOf(drag.tr);
      const d = seq.indexOf(divider);
      return n > d || n >= CS.MINUTES_SLOTS.length ? 'Inactive' : slotLabel(n);
    }

    function showTarget() {
      const { target, tag, bar, flag, tr } = drag;
      // The strip under the lifted row: where a drop would put him.
      if (!target) {
        tag.textContent = 'Drop on a player to swap, between rows to move';
        tag.classList.add('idle');
      } else {
        const to = landing(target);
        const strong = document.createElement('b');
        strong.textContent = to;
        tag.classList.remove('idle');
        tag.replaceChildren(to === 'Inactive' ? 'Out of the game: ' : 'To ', strong);
        if (target.swap) tag.append(` · swaps with ${nameOf(target.swap)}`);
      }
      const lit = target && target.swap ? target.swap : null;
      if (drag.lit !== lit) {
        if (drag.lit) drag.lit.classList.remove('ts-swap-target');
        if (lit) lit.classList.add('ts-swap-target');
        drag.lit = lit;
      }
      const tb = table.getBoundingClientRect();
      if (lit) {
        const r = lit.getBoundingClientRect();
        flag.hidden = false;
        flag.textContent = 'Swap';
        flag.style.left = `${tb.right - 8}px`;
        flag.style.top = `${r.top + r.height / 2}px`;
      } else {
        flag.hidden = true;
      }
      if (!target || target.swap) { bar.hidden = true; return; }
      let y;
      if (target.before) y = target.before.getBoundingClientRect().top;
      else y = tbody.rows[tbody.rows.length - 1].getBoundingClientRect().bottom;
      bar.hidden = false;
      bar.style.left = `${tb.left}px`;
      bar.style.width = `${tb.width}px`;
      bar.style.top = `${y}px`;
      const to = landing(target);
      bar.firstChild.textContent = to === 'Inactive' ? 'Out of the game' : `Move here · ${to}`;
    }

    function autoScroll() {
      if (!drag) return;
      const top = drag.scroller ? drag.scroller.getBoundingClientRect().top : 0;
      const bottom = drag.scroller ? drag.scroller.getBoundingClientRect().bottom : window.innerHeight;
      let dy = 0;
      if (drag.y < top + EDGE_PX) dy = -Math.ceil((top + EDGE_PX - drag.y) / EDGE_PX * 16);
      else if (drag.y > bottom - EDGE_PX) dy = Math.ceil((drag.y - (bottom - EDGE_PX)) / EDGE_PX * 16);
      if (dy) {
        if (drag.scroller) drag.scroller.scrollTop += dy; else window.scrollBy(0, dy);
        findTarget();
      }
      drag.raf = requestAnimationFrame(autoScroll);
    }

    function swapRows(a, b) {
      const mark = document.createComment('');
      a.replaceWith(mark);
      b.replaceWith(a);
      mark.replaceWith(b);
    }

    function endDrag(apply) {
      if (!drag) return;
      const { tr, ghost, bar, flag, target, lit, raf } = drag;
      cancelAnimationFrame(raf);
      bar.remove();
      flag.remove();
      if (lit) lit.classList.remove('ts-swap-target');
      document.body.classList.remove('ts-dragging');
      drag = null;
      const moved = apply && target;
      if (moved) {
        if (target.swap) swapRows(tr, target.swap);
        else tbody.insertBefore(tr, target.before);
        afterReorder();
      }
      // Settle: the lifted copy drops into the row's place (its new one, or
      // back where it was), then the row comes back and, if it moved,
      // flashes, along with the player it swapped with.
      const finish = () => {
        ghost.remove();
        if (!drag || drag.tr !== tr) tr.classList.remove('dragging');
        if (!moved || reducedMotion()) return;
        const rows = target.swap ? [tr, target.swap] : [tr];
        rows.forEach(r => {
          r.classList.remove('ts-landed');
          void r.offsetWidth; // restart the animation
          r.classList.add('ts-landed');
          setTimeout(() => r.classList.remove('ts-landed'), 900);
        });
      };
      if (reducedMotion()) { finish(); return; }
      const r = tr.getBoundingClientRect();
      ghost.classList.add('landing');
      ghost.classList.remove('up');
      ghost.style.top = `${r.top}px`;
      ghost.style.left = `${r.left}px`;
      setTimeout(finish, 190);
    }

    document.addEventListener('keydown', e => {
      if (drag && e.key === 'Escape') endDrag(false);
    });

    tbody.addEventListener('mousedown', e => {
      if (e.button !== 0 || !lineupView() || drag) return;
      const tr = e.target.closest('tr');
      if (!tr || !tr._rosterCtl || isControl(e.target)) return;
      e.preventDefault(); // no text selection
      const sx = e.clientX, sy = e.clientY;
      let started = false;
      const move = ev => {
        if (!started) {
          if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
          started = true;
          beginDrag(tr, sx, sy);
        }
        dragMove(ev.clientX, ev.clientY);
      };
      const up = () => {
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
        if (started) endDrag(true);
      };
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    });

    let pressing = false;
    tbody.addEventListener('touchstart', e => {
      if (e.touches.length !== 1 || !lineupView() || drag) return;
      const tr = e.target.closest('tr');
      if (!tr || !tr._rosterCtl || isControl(e.target)) return;
      const t = e.touches[0];
      const sx = t.clientX, sy = t.clientY;
      let lx = sx, ly = sy, started = false;
      pressing = true;
      const start = () => {
        timer = null;
        started = true;
        if (navigator.vibrate) navigator.vibrate(10);
        beginDrag(tr, lx, ly);
      };
      const move = ev => {
        const p = ev.touches[0];
        if (!p) return;
        lx = p.clientX; ly = p.clientY;
        if (!started) {
          // Moved before the hold finished: it's a scroll, not a drag.
          if (Math.hypot(lx - sx, ly - sy) > 8) done();
          return;
        }
        if (ev.cancelable) ev.preventDefault();
        dragMove(lx, ly);
      };
      const done = ev => {
        clearTimeout(timer);
        pressing = false;
        document.removeEventListener('touchmove', move);
        document.removeEventListener('touchend', done);
        document.removeEventListener('touchcancel', done);
        if (started) endDrag(!ev || ev.type === 'touchend');
      };
      document.addEventListener('touchmove', move, { passive: false });
      document.addEventListener('touchend', done);
      document.addEventListener('touchcancel', done);
      let timer = e.target.closest('.drag-handle') ? null : setTimeout(start, HOLD_MS);
      if (!timer) start();
    }, { passive: true });
    // A press and hold opens the context menu on Android; not while dragging.
    tbody.addEventListener('contextmenu', e => { if (pressing || drag) e.preventDefault(); });

    // The handle is a button, so the keyboard can reorder too: arrow keys
    // move a player one place, across the Inactive line as well.
    function nudge(tr, dir) {
      const order = Array.from(tbody.rows).filter(r => r._rosterCtl || r === divider);
      const other = order[order.indexOf(tr) + dir];
      if (!other) return;
      if (other === divider) tbody.insertBefore(tr, dir < 0 ? divider : divider.nextSibling);
      else swapRows(tr, other);
      afterReorder();
    }

    const { rows: startRows, line: startLine, filled } = orderedRows(startMinutes);
    // A vacated slot was given to someone else, so Save has to send it.
    if (filled.length) minutesDirty = true;
    let divider = null;
    const colCount = table.tHead.rows[0].cells.length;
    const startersHdr = sectionRow(colCount, 'Starters');
    const benchHdr = sectionRow(colCount, 'Bench');
    startRows.forEach((row, i) => {
      if (CS && i === startLine) divider = dividerRow(tbody, colCount, true);
      const bio = biosData[row.SLUG] || {};
      const jersey = bio.jersey_number ?? '';
      // A pick that matches the default, or 'none' when there is none, is the
      // same as leaving it, and shows as that.
      const twoKSecRow = defaultSecondary(bio, attributesData[row.SLUG]);
      const secondaryPos = (bio.secondary_pos === twoKSecRow || (bio.secondary_pos === 'none' && !twoKSecRow))
        ? '' : (bio.secondary_pos || '');

      const tr = tbody.insertRow();
      tr.classList.add('ts-row');

      if (CS) {
        const handleTd = tr.insertCell();
        handleTd.className = 'ts-handle';
        const handle = document.createElement('button');
        handle.type = 'button';
        handle.className = 'drag-handle';
        handle.textContent = '⠿';
        handle.title = 'Drag to move him: drop on a player to swap, between rows to slot in. Arrow keys move him one place';
        handle.setAttribute('aria-label', `Move ${displayNameFromBio(bio.name || '') || row.SLUG} (arrow keys)`);
        handle.addEventListener('keydown', e => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          e.preventDefault();
          nudge(tr, e.key === 'ArrowUp' ? -1 : 1);
          handle.focus();
        });
        handleTd.appendChild(handle);
      }

      let slotTd = null;
      if (CS) {
        slotTd = tr.insertCell();
        slotTd.className = 'ts-slot';
      }

      const numTd = tr.insertCell();
      numTd.className = 'ts-num';
      const jerseyInput = document.createElement('input');
      jerseyInput.type = 'text';
      jerseyInput.inputMode = 'numeric';
      jerseyInput.maxLength = 2;
      jerseyInput.pattern = '\\d{1,2}';
      jerseyInput.value = jersey;
      jerseyInput.placeholder = '#';
      jerseyInput.className = 'ts-input ts-num-input';
      jerseyInput.setAttribute('aria-label', 'Jersey number');
      numTd.appendChild(jerseyInput);

      nameCell(tr, row, bio);

      const posTd = tr.insertCell();
      posTd.className = 'ts-pos';
      const posWrap = document.createElement('span');
      posWrap.className = 'ts-pos-edit';
      // One button per player shows his positions; tapping it opens a panel
      // (openPositionPanel) for the three choices: take 2K's current
      // positions (§ 2.3, offered only when 2K lists him differently), the
      // secondary, and the pin. `pos` holds the row's choices; the objects
      // below give Save and the § 2.3 note the same shape as before.
      const twoKNow = twoKDiffers(bio, attributesData[row.SLUG]);
      const pos = { take2k: false, sec: secondaryPos, pin: posLocked(row.SLUG) };
      const rowBio = () => (pos.take2k ? bioWith2K(bio, twoKNow) : bio);
      const curPrimary = () => primaryPos(rowBio(), attributesData[row.SLUG]);
      const curDefaultSec = () => defaultSecondary(rowBio(), attributesData[row.SLUG]);
      const rowPrimary = primaryPos(bio, attributesData[row.SLUG]);
      const posBtn = document.createElement('button');
      posBtn.type = 'button';
      posBtn.className = 'ts-pos-btn';
      posBtn.dataset.slug = row.SLUG;
      const take2k = twoKNow ? { get value() { return pos.take2k ? '2k' : ''; } } : null;
      const secSel = { get value() { return pos.sec; }, classList: posBtn.classList };
      const pinCheck = { get checked() { return pos.pin; } };
      // Lineup view shows the positions as text; the button is on Details.
      const posText = document.createElement('span');
      posText.className = 'ts-pos-text';
      // On a phone the Pos column gives way, and this copy under the name
      // shows instead (CSS).
      const posSub = document.createElement('div');
      posSub.className = 'ts-pos-sub';
      tr.querySelector('.ts-who').appendChild(posSub);
      const posLabel = () => {
        const sec = pos.sec === 'none' ? '' : (pos.sec || curDefaultSec());
        const f = document.createDocumentFragment();
        f.append(curPrimary());
        if (sec) {
          const s2 = document.createElement('span');
          s2.className = 'ts-pos2';
          s2.textContent = ` / ${sec}`;
          f.appendChild(s2);
        }
        return f;
      };
      const syncPosText = () => {
        posText.replaceChildren(posLabel());
        posSub.replaceChildren(posLabel());
        posBtn.replaceChildren(posLabel());
        if (pos.pin) posBtn.insertAdjacentHTML('beforeend', ' <i class="ui-icon ui-icon--pin ts-pin-mark" aria-hidden="true"></i>');
        if (twoKNow && !pos.take2k) posBtn.insertAdjacentHTML('beforeend', ' <span class="ts-pos-2k">2K changed</span>');
        posBtn.setAttribute('aria-label', `Positions for ${displayNameFromBio(bio.name || '') || row.SLUG}: ${posBtn.textContent.trim()}. Tap to change`);
      };
      posBtn.addEventListener('click', () => openPositionPanel({
        name: displayNameFromBio(bio.name || '') || row.SLUG,
        bio, attrSnap: attributesData[row.SLUG], twoKNow, rowPrimary, pos,
        onDone: () => { refreshSecNote(); syncPosText(); },
      }));
      posWrap.appendChild(posBtn);
      syncPosText();
      posTd.append(posText, posWrap);

      if (CS) {
        const slot = i < startLine ? CS.MINUTES_SLOTS[i] : '';
        const existing = slot ? startMinutes[slot] : null;
        markRow(tr, i, !!slot);
        slotTd.textContent = slot ? slotLabel(i) : '—';

        // Minutes and RES share one cell — a reserve player has no minutes
        // figure to show alongside, so they were never independent columns.
        // The stepper dims while RES is on (CSS, off the checkbox).
        const minWrap = document.createElement('div');
        minWrap.className = 'ts-min-edit';
        const stepper = document.createElement('div');
        stepper.className = 'ts-stepper';
        const minInput = document.createElement('input');
        minInput.type = 'number'; minInput.min = '0'; minInput.max = '48';
        minInput.inputMode = 'numeric';
        minInput.value = String(existing ? (existing.minutes || 0) : 0);
        minInput.disabled = !slot;
        minInput.setAttribute('aria-label', 'Minutes');
        minInput.addEventListener('input', () => { minutesDirty = true; refreshMinutesTotal(); });
        // Plus/minus steppers so a coach can nudge a player's minutes by one
        // without having to type over the field each time.
        function stepMinutes(delta) {
          const next = Math.min(48, Math.max(0, (+minInput.value || 0) + delta));
          if (next === +minInput.value) return;
          minInput.value = String(next);
          minutesDirty = true;
          refreshMinutesTotal();
        }
        const minusBtn = document.createElement('button');
        minusBtn.type = 'button';
        minusBtn.textContent = '−';
        minusBtn.setAttribute('aria-label', 'Decrease minutes');
        minusBtn.disabled = !slot;
        minusBtn.addEventListener('click', () => stepMinutes(-1));
        const plusBtn = document.createElement('button');
        plusBtn.type = 'button';
        plusBtn.textContent = '+';
        plusBtn.setAttribute('aria-label', 'Increase minutes');
        plusBtn.disabled = !slot;
        plusBtn.addEventListener('click', () => stepMinutes(1));
        stepper.append(minusBtn, minInput, plusBtn);
        attachScrub(stepper, minInput, displayNameFromBio(bio.name || '') || row.SLUG, v => {
          if (v === +minInput.value) return;
          minInput.value = String(v);
          minutesDirty = true;
          refreshMinutesTotal();
        });

        const resLabel = document.createElement('label');
        resLabel.className = 'ts-res';
        resLabel.title = 'Reserve — dressed, but gets no minutes';
        const resCheck = document.createElement('input');
        resCheck.type = 'checkbox';
        resCheck.checked = !!(existing && existing.res);
        resCheck.disabled = !slot;
        resCheck.addEventListener('change', () => { minutesDirty = true; refreshMinutesTotal(); });
        resLabel.append(resCheck, document.createTextNode('RES'));

        minWrap.append(stepper, resLabel);
        const minTd = tr.insertCell();
        minTd.className = 'ts-min';
        minTd.appendChild(minWrap);

        tr._rosterCtl = { slug: row.SLUG, slotTd, minInput, minusBtn, plusBtn, resCheck };
      }

      fields.push({
        slug: row.SLUG, primary: rowPrimary, jerseyInput, secSel, pinCheck, take2k, rowBio,
        originalJersey: String(jersey), originalSecondaryPos: secondaryPos,
      });
    });
    if (CS) {
      if (!divider) divider = dividerRow(tbody, colCount, true);
      layoutRows();
    }

    refreshMinutesTotal();
    mountTable(table, meter);
    // One line of help per view, in place of the paragraph that used to sit
    // over the whole table.
    const HELP = {
      lineup: '<b>Drag</b> a player to reorder him (on a phone, press and hold first). Drop him <b>on a player</b> to swap the two, or <b>between rows</b> to slot him in. Players under Inactive are not in the game. <b>Swipe</b> a player\'s minutes left or right to change them.',
      details: '<b>Tap</b> a player\'s positions to change his secondary, take 2K\'s new positions, or have the streamer check them before every game.',
    };
    const help = document.createElement('p');
    help.className = 'ts-help';
    const setView = key => {
      table.classList.toggle('ts-view-lineup', key === 'lineup');
      table.classList.toggle('ts-view-details', key === 'details');
      wrapEl.dataset.view = key;
      help.innerHTML = HELP[key];
    };
    if (CS) {
      // Lineup: order and minutes. Details: jersey #, secondary position,
      // pin. The same rows in the same order, so a switch loses nothing.
      const toolbar = document.createElement('div');
      toolbar.className = 'ts-toolbar';
      const toggle = document.createElement('div');
      toggle.className = 'ui-segmented ts-view-toggle';
      toggle.setAttribute('role', 'group');
      toggle.setAttribute('aria-label', 'Edit view');
      [['lineup', 'Lineup'], ['details', 'Details']].forEach(([key, label]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.dataset.view = key;
        const on = key === 'lineup';
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
        b.addEventListener('click', () => {
          setView(key);
          toggle.querySelectorAll('button').forEach(x => {
            const sel = x === b;
            x.classList.toggle('active', sel);
            x.setAttribute('aria-pressed', String(sel));
          });
        });
        toggle.appendChild(b);
      });
      const tools = document.createElement('div');
      tools.className = 'ts-tools ts-tools-lineup';
      tools.append(...sortTools);
      toolbar.append(toggle, tools);
      wrapEl.insertBefore(help, wrapEl.firstChild);
      wrapEl.insertBefore(toolbar, wrapEl.firstChild);
      setView(opts.openPos ? 'details' : 'lineup');
      if (opts.openPos) toggle.querySelectorAll('button').forEach(x => {
        const sel = x.dataset.view === 'details';
        x.classList.toggle('active', sel);
        x.setAttribute('aria-pressed', String(sel));
      });
    } else {
      wrapEl.insertBefore(help, wrapEl.firstChild);
      setView('details');
    }
    refreshSecNote();
    if (opts.openPos) {
      const btn = [...table.querySelectorAll('.ts-pos-btn')].find(b => b.dataset.slug === opts.openPos);
      if (btn) btn.click();
    }
    secNote.classList.add('ts-only-details');
    twoWayNote.classList.add('ts-only-lineup');
    wrapEl.insertBefore(secNote, wrapEl.lastChild);
    wrapEl.insertBefore(twoWayNote, wrapEl.lastChild);
    wrapEl.insertBefore(startersNote, wrapEl.lastChild);
    wrapEl.insertBefore(pendingNote, wrapEl.lastChild);

    cancelBtn.addEventListener('click', () => renderReadView());

    saveBtn.addEventListener('click', async () => {
      const changed = fields.filter(({ jerseyInput, secSel, take2k, originalJersey, originalSecondaryPos }) =>
        String(jerseyInput.value.trim()) !== originalJersey || secSel.value !== originalSecondaryPos
        || (take2k && take2k.value === '2k')
      );
      // Send only the pins that changed.
      const pins = {};
      fields.forEach(f => {
        if (f.pinCheck.checked !== posLocked(f.slug)) pins[f.slug] = f.pinCheck.checked;
      });
      const pinsDirty = Object.keys(pins).length > 0;
      if (!changed.length && !minutesDirty && !pinsDirty) { renderReadView(); return; }

      saveBtn.disabled = true;
      cancelBtn.disabled = true;
      statusEl.textContent = 'Saving…';

      try {
        const token = getToken();
        const requests = changed.map(({ slug, jerseyInput, secSel, take2k }) => {
          const val = jerseyInput.value.trim();
          const jersey_number = val === '' ? null : val;
          const secondary_pos = secSel.value === '' ? null : secSel.value;
          const take_2k_position = !!(take2k && take2k.value === '2k');
          return fetch(`/api/players/${slug}/team-settings`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ jersey_number, secondary_pos, take_2k_position }),
          });
        });
        // Minutes live on the coaching-settings record alongside `values`
        // (points of emphasis, sliders, pools — edited in the Coaching
        // Profile section, untouched here). PUT replaces both fields
        // together, so this always resends the team's current `values` as
        // loaded — saving a jersey number alone must not wipe them.
        let coachingReq = null;
        if (minutesDirty && CS) {
          const values = (coachingTab.record && coachingTab.record.values) || CS.emptyValues();
          coachingReq = fetch(`/api/coaching-settings/${abbr}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ values, minutes: minutesFromDom() }),
          });
          requests.push(coachingReq);
        }
        // The pins go after the positions, so a refused position leaves the
        // pins unsaved too.
        const results = await Promise.all(requests);
        if (pinsDirty && results.every(r => r.ok)) {
          results.push(await fetch(`/api/position-checks/${abbr}/pins`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ pins }),
          }));
        }

        const failed = results.find(r => !r.ok);
        if (failed) {
          if (failed.status === 401) {
            localStorage.removeItem(TOKEN_KEY);
            statusEl.textContent = 'Invalid token — cleared. Try again.';
          } else {
            const err = await failed.json().catch(() => ({}));
            statusEl.textContent = `Error: ${err.detail || failed.status}`;
          }
          saveBtn.disabled = false;
          cancelBtn.disabled = false;
          return;
        }

        // A reload would drop the Coaching Profile's unsaved edits, so while
        // it is open, apply what was saved here and redraw this section only.
        if (coachingTab.editing.profile) {
          if (coachingReq) coachingTab.record = await (await coachingReq).json();
          refreshCoachingHistory();
          changed.forEach(({ slug, jerseyInput, secSel, take2k, rowBio }) => {
            if (take2k && take2k.value === '2k') biosData[slug] = { ...rowBio(), pos: undefined };
            const bio = biosData[slug] || (biosData[slug] = {});
            const val = jerseyInput.value.trim();
            bio.jersey_number = val === '' ? null : val;
            bio.secondary_pos = secSel.value === '' ? null : secSel.value;
          });
          if (pinsDirty) posChecks = await results[results.length - 1].json();
          renderReadView();
          return;
        }

        statusEl.textContent = 'Saved!';
        setTimeout(() => location.reload(), 700);
      } catch {
        statusEl.textContent = 'Network error';
        saveBtn.disabled = false;
        cancelBtn.disabled = false;
      }
    });
  }

  coachingTab.redraw.roster = () => { if (!editing) renderReadView(); };
  renderReadView();
}

// Note to the streamer — one free-text note per team, for whoever streams
// its games. A streamer marks it clear on /committees/stream; saving it
// again reopens it. Stored apart from the coach profile
// (GET/PUT /api/coaching-notes), private the same way.
const STREAMER_NOTE_MAX = 1000;
function setupStreamerNote() {
  const wrapEl = document.getElementById('streamer-note-wrap');
  const actionsEl = document.getElementById('streamer-note-actions');
  if (!wrapEl) return;
  const canEdit = canEditCoachingSettings(abbr);
  let note = null;

  const authHeaders = () => {
    const token = getToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  };
  const fmtWhen = iso => iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';

  function btn(label, variant) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `ui-btn ui-btn--sm${variant ? ` ui-btn--${variant}` : ''}`;
    b.textContent = label;
    return b;
  }

  function renderRead() {
    wrapEl.innerHTML = '';
    actionsEl.innerHTML = '';
    if (!note || !note.text) {
      const empty = document.createElement('div');
      empty.className = 'sn-meta';
      empty.textContent = 'No note.';
      wrapEl.appendChild(empty);
    } else {
      const text = document.createElement('div');
      text.className = 'sn-text';
      text.textContent = note.text;
      const meta = document.createElement('div');
      meta.className = 'sn-meta ' + (note.cleared_at ? 'clear' : 'open');
      if (note.cleared_at) meta.dataset.icon = 'check';
      meta.textContent = note.cleared_at
        ? `Marked clear by ${note.cleared_by || 'a streamer'}, ${fmtWhen(note.cleared_at)}`
        : `Waiting for the streamer · saved ${fmtWhen(note.updated_at)} by ${note.updated_by || 'unknown'}`;
      wrapEl.append(text, meta);
    }
    if (canEdit) {
      const b = btn(note && note.text ? 'Edit' : 'Write note');
      b.addEventListener('click', () => withToken(() => renderEdit()));
      actionsEl.appendChild(b);
    }
  }

  async function save(text, statusEl, buttons) {
    buttons.forEach(b => { b.disabled = true; });
    statusEl.textContent = 'Saving…';
    try {
      const r = await fetch(`/api/coaching-notes/${abbr}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ text }),
      });
      if (!r.ok) {
        if (r.status === 401) localStorage.removeItem(TOKEN_KEY);
        const err = await r.json().catch(() => ({}));
        statusEl.textContent = r.status === 401 ? 'Invalid token — cleared. Try again.' : `Error: ${err.detail || r.status}`;
        buttons.forEach(b => { b.disabled = false; });
        return;
      }
      const rec = await r.json();
      note = rec && rec.text ? rec : null;
      renderRead();
      refreshCoachingHistory();
    } catch {
      statusEl.textContent = 'Network error';
      buttons.forEach(b => { b.disabled = false; });
    }
  }

  function renderEdit() {
    wrapEl.innerHTML = '';
    actionsEl.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'sn-edit';
    const ta = document.createElement('textarea');
    ta.className = 'ui-textarea';
    ta.maxLength = STREAMER_NOTE_MAX;
    ta.value = (note && note.text) || '';
    ta.placeholder = 'Anything the streamer should know before your games';
    ta.setAttribute('aria-label', 'Note to the streamer');
    const count = document.createElement('span');
    count.className = 'sn-count';
    const syncCount = () => { count.textContent = `${ta.value.length} / ${STREAMER_NOTE_MAX}`; };
    ta.addEventListener('input', syncCount);
    syncCount();
    box.appendChild(ta);
    wrapEl.appendChild(box);

    const saveBtn = btn('Save', 'primary');
    const cancelBtn = btn('Cancel', 'ghost');
    const buttons = [saveBtn, cancelBtn];
    actionsEl.append(count);
    if (note && note.text) {
      const delBtn = btn('Delete', 'ghost');
      delBtn.addEventListener('click', () => save('', count, buttons.concat(delBtn)));
      buttons.push(delBtn);
      actionsEl.appendChild(delBtn);
    }
    actionsEl.append(cancelBtn, saveBtn);
    cancelBtn.addEventListener('click', () => renderRead());
    saveBtn.addEventListener('click', () => save(ta.value, count, buttons));
    ta.focus();
  }

  fetch('/api/coaching-notes', { headers: authHeaders() })
    .then(r => r.ok ? r.json() : {})
    .catch(() => ({}))
    .then(data => { note = (data && data[abbr]) || null; renderRead(); });
}

// Coaching History — every version of this team's rotation, coach profile
// and note to the streamer (GET /api/coaching-history/{team}, nbn-api's
// routers/coaching_history.py). Private like the rest of the tab: the team's
// own role, plus streamers and admin. A save says what it changed from the
// save before; an entry into 2K says what changed in the game, and lists the
// games 2K played on it (matched on entered_at, the stamp game-starters.jsonl
// puts on each game). Opening a version shows it whole, through the same
// CoachingSettings.renderReadOnly as the profile above, with the changes
// highlighted.
let refreshCoachingHistory = () => {};

// What changed last, who by and when, and whether it is in 2K yet
// (CoachingSettings.settingChanges): one line under each profile setting, and
// one for the rotation as a whole. History has the player-by-player detail.
// `coachingTab.history` lands after the first draw, and again after every save
// on the tab, so both sections redraw then unless they are being edited.
const coachingWhen = iso => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function coachingChanges() {
  const CS = window.CoachingSettings;
  return CS ? CS.settingChanges(coachingTab.record, coachingTab.history) : { last: {}, waiting: {} };
}

function settingChangeLine(changes, key) {
  const last = changes.last[key], waiting = changes.waiting[key];
  if (!last && !waiting) return null;
  const el = document.createElement('span');
  el.className = 'set-change';
  const add = (text, cls) => {
    const n = document.createElement('span');
    if (cls) n.className = cls;
    n.textContent = text;
    el.appendChild(n);
  };
  // What 2K has is only worth saying when it isn't the "was" value.
  const behind = waiting && !(last && last.was === waiting.in2k) ? `2K has ${waiting.in2k}` : '';
  add([last && `was ${last.was}`, behind].filter(Boolean).join(' · '), 'was');
  const waits = waiting || changes.firstEntry;
  add(waits ? 'Not in 2K yet' : 'In 2K', `in2k ${waits ? 'wait' : 'done'}`);
  if (last) add(`${last.by || 'unknown'} · ${coachingWhen(last.at)}`, 'who');
  return el;
}

// The line under a section's heading: a 2K badge, then who did what and when.
function drawSettingsBy(id, waits, label, text) {
  const el = document.getElementById(id);
  if (!el) return;
  el.innerHTML = '';
  if (!coachingTab.record) return;
  const badge = document.createElement('span');
  badge.className = `ui-badge ui-badge--${waits ? 'warning' : 'success'}`;
  badge.textContent = label;
  el.appendChild(badge);
  if (!text) return;
  const by = document.createElement('span');
  by.textContent = text;
  el.appendChild(by);
}

function renderRotationStatus(changes) {
  const waits = !!changes.waiting.rotation || !!changes.firstEntry;
  const last = changes.last.rotation;
  drawSettingsBy('rotation-by', waits, waits ? 'Not in 2K yet' : 'In 2K',
    last ? `Changed ${coachingWhen(last.at)} by ${last.by || 'unknown'}` : '');
}

function renderProfileStatus(changes) {
  const record = coachingTab.record || {};
  const n = Object.keys(changes.waiting).filter(k => k !== 'rotation').length;
  drawSettingsBy('profile-by', n || changes.firstEntry,
    changes.firstEntry ? 'Not in 2K yet' : n ? `${n} change${n === 1 ? '' : 's'} not in 2K yet` : 'In 2K',
    record.entered_at ? `Last entered ${coachingWhen(record.entered_at)} by ${record.entered_by || 'unknown'}` : '');
}

function setCoachingHistory(events) {
  coachingTab.history = events;
  Object.values(coachingTab.redraw).forEach(fn => fn());
}

const COACHING_HISTORY_PAGE = 15;
const COACHING_HISTORY_CHANGES = 4;   // listed per version before "+N more"

function setupCoachingHistory(biosData) {
  const wrapEl = document.getElementById('coaching-history-wrap');
  const CS = window.CoachingSettings;
  if (!wrapEl) return;
  const resolveName = slug => displayNameFromBio((biosData[slug] || {}).name || '') || slug;
  const dateOf = iso => new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
  const timeOf = iso => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const gameDay = d => new Date(`${d}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric' });
  let data = null;
  let shown = COACHING_HISTORY_PAGE;
  const open = new Set();   // `at|kind` of versions left open across a refresh

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const badge = (text, variant) => el('span', `ui-badge${variant ? ` ui-badge--${variant}` : ''}`, text);

  async function load() {
    const token = getToken();
    try {
      const r = await fetch(`/api/coaching-history/${abbr}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!r.ok) throw new Error(String(r.status));
      data = await r.json();
    } catch {
      wrapEl.innerHTML = '<div class="status">Couldn’t load the history.</div>';
      setCoachingHistory(null);
      return;
    }
    setCoachingHistory(data.events || []);
    render();
  }
  refreshCoachingHistory = load;

  function changesList(prev, ev) {
    if (!prev) return el('div', 'chist-quiet', 'First version on record.');
    // Rotation moves first: they are what a team changes most, and what a
    // reader of the summary line is most often looking for.
    const all = CS ? CS.diffVersions(prev, ev, { resolveName }) : [];
    const diff = all.filter(d => d.player).concat(all.filter(d => !d.player));
    if (!diff.length) return el('div', 'chist-quiet', prev.kind !== ev.kind ? 'Exactly as saved.'
      : ev.kind === 'entered' ? 'Same as the last version entered.' : 'Saved again with no changes.');
    const ul = el('ul', 'chist-changes');
    diff.slice(0, COACHING_HISTORY_CHANGES).forEach(d => {
      const li = el('li');
      li.append(el('span', 'lbl', `${d.label} `), el('s', '', d.was), ' → ', el('span', 'now', d.now));
      ul.appendChild(li);
    });
    if (diff.length > COACHING_HISTORY_CHANGES) {
      ul.appendChild(el('li', 'more', `+${diff.length - COACHING_HISTORY_CHANGES} more — open the version to see all`));
    }
    return ul;
  }

  function gamesLine(ev, current) {
    const games = (data.games || []).filter(g => g.source === 'entered' && g.entered_at === ev.at)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (!games.length) return current ? el('div', 'chist-games', 'No games played on it yet.') : null;
    const line = el('div', 'chist-games');
    line.appendChild(el('b', '', `${games.length} game${games.length === 1 ? '' : 's'} played on it`));
    line.append(' · ' + games.map(g => `${gameDay(g.date)} ${g.home ? 'vs' : '@'} ${g.opp}`).join(' · '));
    return line;
  }

  function render() {
    const events = (data && data.events) || [];   // newest first
    wrapEl.innerHTML = '';
    if (!events.length) {
      wrapEl.appendChild(el('div', 'chist-quiet', 'Nothing yet. Every save, every entry into 2K and every note will show up here.'));
      return;
    }

    // Each version is compared with the one before it of the same kind (a
    // save with the last save, an entry with the last entry), or, for the
    // first of its kind, with whatever version came before it.
    const prevOf = new Map();
    const lastOfKind = {};
    let lastAny = null;
    events.slice().reverse().forEach(e => {
      if (e.kind !== 'saved' && e.kind !== 'entered') return;
      prevOf.set(e, lastOfKind[e.kind] || lastAny);
      lastOfKind[e.kind] = lastAny = e;
    });
    const entered = new Set(events.filter(e => e.kind === 'entered').map(e => e.version).filter(Boolean));
    const current = events.find(e => e.kind === 'entered');
    const record = coachingTab.record;

    const list = el('div', 'chist-list');
    events.slice(0, shown).forEach(ev => {
      const row = el('div', 'chist-row');
      row.dataset.kind = ev.kind;
      const when = el('div', 'chist-when', dateOf(ev.at));
      when.appendChild(el('span', '', timeOf(ev.at)));
      const body = el('div', 'chist-body');
      const head = el('div', 'chist-head');
      body.appendChild(head);
      const isVersion = ev.kind === 'saved' || ev.kind === 'entered';
      const label = { saved: 'Saved', entered: 'Entered into 2K', note: ev.text ? 'Note to the streamer' : 'Note deleted',
        note_cleared: 'Note marked handled' }[ev.kind] || ev.kind;
      head.appendChild(el('span', 'chist-kind', label));
      head.appendChild(el('span', 'chist-by', `by ${ev.by || 'unknown'}`));

      if (ev.kind === 'entered' && ev === current) head.appendChild(badge('In 2K now', 'success'));
      if (ev.kind === 'saved') {
        if (record && record.pending && record.updated_at === ev.at) head.appendChild(badge('Waiting for the streamer', 'warning'));
        else if (entered.has(ev.at)) head.appendChild(badge('Entered'));
        else if (!ev.seeded) head.appendChild(badge('Replaced before it was entered'));
      }

      if (isVersion) {
        body.appendChild(changesList(prevOf.get(ev), ev));
        if (ev.kind === 'entered') {
          const g = gamesLine(ev, ev === current);
          if (g) body.appendChild(g);
        }
        if (CS) {
          const key = `${ev.at}|${ev.kind}`;
          const toggle = el('button', 'ui-btn ui-btn--sm ui-btn--ghost chist-toggle', 'View');
          toggle.type = 'button';
          const detail = el('div', 'chist-detail');
          detail.hidden = true;
          const show = on => {
            detail.hidden = !on;
            toggle.textContent = on ? 'Hide' : 'View';
            toggle.setAttribute('aria-expanded', String(on));
            if (on && !detail.childElementCount) {
              const prev = prevOf.get(ev);
              CS.renderReadOnly(detail, { values: ev.values || {}, minutes: ev.minutes || {} },
                { resolveName, hideStatus: true, base: prev ? { values: prev.values, minutes: prev.minutes } : undefined });
            }
            (on ? open.add(key) : open.delete(key));
          };
          toggle.addEventListener('click', () => show(detail.hidden));
          head.appendChild(toggle);
          body.appendChild(detail);
          if (open.has(key)) show(true);
        }
      } else if (ev.text) {
        body.appendChild(el('div', 'chist-note', ev.text));
      }
      row.append(when, body);
      list.appendChild(row);
    });
    wrapEl.appendChild(list);

    if (events.length > shown) {
      const more = el('button', 'ui-btn ui-btn--sm chist-more', `Show ${Math.min(COACHING_HISTORY_PAGE, events.length - shown)} more`);
      more.type = 'button';
      more.addEventListener('click', () => { shown += COACHING_HISTORY_PAGE; render(); });
      wrapEl.appendChild(more);
    }
  }

  load();
}

// Coaching Settings tab — a team's 2K coach profile (schema in
// /coaching-config.js), entered into the game by a streamer from
// /committees/stream. Structurally mirrors setupTeamSettingsTab just
// above (read/edit toggle, withToken-gated Edit button, same 403 handling),
// but every field renders off window.CoachingSettings' config rather than
// being hand-written, since that vocabulary is expected to change yearly.
function setupCoachingSettingsTab(wrapId, biosData) {
  const wrapEl = document.getElementById(wrapId);
  const CS = window.CoachingSettings;
  if (!CS) {
    wrapEl.innerHTML = '<div class="status">Coaching settings unavailable — /coaching-config.js failed to load.</div>';
    return;
  }
  const canEdit = canEditCoachingSettings(abbr);
  const actionsEl = document.getElementById('coaching-settings-actions');
  const resolveName = slug => displayNameFromBio((biosData[slug] || {}).name || '') || slug;

  function renderReadView() {
    coachingTab.editing.profile = false;
    const record = coachingTab.record;
    // Minutes render merged into the roster table in the Roster Settings
    // section above (setupTeamSettingsTab) — skip the standalone card here
    // so a player's minutes aren't shown twice on the same team page.
    const changes = coachingChanges();
    renderProfileStatus(changes);
    CS.renderReadOnly(wrapEl, record, { resolveName, skipMinutesCard: true, hideStatus: true,
      detail: key => settingChangeLine(changes, key) });
    if (actionsEl) actionsEl.innerHTML = '';
    if (canEdit && actionsEl) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ui-btn ui-btn--sm';
      btn.textContent = record ? 'Edit' : 'Enter settings';
      btn.addEventListener('click', () => withToken(() => { actionsEl.innerHTML = ''; renderEditView(); }));
      actionsEl.appendChild(btn);
    }
  }

  // `allowBlank`: the field may be left empty (an optional group's "keep the
  // playbook default"). Blank shows as an empty box reading "Default" with a
  // dimmed slider; moving the slider or typing a number sets a value, and the
  // ↺ button clears it again.
  function makeRangeNumberPair(min, max, step, initial, onChange, allowBlank) {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;align-items:center;gap:0.5rem;flex:1';
    const blank = allowBlank && (initial === '' || initial == null);
    const range = document.createElement('input');
    range.type = 'range'; range.min = String(min); range.max = String(max); range.step = String(step);
    range.value = String(blank ? Math.round((min + max) / 2) : initial);
    range.style.cssText = 'flex:1';
    const num = document.createElement('input');
    num.type = 'number'; num.min = String(min); num.max = String(max); num.step = String(step);
    num.value = blank ? '' : String(initial);
    if (allowBlank) num.placeholder = 'Default';
    num.style.cssText = 'width:4.5rem;background:var(--bg-page);border:1px solid var(--border);border-radius:var(--radius-sm);color:var(--text-secondary);font-size:var(--text-xs);padding:0.15rem 0.3rem;font-family:inherit;text-align:right;outline:none';
    const setDim = dim => { range.style.opacity = dim ? '0.35' : ''; };
    setDim(blank);
    range.addEventListener('input', () => { num.value = range.value; setDim(false); onChange(+range.value); });
    num.addEventListener('input', () => {
      if (allowBlank && num.value === '') { setDim(true); onChange(''); return; }
      const v = Math.max(min, Math.min(max, +num.value || 0));
      range.value = String(v);
      setDim(false);
      onChange(v);
    });
    wrap.appendChild(range);
    wrap.appendChild(num);
    if (allowBlank) {
      const reset = document.createElement('button');
      reset.type = 'button';
      reset.className = 'ui-btn ui-btn--sm ui-btn--ghost';
      reset.textContent = '↺';
      reset.title = 'Use the playbook default';
      reset.setAttribute('aria-label', 'Use the playbook default');
      reset.addEventListener('click', () => { num.value = ''; setDim(true); onChange(''); });
      wrap.appendChild(reset);
    }
    // A pool with oneFieldMax moves a field's ceiling as the others change.
    wrap.setMax = newMax => {
      max = newMax;
      range.max = num.max = String(newMax);
    };
    return wrap;
  }

  function renderEditView() {
    coachingTab.editing.profile = true;
    const record = coachingTab.record;
    const values = record && record.values ? JSON.parse(JSON.stringify(record.values)) : CS.emptyValues();
    const minutes = record && record.minutes ? JSON.parse(JSON.stringify(record.minutes)) : CS.emptyMinutes();
    // A field added to the schema after this record was saved starts empty.
    CS.FIELD_GROUPS.forEach(g => g.fields.forEach(f => { if (!(f.key in values)) values[f.key] = CS.emptyFieldValue(g, f); }));

    const toolbar = document.createElement('div');
    toolbar.style.cssText = 'display:flex;gap:0.4rem;align-items:center;justify-content:flex-end;margin-bottom:0.75rem;position:sticky;top:0;background:var(--bg-card);padding:0.5rem 0;z-index:1';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'ui-btn ui-btn--sm ui-btn--primary';
    saveBtn.textContent = 'Save';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'ui-btn ui-btn--sm ui-btn--ghost';
    cancelBtn.textContent = 'Cancel';

    const statusEl = document.createElement('span');
    statusEl.style.cssText = 'font-size:var(--text-xs);color:var(--text-muted);margin-right:auto';

    toolbar.appendChild(statusEl);
    toolbar.appendChild(cancelBtn);
    toolbar.appendChild(saveBtn);

    const body = document.createElement('div');
    body.className = 'cs-cards-grid';

    // Save is never blocked on an unbalanced pool — a team should never lose
    // partial work because one slider is off. It's flagged instead, here and
    // (via CS.validityIssues on the saved record) in the read view and the
    // streamer dashboard, so an unbalanced save is obvious to both the person
    // who entered it and whoever enters it into the game. Minutes aren't
    // edited in this form any more (see Roster Settings above), so this uses
    // CS.valuesIssues — everything but minutes — rather than the full
    // CS.validityIssues, which would also flag an unrelated minutes imbalance.
    function refreshSaveState() {
      const issues = CS.valuesIssues(values);
      if (issues.length) {
        statusEl.style.color = 'var(--gold)';
        statusEl.dataset.icon = 'warning';
        statusEl.textContent = 'Not balanced — ' + issues.join(' · ');
      } else {
        statusEl.style.color = 'var(--text-muted)';
        delete statusEl.dataset.icon;
        statusEl.textContent = '';
      }
    }

    function groupCard(title, note) {
      const card = document.createElement('div');
      card.style.cssText = 'background:var(--bg-card);border:1px solid var(--border);border-radius:var(--radius);padding:0.9rem 1rem;margin-bottom:0.9rem';
      const h = CS.labelWithNote(title, note, 'display:block;font-weight:700;font-size:var(--text-base);margin-bottom:0.6rem');
      card.appendChild(h);
      return card;
    }

    function fieldRow(labelText, control, note) {
      const r = document.createElement('div');
      r.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:1rem;padding:0.3rem 0';
      const l = CS.labelWithNote(labelText, note, 'font-size:var(--text-sm);color:var(--text-muted)');
      r.appendChild(l);
      r.appendChild(control);
      return r;
    }

    // Plain select/slider field groups
    CS.FIELD_GROUPS.forEach(group => {
      const card = groupCard(group.label, group.note);
      group.fields.forEach(f => {
        let control;
        if (f.type === 'select') {
          const sel = makeSelect([{ value: '', label: '—' }, ...f.options.map(o => ({ value: o, label: o }))], values[f.key] || '');
          sel.addEventListener('change', () => { values[f.key] = sel.value; });
          control = sel;
        } else {
          const initial = group.optional ? values[f.key] : (values[f.key] || f.min);
          control = makeRangeNumberPair(f.min, f.max, 1, initial, v => { values[f.key] = v; refreshSaveState(); }, group.optional);
        }
        card.appendChild(fieldRow(f.label, control, f.note));
      });
      body.appendChild(card);
    });

    // Point-buy pools — running total + Save gating, per pool. A record saved
    // before a pool (or one field within it) existed in the schema is missing
    // the key outright, not just holding a stale value — backfill it into
    // `values` itself (not just the widget's initial display) so the total
    // this pool starts at actually matches what's shown, rather than counting
    // an untouched field as 0 while its slider visibly reads f.min.
    CS.POINT_BUY_POOLS.forEach(pool => {
      const card = groupCard(pool.label, pool.note);
      const poolValues = values[pool.key] || (values[pool.key] = {});
      pool.fields.forEach(f => { if (!(f.key in poolValues)) poolValues[f.key] = f.min || 0; });
      const totalLine = document.createElement('div');
      totalLine.style.cssText = 'font-size:var(--text-xs);font-weight:700;margin-top:0.5rem';
      function syncTotal() {
        const total = CS.poolTotal(pool, poolValues);
        const ok = total === pool.budget;
        totalLine.style.color = ok ? 'var(--success-light)' : 'var(--gold)';
        totalLine.textContent = ok
          ? `${total} of ${pool.budget} allocated`
          : `${total} of ${pool.budget} allocated · ${pool.budget - total > 0 ? (pool.budget - total) + ' left to place' : (total - pool.budget) + ' over'}`;
        controls.forEach((control, i) => control.setMax(CS.fieldMax(pool, pool.fields[i], poolValues)));
        refreshSaveState();
      }
      const controls = pool.fields.map(f => {
        const control = makeRangeNumberPair(f.min, pool.oneFieldMax || f.max, 1, poolValues[f.key] || f.min, v => { poolValues[f.key] = v; syncTotal(); });
        card.appendChild(fieldRow(f.label, control, f.note));
        return control;
      });
      card.appendChild(totalLine);
      syncTotal();
      body.appendChild(card);
    });

    // Player minutes are edited in the Roster Settings section above
    // (setupTeamSettingsTab) now, merged into its per-player table — not
    // here. `minutes` itself is still carried through this form's Save
    // payload untouched, since PUT /api/coaching-settings/{team} replaces
    // both fields together and this form must not clobber it.

    wrapEl.innerHTML = '';
    wrapEl.appendChild(toolbar);
    wrapEl.appendChild(body);
    refreshSaveState();

    cancelBtn.addEventListener('click', () => renderReadView());

    saveBtn.addEventListener('click', async () => {
      saveBtn.disabled = true;
      cancelBtn.disabled = true;
      statusEl.textContent = 'Saving…';
      try {
        const token = getToken();
        const resp = await fetch(`/api/coaching-settings/${abbr}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          // Minutes are edited in Roster Settings, which may have saved
          // since this form opened, so send the record's current ones.
          body: JSON.stringify({ values, minutes: (coachingTab.record && coachingTab.record.minutes) || minutes }),
        });
        if (!resp.ok) {
          if (resp.status === 401) {
            localStorage.removeItem(TOKEN_KEY);
            statusEl.textContent = 'Invalid token — cleared. Try again.';
          } else {
            const err = await resp.json().catch(() => ({}));
            statusEl.textContent = `Error: ${err.detail || resp.status}`;
          }
          saveBtn.disabled = false;
          cancelBtn.disabled = false;
          return;
        }
        // A reload would drop Roster Settings' unsaved lineup, so while it
        // is open, keep the saved record and redraw this section only.
        if (coachingTab.editing.roster) {
          coachingTab.record = await resp.json();
          renderReadView();
          refreshCoachingHistory();
          return;
        }
        statusEl.textContent = 'Saved!';
        setTimeout(() => location.reload(), 700);
      } catch {
        statusEl.textContent = 'Network error';
        saveBtn.disabled = false;
        cancelBtn.disabled = false;
      }
    });
  }

  coachingTab.redraw.profile = () => { if (!coachingTab.editing.profile) renderReadView(); };
  renderReadView();
}

function setupDeadCapEditable(wrapEl, deadCapRows, biosData, curYr, onSave) {
  if (!canEditRosters()) return;

  // Seasons to show: curYr + next 2, plus any already in data
  const seasons = new Set([curYr, nextSalaryYear(curYr), nextSalaryYear(nextSalaryYear(curYr))]);
  deadCapRows.forEach(r => Object.keys(r).forEach(k => { if (/^\d{2}-\d{2}$/.test(k)) seasons.add(k); }));
  const seasonList = [...seasons].sort();

  const editBtn = document.createElement('button');
  editBtn.className = 'edit-toggle-btn';
  editBtn.style.cssText = 'margin-top:0.5rem;font-size:var(--text-xs);padding:0.15rem 0.45rem';
  editBtn.textContent = 'Edit Dead Cap';
  wrapEl.appendChild(editBtn);

  let formEl = null;
  let formDl = null;

  editBtn.addEventListener('click', () => {
    if (formEl) { formEl.remove(); formEl = null; formDl?.remove(); formDl = null; editBtn.textContent = 'Edit Dead Cap'; return; }
    editBtn.textContent = 'Close';

    let rows = deadCapRows.map(r => ({ ...r }));

    const nameToSlug = new Map();
    const slugToDisplay = new Map();
    const dlId = `dc-pdl-${Date.now()}`;
    const dl = document.createElement('datalist');
    dl.id = dlId;
    Object.entries(biosData).sort(([, a], [, b]) =>
      displayNameFromBio(a.name || '').localeCompare(displayNameFromBio(b.name || ''))
    ).forEach(([slug, bio]) => {
      const dn = displayNameFromBio(bio.name || '');
      if (!dn) return;
      nameToSlug.set(dn.toLowerCase(), slug);
      slugToDisplay.set(slug, dn);
      const opt = document.createElement('option');
      opt.value = dn;
      dl.appendChild(opt);
    });
    document.body.appendChild(dl);
    formDl = dl;

    formEl = document.createElement('div');
    formEl.style.cssText = 'margin-top:0.75rem;background:var(--bg-card);border:1px solid var(--border);border-radius:var(--radius-sm);padding:0.75rem;overflow-x:auto';

    function render() {
      formEl.innerHTML = '';

      const tbl = document.createElement('table');
      tbl.style.cssText = 'width:100%;border-collapse:collapse;font-size:var(--text-sm)';
      const thead = tbl.createTHead();
      const hr = thead.insertRow();
      ['Player', ...seasonList, ''].forEach((lbl, i) => {
        const th = document.createElement('th');
        th.textContent = lbl;
        th.style.cssText = `padding:3px 8px;color:var(--text-muted);text-align:${i === 0 ? 'left' : 'right'}`;
        hr.appendChild(th);
      });

      const tbody = tbl.createTBody();

      rows.forEach((row, ri) => {
        const tr = tbody.insertRow();
        // Player name
        const nameTd = tr.insertCell();
        const bio = biosData[row.SLUG] || {};
        nameTd.textContent = displayNameFromBio(bio.name || '') || row.SLUG;
        nameTd.style.cssText = 'padding:3px 8px';

        // Season amounts
        seasonList.forEach(s => {
          const td = tr.insertCell();
          td.style.cssText = 'padding:3px 6px;text-align:right';
          const inp = document.createElement('input');
          inp.type = 'text';
          inp.value = row[s] || '';
          inp.placeholder = '—';
          inp.style.cssText = 'width:90px;text-align:right;background:var(--bg-page);color:var(--text-secondary);border:1px solid var(--border);border-radius:var(--radius-sm);padding:2px 4px;font-size:var(--text-xs)';
          inp.addEventListener('input', () => { row[s] = inp.value.trim(); });
          td.appendChild(inp);
        });

        // Delete
        const delTd = tr.insertCell();
        delTd.style.cssText = 'padding:3px 6px;text-align:right';
        const delBtn = document.createElement('button');
        delBtn.innerHTML = '<i class="ui-icon ui-icon--x" aria-hidden="true"></i>';
        delBtn.setAttribute('aria-label', 'Remove row');
        delBtn.style.cssText = 'background:none;border:none;color:var(--danger);cursor:pointer;padding:0 4px';
        delBtn.addEventListener('click', () => { rows.splice(ri, 1); render(); });
        delTd.appendChild(delBtn);
      });

      // Add-entry row
      const addTr = tbody.insertRow();
      addTr.style.borderTop = '1px solid var(--border)';
      const addTd = addTr.insertCell();
      addTd.colSpan = seasonList.length + 2;
      addTd.style.cssText = 'padding:6px 8px';

      const nameInp = document.createElement('input');
      nameInp.type = 'text'; nameInp.placeholder = 'Player name';
      nameInp.setAttribute('list', dlId);
      nameInp.style.cssText = 'background:var(--bg-page);color:var(--text-secondary);border:1px solid var(--border);border-radius:var(--radius-sm);padding:2px 6px;font-size:var(--text-xs);width:160px;margin-right:6px';

      const seasonInp = document.createElement('input');
      seasonInp.type = 'text'; seasonInp.placeholder = currentSeasonYr();
      seasonInp.style.cssText = 'background:var(--bg-page);color:var(--text-secondary);border:1px solid var(--border);border-radius:var(--radius-sm);padding:2px 6px;font-size:var(--text-xs);width:70px;margin-right:6px';

      const amtInp = document.createElement('input');
      amtInp.type = 'text'; amtInp.placeholder = '$X,XXX,XXX';
      amtInp.style.cssText = 'background:var(--bg-page);color:var(--text-secondary);border:1px solid var(--border);border-radius:var(--radius-sm);padding:2px 6px;font-size:var(--text-xs);width:110px;margin-right:6px';

      const addBtn = document.createElement('button');
      addBtn.textContent = '+ Add';
      addBtn.style.cssText = 'background:var(--accent-dark);color:var(--text-on-accent);border:none;border-radius:var(--radius-sm);padding:2px 8px;font-size:var(--text-xs);cursor:pointer';
      addBtn.addEventListener('click', () => {
        const typed = nameInp.value.trim();
        const slug = nameToSlug.get(typed.toLowerCase()) || '';
        const season = seasonInp.value.trim();
        const amt = amtInp.value.trim();
        if (!slug || !season || !amt) return;
        const existing = rows.find(r => r.SLUG === slug);
        if (existing) {
          existing[season] = amt;
        } else {
          rows.push({ SLUG: slug, [season]: amt });
          if (!seasons.has(season)) { seasons.add(season); seasonList.length = 0; [...seasons].sort().forEach(s => seasonList.push(s)); }
        }
        nameInp.value = ''; seasonInp.value = ''; amtInp.value = '';
        render();
      });

      addTd.append(nameInp, seasonInp, amtInp, addBtn);
      formEl.appendChild(tbl);

      // Save / Cancel
      const btns = document.createElement('div');
      btns.style.cssText = 'margin-top:0.5rem;display:flex;gap:0.5rem';

      const saveBtn = document.createElement('button');
      saveBtn.textContent = 'Save';
      saveBtn.style.cssText = 'background:var(--accent-dark);color:var(--text-on-accent);border:none;border-radius:var(--radius-sm);padding:4px 12px;cursor:pointer;font-size:var(--text-xs)';
      saveBtn.addEventListener('click', () => {
        withToken(token => {
          const payload = rows
            .filter(r => r.SLUG && Object.keys(r).some(k => /^\d{2}-\d{2}$/.test(k) && r[k]))
            .map(r => {
              const out = { SLUG: r.SLUG };
              Object.keys(r).forEach(k => { if (/^\d{2}-\d{2}$/.test(k) && r[k]) out[k] = r[k]; });
              return out;
            });
          fetch(`/api/deadcap/${abbr}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify(payload),
          })
          .then(r => { if (!r.ok) throw r; return r.json(); })
          .then(() => {
            formEl.remove(); formEl = null; formDl?.remove(); formDl = null;
            editBtn.textContent = 'Edit Dead Cap';
            onSave(payload);
          })
          .catch(r => {
            if (r.status === 401) localStorage.removeItem('nbn_token');
            saveBtn.textContent = 'Error — retry';
            setTimeout(() => { saveBtn.textContent = 'Save'; }, 2000);
          });
        });
      });

      const cancelBtn = document.createElement('button');
      cancelBtn.textContent = 'Cancel';
      cancelBtn.style.cssText = 'background:var(--border);color:var(--text-secondary);border:none;border-radius:var(--radius-sm);padding:4px 12px;cursor:pointer;font-size:var(--text-xs)';
      cancelBtn.addEventListener('click', () => { formEl.remove(); formEl = null; formDl?.remove(); formDl = null; editBtn.textContent = 'Edit Dead Cap'; });

      btns.append(saveBtn, cancelBtn);
      formEl.appendChild(btns);
    }

    render();
    wrapEl.appendChild(formEl);
  });
}

// ─── What If Mode ────────────────────────────────────────────────────────────
// A client-side-only sandbox: clones the real roster into local state, lets
// the user add/remove players (any player in the league — one-sided, the
// source team is never touched) and decline options / renounce holds, then
// recomputes the same cap figures the real page shows via the exact same
// pure functions (buildRosterTable, computeCapSummary, renderHardCapBanner,
// renderExceptionsSection). Nothing here ever calls the API; exiting just
// discards the local state, so the real roster/cap sections are untouched.

// Dead-cap obligation on a hypothetical release (rulebook § 5.1-5.2), broken
// out per season. Walks every salary-bearing season from `season` onward and
// applies the guarantee rule for that year's cap-hold type: TEAM_OPT/UFA/RFA
// years owe nothing (they're not real salary), PLAYER_OPT years owe the
// guaranteed amount (or full salary if no partial guarantee is set — a
// player option fully guarantees once the team can no longer decline it),
// NON_GTD years owe only what's vested as of today (a step schedule, or a
// single guarantee-date cutoff), and a plain guaranteed year owes the
// guaranteed amount or full salary. Shared by simulateRelease (method 1: pay
// the original schedule) and simulateStretch (method 2: spread the same
// total over a longer one) — one obligation calculation, two payout shapes.
function releaseObligationByYear(row, season, today = new Date()) {
  const owed = {};
  Object.keys(row._salaries || {}).filter(y => y >= season).forEach(y => {
    const capType = (row._cap_holds || {})[y];
    const salary = parseSalaryNum(row._salaries[y]);
    if (!salary) return;
    if (capType === 'TEAM_OPT' || capType === 'UFA' || capType === 'RFA') return;
    if (capType === 'PLAYER_OPT') {
      const gtd = (row._guaranteed || {})[y];
      owed[y] = (gtd != null && gtd !== '') ? parseSalaryNum(gtd) : salary;
      return;
    }
    if (capType === 'NON_GTD') {
      const sched = (row._guarantee_schedule || {})[y];
      if (sched && sched.length) {
        const amt = sched.filter(s => !s.date || new Date(s.date) <= today)
                          .reduce((sum, s) => sum + parseSalaryNum(s.amount), 0);
        if (amt) owed[y] = amt;
        return;
      }
      const gtdDate = (row._guarantee_dates || {})[y];
      const gtdAmt  = (row._guaranteed || {})[y];
      if (gtdDate && today < new Date(gtdDate + 'T00:00:00')) {
        const amt = parseSalaryNum(gtdAmt);
        if (amt) owed[y] = amt;
        return;
      }
      owed[y] = salary;
      return;
    }
    const gtdAmt = (row._guaranteed || {})[y];
    owed[y] = (gtdAmt != null && gtdAmt !== '') ? parseSalaryNum(gtdAmt) : salary;
  });
  return owed;
}

function simulateRelease(row, season, today = new Date()) {
  return Object.values(releaseObligationByYear(row, season, today)).reduce((a, b) => a + b, 0);
}

// Stretch provision (rulebook § 5.1, method 2): double the number of
// remaining obligated years, add one, and spread the same total obligation
// evenly across that many seasons starting now. Example from the rulebook:
// 3 years remaining → 7-year stretch. Any rounding remainder from the
// even split is absorbed into the final season so the schedule still sums
// to exactly the original total.
function simulateStretch(row, season, today = new Date()) {
  const owed = releaseObligationByYear(row, season, today);
  const years = Object.keys(owed).length;
  const total = Object.values(owed).reduce((a, b) => a + b, 0);
  if (!years || !total) return { schedule: {}, total: 0 };
  const stretchYears = years * 2 + 1;
  const perYear = Math.floor(total / stretchYears);
  const schedule = {};
  let yr = season;
  for (let i = 0; i < stretchYears; i++) {
    schedule[yr] = perYear;
    yr = nextSalaryYear(yr);
  }
  schedule[Object.keys(schedule).pop()] += total - perYear * stretchYears; // rounding remainder → last year
  return { schedule, total };
}

// Slug prefix for fictional (not-a-real-player) What-If additions — lets the
// roster table skip the /players/ link and OVR popup for a slug that will
// never resolve to anything (see buildRosterTable's '_name'/OVR cells).
const WHATIF_CUSTOM_PREFIX = '__whatif-custom-';

// Minimum Salary Scale tiers (§ 3.12), keyed the same way as
// capLevels[season].min_salary_scale (see cap-settings/index.html's
// MIN_SCALE_FIELDS) — used to offer "1-yr vet min" presets in the custom
// player form.
const MIN_SALARY_EXP_TIERS = [
  { key: '0',   label: '0 yrs (rookie)' },
  { key: '1',   label: '1 yr' },
  { key: '2',   label: '2 yrs' },
  { key: '3',   label: '3 yrs' },
  { key: '4',   label: '4 yrs' },
  { key: '5',   label: '5 yrs' },
  { key: '6',   label: '6 yrs' },
  { key: '7',   label: '7 yrs' },
  { key: '8',   label: '8 yrs' },
  { key: '9',   label: '9 yrs' },
  { key: '10+', label: '10+ yrs' },
];

// Layers What-If overrides on top of the real biosData without mutating it —
// every existing pure function keeps working unmodified against this merged
// object, so there's still only one client-side cap-math mirror, not a
// second one built just for the sandbox.
function buildWhatifBiosData(realBiosData, bioOverrides) {
  const merged = { ...realBiosData };
  Object.entries(bioOverrides).forEach(([slug, patch]) => {
    const base = merged[slug] || {};
    merged[slug] = {
      ...base, ...patch,
      salaries:        { ...(base.salaries || {}),        ...(patch.salaries || {}) },
      cap_holds:       { ...(base.cap_holds || {}),       ...(patch.cap_holds || {}) },
      guaranteed:      { ...(base.guaranteed || {}),      ...(patch.guaranteed || {}) },
      guarantee_dates: { ...(base.guarantee_dates || {}), ...(patch.guarantee_dates || {}) },
    };
  });
  return merged;
}

// Shared "Years" stepper + per-season salary/cap-type row builder used by
// both What-If contract forms: signing an existing player to a fresh deal,
// and adding a wholly fictional custom player.
function buildContractYearsController(startSeason) {
  const yearsLbl = document.createElement('label');
  yearsLbl.textContent = 'Years';
  const yearsInp = document.createElement('input');
  yearsInp.type = 'number'; yearsInp.min = '1'; yearsInp.max = '5'; yearsInp.value = '1';
  yearsLbl.appendChild(yearsInp);

  const yearRowsWrap = document.createElement('div');
  yearRowsWrap.style.cssText = 'display:flex;gap:0.5rem;flex-wrap:wrap;width:100%';

  function render() {
    const prevValues = {};
    yearRowsWrap.querySelectorAll('.whatif-year-salary').forEach(inp => { prevValues[inp.dataset.year] = inp.value; });
    yearRowsWrap.innerHTML = '';
    const n = Math.max(1, Math.min(5, parseInt(yearsInp.value, 10) || 1));
    let yr = startSeason;
    for (let i = 0; i < n; i++) {
      const yBox = document.createElement('div');
      yBox.className = 'whatif-contract-year';
      const yLbl = document.createElement('span');
      yLbl.textContent = yr;
      yLbl.style.cssText = 'font-size:var(--text-xs);color:var(--text-muted);font-weight:700';
      const salInp = document.createElement('input');
      salInp.type = 'text'; salInp.placeholder = '$X,XXX,XXX'; salInp.dataset.year = yr;
      salInp.className = 'whatif-year-salary';
      salInp.value = prevValues[yr] || '';
      const typeSel = makeSelect(CAP_OPTIONS, '');
      typeSel.className = 'whatif-year-captype';
      typeSel.dataset.year = yr;
      yBox.append(yLbl, salInp, typeSel);
      yearRowsWrap.appendChild(yBox);
      yr = nextSalaryYear(yr);
    }
  }
  yearsInp.addEventListener('input', render);
  render();

  function getValues() {
    const salaries = {}, cap_holds = {};
    yearRowsWrap.querySelectorAll('.whatif-year-salary').forEach(inp => {
      const n = parseSalaryNum(inp.value);
      if (n > 0) salaries[inp.dataset.year] = n;
    });
    yearRowsWrap.querySelectorAll('.whatif-year-captype').forEach(sel => {
      if (sel.value) cap_holds[sel.dataset.year] = sel.value;
    });
    return { salaries, cap_holds };
  }

  // Vet-min presets: collapse to a single year and drop the amount straight
  // into that year's salary box.
  function setSingleYearSalary(amount) {
    yearsInp.value = '1';
    render();
    const inp = yearRowsWrap.querySelector('.whatif-year-salary');
    if (inp) inp.value = fmtDollars(amount);
  }

  return { yearsLbl, yearRowsWrap, getValues, setSingleYearSalary };
}

// Builds the "1-yr Vet Min" preset button row (§ 3.12) shared by both
// What-If contract forms. A 1-year minimum deal's cap hit never exceeds the
// 2-year veteran minimum, regardless of the player's actual experience tier
// — the league reimburses the difference — so tiers at 2+ years all collapse
// to the 2-yr scale amount here; only the 0/1-yr tiers (already at or below
// that number) keep their own scale value. In-season, the current season's
// figures are prorated to the days left (§ 3.12). Returns null if no scale is
// configured for `startSeason`.
function buildMinSalaryPresetRow(capLevels, startSeason, yc) {
  const scale = (capLevels?.[startSeason] || {}).min_salary_scale || {};
  const twoYrAmt = parseSalaryNum(scale['2']) || 0;
  const proration = startSeason === currentSeasonYr() ? minimumProrationToday() : null;
  const prorate = n => proration ? Math.round(n * proration.days / proration.of) : n;
  const presetTiers = MIN_SALARY_EXP_TIERS
    .map(t => {
      const full = parseSalaryNum(scale[t.key]);
      if (full <= 0) return null;
      const capped = (t.key === '0' || t.key === '1' || !twoYrAmt) ? full : Math.min(full, twoYrAmt);
      return { ...t, amt: prorate(capped), raw: prorate(full) };
    })
    .filter(Boolean);
  if (!presetTiers.length) return null;

  const presetWrap = document.createElement('div');
  presetWrap.style.cssText = 'display:flex;gap:0.3rem;flex-wrap:wrap;width:100%;align-items:center';
  const presetLbl = document.createElement('span');
  presetLbl.textContent = '1-yr Vet Min:';
  if (proration) presetLbl.title = `Prorated to ${proration.days} of ${proration.of} regular-season days left (§ 3.12).`;
  presetLbl.style.cssText = 'font-size:var(--text-xs);color:var(--text-muted);font-weight:700;text-transform:uppercase';
  presetWrap.appendChild(presetLbl);
  presetTiers.forEach(t => {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'whatif-row-action';
    btn.textContent = `${t.label} (${fmtDollars(t.amt)})`;
    if (t.amt < t.raw) {
      btn.title = '1-yr deal cap hit capped at the 2-year veteran minimum (§ 3.12) — the league reimburses the difference.';
    }
    btn.addEventListener('click', () => yc.setSingleYearSalary(t.amt));
    presetWrap.appendChild(btn);
  });
  return presetWrap;
}

function setupWhatIfMode(realRosterRows, biosData, capLevels, currentOvr, realDeadCapRows, seasonStates, attributesData, latestSeasonBySlug, teamState) {
  const enterBtn = document.getElementById('whatif-enter-btn');
  const panel = document.getElementById('whatif-panel');
  if (!enterBtn || !panel) return;

  // What-If Mode only understands the current SLUG-format roster CSV.
  const hasSlug = realRosterRows.length && 'SLUG' in realRosterRows[0];
  if (!hasSlug) { enterBtn.style.display = 'none'; return; }

  const exitBtn      = document.getElementById('whatif-exit-btn');
  const realRosterWrap = document.getElementById('roster-wrap');
  const addWrap      = document.getElementById('whatif-add-wrap');
  const contractSlot = document.getElementById('whatif-contract-form-slot');
  const gridWrap     = document.getElementById('whatif-roster-wrap');
  enableRangeSum(gridWrap); // same Sheets-style select-to-sum as the real roster table — delegated, so it survives every rerender
  const warningsEl   = document.getElementById('whatif-warnings');
  const hcBanner     = document.getElementById('whatif-hard-cap-banner');
  const excSection   = document.getElementById('whatif-exceptions-section');
  const excWrap      = document.getElementById('whatif-exceptions-wrap');
  const logEl        = document.getElementById('whatif-log');
  const attrImpactWrap = document.getElementById('whatif-attr-impact-wrap');
  const attrImpactEl  = document.getElementById('whatif-attr-impact');

  let state = null;
  let datalist = null; // { listId, dl, nameToSlug, slugToDisplay } — rebuilt every render so just-added players drop out of the search
  let realAttrTotals = null; // snapshot of the real roster's attribute totals, taken once on entry

  function freshState() {
    return {
      rows: realRosterRows.map(r => ({ SLUG: r.SLUG, TYPE: r.TYPE || '' })),
      deadCapRows: realDeadCapRows.map(r => ({ ...r })),
      bioOverrides: {},
      customCounter: 0, // bumped per custom-player add, to keep synthetic slugs unique within this session
      log: [], // { id, label, undo() } — each entry reverses just its own change, independent of the others
    };
  }

  // Every action pushes one of these; its `undo` closure captures whatever
  // pre-mutation state it needs to put back exactly what it changed, so any
  // entry can be reversed on its own regardless of what else happened after it.
  function logAction(label, undo) {
    state.log.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, label, undo });
  }

  function renderLog() {
    logEl.innerHTML = '';
    state.log.forEach(entry => {
      const row = document.createElement('div');
      row.className = 'whatif-log-entry';
      const lbl = document.createElement('span');
      lbl.textContent = entry.label;
      const xBtn = document.createElement('button');
      xBtn.type = 'button';
      xBtn.textContent = '×';
      xBtn.title = 'Undo this change';
      xBtn.addEventListener('click', () => {
        entry.undo();
        state.log = state.log.filter(e => e.id !== entry.id);
        rerender();
      });
      row.append(lbl, xBtn);
      logEl.appendChild(row);
    });
  }

  function openDeclineForm(row, season) {
    contractSlot.innerHTML = '';
    const form = document.createElement('div');
    form.className = 'whatif-contract-form';

    const label = document.createElement('span');
    label.textContent = `Decline ${row._name}'s ${season} option — becomes:`;
    label.style.cssText = 'font-size:var(--text-sm);color:var(--text-secondary);font-weight:600';
    form.appendChild(label);

    const holdSel = makeSelect([{ value: 'UFA', label: 'UFA' }, { value: 'RFA', label: 'RFA' }], 'UFA');
    form.appendChild(holdSel);

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button'; applyBtn.className = 'whatif-row-action';
    applyBtn.textContent = 'Apply';
    applyBtn.addEventListener('click', () => {
      // § 6.1 — declining sizes the resulting hold at the player's previous
      // season's actual salary, not the declined option's own amount.
      const prevYr = prevSalaryYear(season);
      const nominal = parseSalaryNum(row._salaries[prevYr]) || parseSalaryNum(row._salaries[season]);
      const prevOverride = state.bioOverrides[row.SLUG];
      const patch = prevOverride || {};
      state.bioOverrides[row.SLUG] = {
        ...patch,
        salaries:  { ...(patch.salaries || {}),  [season]: nominal },
        cap_holds: { ...(patch.cap_holds || {}), [season]: holdSel.value },
      };
      logAction(`Declined ${row._name}'s ${season} option (→ ${holdSel.value})`, () => {
        if (prevOverride) state.bioOverrides[row.SLUG] = prevOverride;
        else delete state.bioOverrides[row.SLUG];
      });
      contractSlot.innerHTML = '';
      rerender();
    });

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button'; cancelBtn.className = 'whatif-row-action';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => { contractSlot.innerHTML = ''; });

    form.append(applyBtn, cancelBtn);
    contractSlot.appendChild(form);
  }

  function openCustomContractForm(slug) {
    contractSlot.innerHTML = '';
    const bio = biosData[slug] || {};
    const startSeason = currentSeasonYr();

    const form = document.createElement('div');
    form.className = 'whatif-contract-form';

    const title = document.createElement('span');
    title.textContent = `${displayNameFromBio(bio.name || '') || slug} — new contract:`;
    title.style.cssText = 'font-size:var(--text-sm);color:var(--text-secondary);font-weight:600;width:100%';
    form.appendChild(title);

    const yc = buildContractYearsController(startSeason);
    form.append(yc.yearsLbl, yc.yearRowsWrap);

    const presetRow = buildMinSalaryPresetRow(capLevels, startSeason, yc);
    if (presetRow) form.appendChild(presetRow);

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button'; applyBtn.className = 'whatif-row-action';
    applyBtn.textContent = 'Add to roster';
    applyBtn.addEventListener('click', () => {
      const { salaries, cap_holds } = yc.getValues();
      if (!Object.keys(salaries).length) return;
      const prevOverride = state.bioOverrides[slug];
      state.bioOverrides[slug] = { ...(prevOverride || {}), salaries, cap_holds };
      state.rows.push({ SLUG: slug, TYPE: 'player' });
      logAction(`Signed ${displayNameFromBio(bio.name || '') || slug} to a new contract`, () => {
        state.rows = state.rows.filter(r => r.SLUG !== slug);
        if (prevOverride) state.bioOverrides[slug] = prevOverride;
        else delete state.bioOverrides[slug];
      });
      contractSlot.innerHTML = '';
      rerender();
    });

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button'; cancelBtn.className = 'whatif-row-action';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => { contractSlot.innerHTML = ''; });

    form.append(applyBtn, cancelBtn);
    contractSlot.appendChild(form);
  }

  function openNewCustomPlayerForm() {
    contractSlot.innerHTML = '';
    const startSeason = currentSeasonYr();

    const form = document.createElement('div');
    form.className = 'whatif-contract-form';

    const title = document.createElement('span');
    title.textContent = 'Add a custom player — not a real roster player, OVR/ratings won\'t apply:';
    title.style.cssText = 'font-size:var(--text-sm);color:var(--text-secondary);font-weight:600;width:100%';
    form.appendChild(title);

    const nameLbl = document.createElement('label');
    nameLbl.textContent = 'Name';
    const nameInp = document.createElement('input');
    nameInp.type = 'text'; nameInp.placeholder = 'Player name';
    nameInp.value = `Custom Player #${state.customCounter + 1}`;
    nameInp.addEventListener('focus', () => nameInp.select(), { once: true });
    nameLbl.appendChild(nameInp);
    form.appendChild(nameLbl);

    const yc = buildContractYearsController(startSeason);
    form.append(yc.yearsLbl, yc.yearRowsWrap);

    const presetRow = buildMinSalaryPresetRow(capLevels, startSeason, yc);
    if (presetRow) form.appendChild(presetRow);

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button'; applyBtn.className = 'whatif-row-action';
    applyBtn.textContent = 'Add to roster';
    applyBtn.addEventListener('click', () => {
      const name = nameInp.value.trim();
      if (!name) { nameInp.focus(); return; }
      const { salaries, cap_holds } = yc.getValues();
      if (!Object.keys(salaries).length) return;
      state.customCounter += 1;
      const slug = `${WHATIF_CUSTOM_PREFIX}${state.customCounter}`;
      state.bioOverrides[slug] = { name, pos: [], salaries, cap_holds };
      state.rows.push({ SLUG: slug, TYPE: 'player' });
      logAction(`Added custom player ${name}`, () => {
        state.rows = state.rows.filter(r => r.SLUG !== slug);
        delete state.bioOverrides[slug];
      });
      contractSlot.innerHTML = '';
      rerender();
    });

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button'; cancelBtn.className = 'whatif-row-action';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => { contractSlot.innerHTML = ''; });

    form.append(applyBtn, cancelBtn);
    contractSlot.appendChild(form);
  }

  function rowActions(row, td, capMap) {
    if (!row.SLUG || row._erc) return;
    const season = currentSeasonYr();

    if (row._type === 'dead') {
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button'; clearBtn.className = 'whatif-row-action danger';
      clearBtn.textContent = 'Clear';
      clearBtn.title = 'Remove this dead-cap line from the hypothetical roster';
      clearBtn.addEventListener('click', () => {
        const prevDeadRow = state.deadCapRows.find(r => r.SLUG === row.SLUG);
        const prevDeadRowClone = prevDeadRow ? { ...prevDeadRow } : null;
        state.deadCapRows = state.deadCapRows.filter(r => r.SLUG !== row.SLUG);
        logAction(`Cleared ${row._name}'s dead cap`, () => {
          if (prevDeadRowClone) state.deadCapRows.push(prevDeadRowClone);
        });
        rerender();
      });
      td.appendChild(clearBtn);
      return;
    }

    const hasSalary = !!row._salaries[season];
    const capType = capMap[season];

    // A UFA/RFA row is a bare cap hold, not a real contract — even though it
    // carries a nominal $ figure (same convention real FA holds use, see the
    // tfoot's UFA/RFA Hold buckets), the only valid action is Renounce, never
    // Release (there's no dead cap concept for a hold that was never a deal).
    if (capType === 'UFA' || capType === 'RFA') {
      const renounceBtn = document.createElement('button');
      renounceBtn.type = 'button'; renounceBtn.className = 'whatif-row-action danger';
      renounceBtn.textContent = 'Renounce';
      renounceBtn.title = 'Removes the hold — no dead cap (rulebook § 3.10)';
      renounceBtn.addEventListener('click', () => {
        const raw = state.rows.find(r => r.SLUG === row.SLUG);
        state.rows = state.rows.filter(r => r.SLUG !== row.SLUG);
        logAction(`Renounced ${row._name}'s hold`, () => {
          state.rows.push({ SLUG: row.SLUG, TYPE: raw?.TYPE || '' });
        });
        rerender();
      });
      td.appendChild(renounceBtn);
      return;
    }

    if (capType === 'PLAYER_OPT' || capType === 'TEAM_OPT') {
      const declineBtn = document.createElement('button');
      declineBtn.type = 'button'; declineBtn.className = 'whatif-row-action';
      declineBtn.textContent = 'Decline Option';
      declineBtn.addEventListener('click', () => openDeclineForm(row, season));
      td.appendChild(declineBtn);
    }

    if (hasSalary) {
      // "Remove" models the player leaving cleanly (e.g. traded away — their
      // salary follows them to the other side of the deal) with no dead cap.
      // "Release" models actually waiving them, which does leave a dead-cap
      // remainder per § 5.1-5.2. Same starting point, different real move.
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button'; removeBtn.className = 'whatif-row-action';
      removeBtn.textContent = 'Remove';
      removeBtn.title = 'Take them off the roster with no dead cap — e.g. modeling a trade away';
      removeBtn.addEventListener('click', () => {
        const raw = state.rows.find(r => r.SLUG === row.SLUG);
        state.rows = state.rows.filter(r => r.SLUG !== row.SLUG);
        logAction(`Removed ${row._name}`, () => {
          state.rows.push({ SLUG: row.SLUG, TYPE: raw?.TYPE || '' });
        });
        rerender();
      });
      td.appendChild(removeBtn);

      const releaseBtn = document.createElement('button');
      releaseBtn.type = 'button'; releaseBtn.className = 'whatif-row-action danger';
      releaseBtn.textContent = 'Release';
      releaseBtn.title = 'Waives the player — dead cap sized per rulebook § 5.1-5.2';
      releaseBtn.addEventListener('click', () => {
        const raw = state.rows.find(r => r.SLUG === row.SLUG);
        const deadAmt = simulateRelease(row, season);
        state.rows = state.rows.filter(r => r.SLUG !== row.SLUG);
        const existingDeadRow = state.deadCapRows.find(r => r.SLUG === row.SLUG);
        const prevDeadSeasonVal = existingDeadRow ? existingDeadRow[season] : undefined;
        const isNewDeadRow = deadAmt > 0 && !existingDeadRow;
        if (deadAmt > 0) {
          if (existingDeadRow) existingDeadRow[season] = String(deadAmt);
          else state.deadCapRows.push({ SLUG: row.SLUG, [season]: String(deadAmt) });
        }
        logAction(`Released ${row._name}`, () => {
          state.rows.push({ SLUG: row.SLUG, TYPE: raw?.TYPE || '' });
          if (deadAmt > 0) {
            if (isNewDeadRow) {
              state.deadCapRows = state.deadCapRows.filter(r => r.SLUG !== row.SLUG);
            } else {
              const dr = state.deadCapRows.find(r => r.SLUG === row.SLUG);
              if (dr) {
                if (prevDeadSeasonVal === undefined) delete dr[season];
                else dr[season] = prevDeadSeasonVal;
              }
            }
          }
        });
        rerender();
      });
      td.appendChild(releaseBtn);

      const stretchBtn = document.createElement('button');
      stretchBtn.type = 'button'; stretchBtn.className = 'whatif-row-action danger';
      stretchBtn.textContent = 'Stretch';
      stretchBtn.title = 'Waives the player using the stretch provision — same total dead cap as Release, spread over 2x remaining years + 1 (rulebook § 5.1)';
      stretchBtn.addEventListener('click', () => {
        const raw = state.rows.find(r => r.SLUG === row.SLUG);
        const { schedule } = simulateStretch(row, season);
        state.rows = state.rows.filter(r => r.SLUG !== row.SLUG);
        const scheduleYears = Object.keys(schedule);
        const existingDeadRow = state.deadCapRows.find(r => r.SLUG === row.SLUG);
        const isNewDeadRow = scheduleYears.length > 0 && !existingDeadRow;
        const prevDeadVals = {};
        scheduleYears.forEach(y => { prevDeadVals[y] = existingDeadRow ? existingDeadRow[y] : undefined; });
        if (scheduleYears.length) {
          const target = existingDeadRow || { SLUG: row.SLUG };
          scheduleYears.forEach(y => { target[y] = String(schedule[y]); });
          if (!existingDeadRow) state.deadCapRows.push(target);
        }
        logAction(`Stretched ${row._name}`, () => {
          state.rows.push({ SLUG: row.SLUG, TYPE: raw?.TYPE || '' });
          if (scheduleYears.length) {
            if (isNewDeadRow) {
              state.deadCapRows = state.deadCapRows.filter(r => r.SLUG !== row.SLUG);
            } else {
              const dr = state.deadCapRows.find(r => r.SLUG === row.SLUG);
              if (dr) {
                scheduleYears.forEach(y => {
                  if (prevDeadVals[y] === undefined) delete dr[y];
                  else dr[y] = prevDeadVals[y];
                });
              }
            }
          }
        });
        rerender();
      });
      td.appendChild(stretchBtn);
    }
  }

  function buildAddControl() {
    addWrap.innerHTML = '';
    if (datalist) { datalist.dl.remove(); datalist = null; }
    const excludeSlugs = new Set(state.rows.map(r => r.SLUG));
    // Real-life retirement (bio.retired) means there's no one to sign or
    // trade for — exclude them from the What-If search regardless of
    // whether they're already on the roster.
    Object.entries(biosData).forEach(([slug, bio]) => { if (bio.retired) excludeSlugs.add(slug); });
    datalist = buildPlayerDatalist(biosData, excludeSlugs);
    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = 'Add a player (any team)…';
    input.className = 'whatif-add-input';
    input.setAttribute('list', datalist.listId);
    input.addEventListener('change', () => {
      const slug = datalist.nameToSlug.get(input.value.trim().toLowerCase());
      input.value = '';
      if (!slug) return;
      const bio = biosData[slug] || {};
      const season = currentSeasonYr();
      const hasActiveContract = !!(bio.salaries || {})[season] || !!(bio.cap_holds || {})[season];
      if (hasActiveContract) {
        state.rows.push({ SLUG: slug, TYPE: bio.type || 'player' });
        logAction(`Added ${displayNameFromBio(bio.name || '') || slug}`, () => {
          state.rows = state.rows.filter(r => r.SLUG !== slug);
        });
        rerender();
      } else {
        openCustomContractForm(slug);
      }
    });
    addWrap.appendChild(input);

    const customBtn = document.createElement('button');
    customBtn.type = 'button'; customBtn.className = 'whatif-row-action';
    customBtn.textContent = '+ Custom Player';
    customBtn.title = 'Add a made-up player with your own contract — not a real roster player';
    customBtn.addEventListener('click', () => openNewCustomPlayerForm());
    addWrap.appendChild(customBtn);
  }

  // The same rules the Cap Health card runs, against the hypothetical roster
  // instead of the real one — /cap-health.js, so a move can't read as legal
  // here and illegal there. Unlike the card, this shows every severity: "Over
  // the Salary Cap by $2M" is background noise on a team page and is the whole
  // answer when you have just added a contract to see what it costs.
  function renderWarnings(rows, mergedBios, teamSalaryFull, teamSalaryExHolds, season) {
    warningsEl.innerHTML = '';
    if (!window.CapHealth) return;
    const counts = countRosterSlots(rows, mergedBios);
    const { warnings } = CapHealth.standing({
      season, capLevels, teamState, teamSalaryFull, teamSalaryExHolds,
      standardCount: counts.standard, twoWayCount: counts.twoWay, inSeason: IN_SEASON,
      twoWayGames: twoWayGamesFor(rows, mergedBios),
      erc: computeEmptyRosterCharge(rows, mergedBios, capLevels, season),
      fmt: fmtDollars,
    });
    warnings.forEach(w => {
      const line = document.createElement('div');
      line.className = 'whatif-warning-line';
      line.dataset.icon = 'warning';
      line.textContent = w.text;
      warningsEl.appendChild(line);
    });
  }

  const ATTR_IMPACT_COLS = [
    { key: 'all',   label: 'All' },
    { key: 'top5',  label: 'Top 5' },
    { key: 'top8',  label: 'Top 8' },
    { key: 'top10', label: 'Top 10' },
  ];

  const round1 = n => Math.round(n * 10) / 10;

  // Each cell shows the delta (bold, colored) as the headline, with the
  // actual before → after totals underneath in smaller muted text so the
  // magnitude of the underlying numbers is visible too, not just the swing.
  function fillAttrCell(td, before, after) {
    const b = round1(before), a = round1(after);
    const d = round1(a - b);
    td.className = 'right ' + (d > 0 ? 'whatif-attr-up' : d < 0 ? 'whatif-attr-down' : 'whatif-attr-zero');
    const deltaLine = document.createElement('div');
    deltaLine.className = 'whatif-attr-delta-line';
    deltaLine.textContent = d > 0 ? `+${d}` : `${d}`;
    const baLine = document.createElement('div');
    baLine.className = 'whatif-attr-ba-line';
    baLine.textContent = `${b} → ${a}`;
    td.append(deltaLine, baLine);
  }

  function renderAttrImpact(mergedBios, season) {
    if (!realAttrTotals) { attrImpactWrap.style.display = 'none'; return; }
    attrImpactWrap.style.display = '';
    const hypoTotals = computeAttrTotals(state.rows, mergedBios, attributesData, currentOvr, season);

    const table = document.createElement('table');
    const thead = table.createTHead();
    const hr = thead.insertRow();
    const nameTh = document.createElement('th');
    nameTh.textContent = 'Attribute';
    hr.appendChild(nameTh);
    ATTR_IMPACT_COLS.forEach(col => {
      const th = document.createElement('th');
      th.className = 'right';
      th.textContent = col.label;
      hr.appendChild(th);
    });

    const tbody = table.createTBody();

    const totalTr = tbody.insertRow();
    totalTr.className = 'whatif-attr-total-row';
    const totalNameTd = totalTr.insertCell();
    totalNameTd.textContent = 'TOTAL';
    ATTR_IMPACT_COLS.forEach(col => {
      const before = RATING_ATTR_COLUMNS.reduce((s, c) => s + realAttrTotals[col.key][c.key], 0);
      const after  = RATING_ATTR_COLUMNS.reduce((s, c) => s + hypoTotals[col.key][c.key], 0);
      fillAttrCell(totalTr.insertCell(), before, after);
    });

    RATING_ATTR_COLUMNS.forEach(c => {
      const tr = tbody.insertRow();
      const nameTd = tr.insertCell();
      nameTd.textContent = c.full;
      ATTR_IMPACT_COLS.forEach(col => {
        fillAttrCell(tr.insertCell(), realAttrTotals[col.key][c.key], hypoTotals[col.key][c.key]);
      });
    });

    attrImpactEl.innerHTML = '';
    attrImpactEl.appendChild(table);
  }

  function rerender() {
    const mergedBios = buildWhatifBiosData(biosData, state.bioOverrides);
    const season = currentSeasonYr();

    gridWrap.innerHTML = '';
    const t = buildRosterTable(
      state.rows, mergedBios, capLevels, currentOvr, state.deadCapRows,
      seasonStates, attributesData, 'contracts', latestSeasonBySlug, rowActions,
    );
    if (t) gridWrap.appendChild(t);
    else gridWrap.innerHTML = '<div class="status">No players on this hypothetical roster.</div>';

    const { teamSalaryFull, teamSalaryExHolds } = computeCapSummary(state.rows, state.deadCapRows, mergedBios, capLevels, season);
    renderHardCapBanner(teamState, hcBanner);
    renderExceptionsSection(teamState, capLevels, teamSalaryFull, teamSalaryExHolds, season, excSection, excWrap);
    renderWarnings(state.rows, mergedBios, teamSalaryFull, teamSalaryExHolds, season);
    renderAttrImpact(mergedBios, season);
    buildAddControl();
    renderLog();
  }

  enterBtn.addEventListener('click', () => {
    // Mutually exclusive with real roster Edit mode (same guard the mode
    // tabs already use for the same reason — don't let two edit surfaces
    // fight over the same underlying rows).
    if (realRosterWrap.querySelector('.roster-edit-toolbar')) return;
    state = freshState();
    realAttrTotals = computeAttrTotals(realRosterRows, biosData, attributesData, currentOvr, currentSeasonYr());
    realRosterWrap.closest('section').querySelectorAll(':scope > .roster-header-row, :scope > .table-wrap, :scope > #cap-edit-wrap, :scope > #dead-cap-edit-wrap').forEach(el => { el.style.display = 'none'; });
    document.getElementById('exceptions-section').style.display = 'none';
    panel.style.display = '';
    enterBtn.disabled = true;
    rerender();
  });

  exitBtn.addEventListener('click', () => {
    state = null;
    realAttrTotals = null;
    contractSlot.innerHTML = '';
    if (datalist) { datalist.dl.remove(); datalist = null; }
    panel.style.display = 'none';
    realRosterWrap.closest('section').querySelectorAll(':scope > .roster-header-row, :scope > .table-wrap, :scope > #cap-edit-wrap, :scope > #dead-cap-edit-wrap').forEach(el => { el.style.display = ''; });
    enterBtn.disabled = false;
    // Real roster/cap data was never touched — just recompute+show the real numbers again.
    const season = currentSeasonYr();
    const { teamSalaryFull, teamSalaryExHolds } = computeCapSummary(realRosterRows, realDeadCapRows, biosData, capLevels, season);
    renderExceptionsSection(teamState, capLevels, teamSalaryFull, teamSalaryExHolds, season);
  });
}

function setupEditable(titleId, wrapId, headers, rows, apiPath, buildView, cellConfig = {}) {
  function renderView(currentRows) {
    const wrapEl = document.getElementById(wrapId);
    wrapEl.innerHTML = '';
    const t = buildView(currentRows);
    if (t) wrapEl.appendChild(t);
    else wrapEl.innerHTML = '<div class="status">No data.</div>';
    attachEditBtn(currentRows);
  }

  function attachEditBtn(currentRows) {
    if (!canEditRosters()) return;
    const titleEl = document.getElementById(titleId);
    titleEl.querySelector('.section-edit-btn')?.remove();
    const btn = document.createElement('button');
    btn.className = 'section-edit-btn';
    btn.textContent = 'Edit';
    btn.style.cssText = 'font-size:var(--text-xs);padding:0.2rem 0.5rem;border:1px solid var(--border);border-radius:var(--radius-sm);background:transparent;color:var(--text-muted);cursor:pointer;font-weight:500;margin-left:0.6rem;font-family:inherit;vertical-align:middle';
    btn.onmouseenter = () => { btn.style.color = 'var(--text-secondary)'; btn.style.borderColor = 'var(--text-muted)'; };
    btn.onmouseleave = () => { btn.style.color = 'var(--text-muted)'; btn.style.borderColor = 'var(--border)'; };
    btn.addEventListener('click', () => {
      withToken(() => {
        const wrapEl = document.getElementById(wrapId);
        enterEditMode(wrapEl, headers, currentRows, apiPath, renderView, cellConfig);
      });
    });
    titleEl.appendChild(btn);
  }

  attachEditBtn(rows);
}

// Team Identity — the team counterpart of the player archetype radar. How a
// team plays, from its players' season totals in player_seasons.csv; each axis
// is a percentile against the other 29 teams that season. Drawing and
// nearest-match are /radar.js, shared with player pages.
function buildTeamRadar(abbr, allSeasons, standingsRows) {
  if (!window.Radar) return null;

  // season -> team -> summed totals, plus who used the most plays.
  const teams = {};
  allSeasons.forEach(r => {
    if (!r.SEASON || r.SEASON === 'NA' || !r.TEAM) return;
    const t = ((teams[r.SEASON] ||= {})[r.TEAM] ||= { MIN: 0, FGA: 0, FGM: 0, FTA: 0, TOV: 0, AST: 0, STL: 0, BLK: 0, '3PA': 0, mins: [], top: null });
    ['MIN', 'FGA', 'FGM', 'FTA', 'TOV', 'AST', 'STL', 'BLK', '3PA'].forEach(f => { t[f] += +r[f] || 0; });
    t.mins.push(+r.MIN || 0);
    const used = (+r.FGA || 0) + 0.44 * (+r.FTA || 0) + (+r.TOV || 0);
    if (!t.top || used > t.top.used) t.top = { used, player: r.PLAYER };
  });
  // 240 player-minutes a game. Ten games before a season reads as a style;
  // a season still short of 20 asks for half of what's been played, so the
  // current season shows from its first week.
  const games = t => t.MIN / 240;
  const plays = t => t.FGA + 0.44 * t.FTA + t.TOV;
  const FULL_G = 10;
  const gFloor = season => Math.min(FULL_G,
    Math.max(1, Math.max(...Object.values(teams[season]).map(games)) / 2));
  const qualifies = (t, season) => games(t) >= gFloor(season);

  const DIM_DEFS = [
    { label: 'PACE',     angle: 90,  get: t => plays(t) / games(t),            fmt: v => `${v.toFixed(1)} plays a game` },
    { label: '3P RATE',  angle: 45,  get: t => t['3PA'] / Math.max(1, t.FGA),  fmt: v => `${Math.round(v * 100)}% of shots from three` },
    { label: 'FT RATE',  angle: 0,   get: t => t.FTA / Math.max(1, t.FGA),     fmt: v => `${Math.round(v * 100)} FTA per 100 shots` },
    { label: 'AST RATE', angle: 315, get: t => t.AST / Math.max(1, t.FGM),     fmt: v => `${Math.round(v * 100)}% of baskets assisted` },
    { label: 'BLK',      angle: 270, get: t => t.BLK / games(t),               fmt: v => `${v.toFixed(1)} blocks a game` },
    { label: 'STL',      angle: 225, get: t => t.STL / games(t),               fmt: v => `${v.toFixed(1)} steals a game` },
    // Minutes spread as evenly as an N-man rotation would (1 / Σ share²).
    { label: 'DEPTH',    angle: 180, get: t => t.MIN ? 1 / t.mins.reduce((a, m) => a + (m / t.MIN) ** 2, 0) : 0,
      fmt: v => `minutes spread like an even ${v.toFixed(1)}-man rotation` },
    { label: 'STAR USG', angle: 135, get: t => t.top ? t.top.used / Math.max(1, plays(t)) : 0,
      fmt: (v, t) => `${displayNameFromBio(t.top.player)} used ${Math.round(v * 100)}% of plays` },
  ];

  // Target percentile per axis, in DIM_DEFS order. Seeded from a clustering
  // of every team-season 20-21 to 25-26.
  const ARCHETYPES = {
    //                        PACE 3PR FTR AST BLK STL DEP STAR
    'Seven Seconds or Less': [ 79, 60, 71, 32, 70, 62, 43, 69],
    'Showtime':              [ 70, 26, 73, 77, 30, 61, 30, 69],
    'Heliocentric':          [ 13, 42, 63, 54, 33, 35, 27, 81],
    'Old School':            [ 37, 15, 62, 72, 52, 63, 60, 30],
    'Beautiful Game':        [ 55, 45, 31, 75, 74, 53, 16, 58],
    'Bombs Away':            [ 27, 82, 21, 28, 24, 20, 48, 36],
    'Hockey Subs':           [ 56, 58, 52, 30, 25, 20, 76, 34],
    'Grit and Grind':        [ 43, 55, 26, 29, 64, 59, 74, 25],
  };

  // How good, by point differential rank that season: better than record
  // at saying who was really good.
  const diffRank = {};
  const bySeason = {};
  standingsRows.forEach(r => { (bySeason[r.SEASON] ||= []).push(r); });
  Object.entries(bySeason).forEach(([season, rows]) => {
    rows.sort((a, b) => +b.DIFF - +a.DIFF).forEach((r, i) => { (diffRank[season] ||= {})[r.TEAM] = i + 1; });
  });
  function tierFor(rank) {
    if (!rank) return null;
    if (rank <= 2)  return 'Juggernaut';
    if (rank <= 6)  return 'Contender';
    if (rank <= 16) return 'Playoff Team';
    if (rank <= 20) return 'Bubble';
    return 'Lottery';
  }

  function buildSvg(season) {
    const me = teams[season]?.[abbr];
    if (!me || !qualifies(me, season)) return null;
    const peers = Object.values(teams[season]).filter(t => qualifies(t, season));
    const dims = DIM_DEFS.map(d => {
      const v = d.get(me);
      return { label: d.label, angle: d.angle, tip: d.fmt(v, me), pct: Radar.percentile(v, peers.map(d.get)) };
    });
    const { name, runnerUp } = Radar.nearest(dims.map(d => d.pct), ARCHETYPES);
    const tier = tierFor(diffRank[season]?.[abbr]);
    const svg = Radar.draw({ dims, title: name, tier, runnerUp, footer: `${season} season${gFloor(season) < FULL_G ? ` · ${Math.round(games(me))} games so far` : ''}` });

    // The players who made that season's shape, beside it. Ranked by total
    // Game Score, not per game, so a ten-game cameo doesn't top the list.
    const box = document.createElement('div');
    box.className = 'identity-season';
    box.appendChild(svg);
    const top = allSeasons
      .filter(r => r.SEASON === season && r.TEAM === abbr)
      .sort((a, b) => (+b.GMSC || 0) - (+a.GMSC || 0))
      .slice(0, 6);
    if (top.length) {
      const list = document.createElement('ol');
      list.className = 'identity-players';
      top.forEach(r => {
        const g = Math.max(1, +r.G || 1);
        const pg = k => ((+r[k] || 0) / g).toFixed(1);
        const li = document.createElement('li');
        const nameEl = document.createElement('span');
        nameEl.className = 'ip-name';
        const label = r.SLUG ? document.createElement('a') : nameEl;
        label.textContent = displayNameFromBio(r.PLAYER);
        if (r.SLUG) { label.href = `/players/?p=${encodeURIComponent(r.SLUG)}`; nameEl.appendChild(label); }
        const gEl = document.createElement('span');
        gEl.className = 'ip-g';
        gEl.textContent = `${r.G} G`;
        const lineEl = document.createElement('span');
        lineEl.className = 'ip-line';
        lineEl.textContent = `${pg('PTS')} pts · ${pg('REB')} reb · ${pg('AST')} ast`;
        li.append(nameEl, gEl, lineEl);
        list.appendChild(li);
      });
      const col = document.createElement('div');
      col.className = 'identity-players-col';
      col.innerHTML = '<div class="identity-players-title">Top players</div>';
      col.appendChild(list);
      box.appendChild(col);
    }
    return box;
  }

  const seasons = Object.keys(teams).filter(s => teams[s][abbr] && qualifies(teams[s][abbr], s)).sort().reverse();
  return Radar.withSeasons(seasons, buildSvg);
}

// slug -> that player's most recent season (any team), used by the roster
// table's Stats and Overview modes. A player traded mid-season has one
// player_seasons.csv row per team; those are summed into one line, as the
// Stats mode would otherwise show whichever stint came first. Season strings
// ("24-25") sort correctly with plain string comparison, same convention used
// for the Historical Rosters season dropdown below.
//
// `starts` is GET /api/game-starters/counts (one season). It stamps `_GS` on a
// row from that season, counting only teams whose starters were recorded;
// otherwise `_GS` is left unset and reads as unknown.
const STAT_SUM_KEYS = ['G', 'MIN', 'PTS', 'REB', 'AST', 'STL', 'BLK', 'TOV', 'PF',
  'FGM', 'FGA', '3PM', '3PA', 'FTM', 'FTA', 'GMSC'];
function computeLatestSeasonBySlug(allSeasons, starts = null) {
  const bySlug = {};
  allSeasons.forEach(r => {
    const slug = (r.SLUG || '').trim();
    if (!slug) return;
    const existing = bySlug[slug];
    if (!existing || r.SEASON > existing.SEASON) {
      bySlug[slug] = { ...r, _teams: [r.TEAM] };
    } else if (r.SEASON === existing.SEASON) {
      STAT_SUM_KEYS.forEach(k => {
        existing[k] = String((parseFloat(existing[k]) || 0) + (parseFloat(r[k]) || 0));
      });
      existing._teams.push(r.TEAM);
      existing.TEAM = existing._teams.join('/');
    }
  });
  if (starts && starts.season) {
    const known = starts.team_games_known || {};
    Object.entries(bySlug).forEach(([slug, row]) => {
      if (row.SEASON !== starts.season) return;
      const teams = row._teams.filter(t => known[t]);
      if (!teams.length) return;
      const byTeam = ((starts.players || {})[slug] || {}).by_team || {};
      row._GS = teams.reduce((n, t) => n + (byTeam[t] || 0), 0);
    });
  }
  return bySlug;
}

function buildHistoricalRoster(allSeasons, teamAbbr, season) {
  const rows = allSeasons.filter(r => r.TEAM === teamAbbr && r.SEASON === season);
  if (!rows.length) return null;

  const augmented = rows.map(r => {
    const g   = Math.max(1, parseInt(r.G) || 1);
    const pg  = k => +(parseFloat(r[k]) || 0) / g;
    const fmt = k => Math.round(pg(k) * 10) / 10;
    return {
      ...r,
      _mpg:    fmt('MIN'),
      _ppg:    fmt('PTS'),
      _rpg:    fmt('REB'),
      _apg:    fmt('AST'),
      _spg:    fmt('STL'),
      _bpg:    fmt('BLK'),
      _3pmpg:  fmt('3PM'),
      _gmscpg: fmt('GMSC'),
    };
  });

  // The roster table's look: the player as headshot and "First Last", the
  // same stat labels as its Stats view, every figure to one decimal.
  const HIST_COLS = [
    { key: 'PLAYER',  label: 'Player',  cls: '',            sortField: 'PLAYER',  defaultDir:  1 },
    { key: 'G',       label: 'G',       cls: 'right',       sortField: 'G',       defaultDir: -1 },
    { key: '_mpg',    label: 'MIN',     cls: 'right muted', sortField: '_mpg',    defaultDir: -1 },
    { key: '_ppg',    label: 'PTS',     cls: 'right',       sortField: '_ppg',    defaultDir: -1 },
    { key: '_rpg',    label: 'REB',     cls: 'right',       sortField: '_rpg',    defaultDir: -1 },
    { key: '_apg',    label: 'AST',     cls: 'right',       sortField: '_apg',    defaultDir: -1 },
    { key: '_spg',    label: 'STL',     cls: 'right muted', sortField: '_spg',    defaultDir: -1 },
    { key: '_bpg',    label: 'BLK',     cls: 'right muted', sortField: '_bpg',    defaultDir: -1 },
    { key: '_3pmpg',  label: '3PM',     cls: 'right muted', sortField: '_3pmpg',  defaultDir: -1 },
    { key: '_gmscpg', label: 'GMSC',    cls: 'right',       sortField: '_gmscpg', defaultDir: -1 },
  ];

  const table = buildTable(HIST_COLS, augmented, '_gmscpg', -1, (td, col, row) => {
    if (col.key === 'PLAYER') {
      playerNameCell(td, row.SLUG, row.PLAYER);
    } else if (col.key === 'G') {
      td.textContent = row.G ?? '—';
    } else {
      const v = row[col.key];
      td.textContent = v == null || v === '' ? '—' : Number(v).toFixed(1);
    }
  });
  table.classList.add('season-stats-table');
  return table;
}

(async () => {
  const seasonsWrap  = document.getElementById('seasons-wrap');
  const playersWrap  = document.getElementById('players-wrap');
  const rosterWrap   = document.getElementById('roster-wrap');
  enableRangeSum(rosterWrap);
  attachCopyBtn('roster-title', 'roster-wrap');
  const picksWrap    = document.getElementById('picks-wrap');
  const draftedWrap  = document.getElementById('drafted-wrap');

  // The strips under the header: this season at a glance, and the owner's
  // front-office view. One request (the homepage team card's), started now so
  // it runs alongside the roster's; nothing below waits for it.
  const homeTeamPromise = fetch(`/api/home/team/${abbr}`).then(r => r.ok ? r.json() : null).catch(() => null);

  // Only what the Roster tab and the header need. The other tabs fetch their
  // own data the first time they're opened (whenTabShown).
  const [sr, pr, rr, pkr, biosr, capr, psr, ovrr, tsr, dcr, allpkr, memr, gamesr, lyr, authr, ter, attrr, blockr, offersr, poextr, coachr, rotr, gsr, birdr, injr, staffr] = await Promise.allSettled([
    fetch(`/data/${slug}-seasons.csv`).then(r => { if (!r.ok) throw r; return r.text(); }),
    fetch(`/data/${slug}-players.csv`).then(r => { if (!r.ok) throw r; return r.text(); }),
    fetch(`/data/${slug}-roster.csv`).then(r => { if (!r.ok) throw r; return r.text(); }),
    fetch(`/api/picks/${abbr}`).then(r => { if (!r.ok) throw r; return r.json(); }),
    fetch('/api/players').then(r => r.ok ? r.json() : {}),
    fetch('/api/cap-levels').then(r => r.ok ? r.json() : {}),
    fetch('/players/player_seasons.csv').then(r => { if (!r.ok) throw r; return r.text(); }),
    fetch('/api/ovr/current').then(r => r.ok ? r.json() : {}),
    fetch(`/api/team-state/${abbr}`).then(r => r.ok ? r.json() : null),
    fetch(`/api/deadcap/${abbr}`).then(r => r.ok ? r.json() : []),
    fetch('/api/picks').then(r => r.ok ? r.json() : []),
    fetch('/api/members/public').then(r => r.ok ? r.json() : []),
    teamGamesReady,
    fetch('/api/league-year').then(r => r.ok ? r.json() : null),
    fetch('/api/auth/me', { headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {} }).then(r => r.ok ? r.json() : null),
    fetch(`/api/trade-exceptions/${abbr}`).then(r => r.ok ? r.json() : []),
    fetch('/api/attributes/current').then(r => r.ok ? r.json() : {}),
    fetch('/api/trading-block').then(r => r.ok ? r.json() : {}),
    fetch(`/api/offer-sheets/open?team=${abbr}`).then(r => r.ok ? r.json() : []),
    fetch(`/api/poext/eligible?team=${abbr}`).then(r => r.ok ? r.json() : []),
    fetch('/api/coaching-settings', { headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {} }).then(r => r.ok ? r.json() : {}),
    fetch('/api/rotations').then(r => r.ok ? r.json() : {}),
    fetch('/api/game-starters/counts').then(r => r.ok ? r.json() : null),
    fetch(`/api/bird-rights?team=${abbr}`).then(r => r.ok ? r.json() : null),
    fetch('/api/injuries').then(r => r.ok ? r.json() : null),
    fetch('/api/staffing').then(r => r.ok ? r.json() : {}),
  ]);

  await namesReady;
  await ratingsPopupReady;
  await lineupReady;
  await contractReady;
  await picksViewReady;
  await capHealthReady;
  await coachingConfigReady;
  await radarReady;

  // Set the league year before any render so currentSeasonYr() is consistent everywhere.
  if (lyr.status === 'fulfilled' && lyr.value?.current_season) LEAGUE_YEAR = lyr.value.current_season;
  if (birdr.status === 'fulfilled' && birdr.value?.players) BIRD_RIGHTS = birdr.value.players;
  if (lyr.status === 'fulfilled' && typeof lyr.value?.in_season === 'boolean') IN_SEASON = lyr.value.in_season;
  if (lyr.status === 'fulfilled') SEASON_LAST_GAME = lyr.value?.calendar?.last_regular_season_game || null;
  if (lyr.status === 'fulfilled') SEASON_OPENING_NIGHT = lyr.value?.calendar?.opening_night || null;

  // Roles drive which edit buttons render below; default to none if the call failed.
  AUTH_ROLES = (authr.status === 'fulfilled' && Array.isArray(authr.value?.roles)) ? authr.value.roles : [];
  AUTH_OWNER_OF = (authr.status === 'fulfilled' && Array.isArray(authr.value?.owner_of)) ? authr.value.owner_of : [];

  // The Coaching tab is private to the team. It starts hidden; show it now
  // that we know who is looking, and open it if the hash asked for it.
  // Your own team's staff get Coaching on the banner, under the next game:
  // the thing they come to this page to do, a click from anywhere on it.
  if (canEditTeamSettings(abbr)) {
    const coach = document.getElementById('hero-coach');
    coach.hidden = false;
    coach.addEventListener('click', e => {
      e.preventDefault();
      goToSection('coaching');
      history.replaceState(null, '', '#coaching');
    });
  }
  // Same people as the trade block: the front office, and admins.
  document.getElementById('hero-notify').hidden = !canEditTradeBlock(abbr);
  document.getElementById('hero-trade').hidden = !canStartTrade() || AUTH_ROLES.includes(abbr.toLowerCase());
  if (canViewCoachingSettings(abbr)) {
    document.getElementById('tab-coaching').hidden = false;
    const sub = location.hash.slice(1);
    showOfficeSub(OFFICE_SUBS.includes(sub) ? sub : 'coaching');
    watchPanel(document.getElementById('tab-coaching'));
    if (location.hash === '#coaching' || location.hash === '#coaching-history') goToSection(location.hash.slice(1));
  }

  // Signing in is the header's job (token-badge.js's Sign in button). This
  // page had its own, which also showed for a signed-in member with no roles
  // and told them to "sign in again".

  const biosData    = biosr.status === 'fulfilled' ? biosr.value : {};
  await loadDraftPickHolds(biosData);
  const capLevels   = capr.status === 'fulfilled'  ? capr.value  : {};
  const currentOvr  = ovrr.status === 'fulfilled'  ? ovrr.value  : {};
  const teamState   = tsr.status  === 'fulfilled'  ? tsr.value   : null;
  const seasonStates = teamState?.seasons || {};
  const deadCapRows = dcr.status  === 'fulfilled'  ? dcr.value : [];
  const membersData = memr.status  === 'fulfilled' ? memr.value  : [];
  const allGames    = gamesr.status === 'fulfilled' ? gamesr.value : [];
  const tradeExceptions = ter.status === 'fulfilled' ? ter.value : [];
  const attributesData = attrr.status === 'fulfilled' ? attrr.value : {};
  const myBlockEntries = ((blockr.status === 'fulfilled' ? blockr.value : {})[abbr] || {}).players || [];
  // slug -> {eligible, reason} for this team (?team=; the filter here stays
  // in case the API predates it).
  const poextEligible = {};
  if (poextr.status === 'fulfilled' && Array.isArray(poextr.value)) {
    poextr.value.forEach(e => { if (e.team === abbr) poextEligible[e.player] = e; });
  }
  // GET /api/coaching-settings returns the teams the caller may see (every
  // team for a streamer); this page only needs its own team's record, which
  // is absent (undefined) until the team has ever saved one.
  const coachingRecord = (coachr.status === 'fulfilled' && coachr.value && typeof coachr.value === 'object')
    ? coachr.value[abbr] : undefined;
  // The public half of that record: who holds each depth-chart slot, never
  // the minutes. Drives the Overview tab's starting five for every visitor.
  const rotation = (rotr.status === 'fulfilled' && rotr.value && rotr.value[abbr]) || null;
  // slug -> entry on the current injury report, for the roster table's badges.
  const injuriesBySlug = Object.fromEntries(((injr.status === 'fulfilled' && injr.value && injr.value.players) || [])
    .map(p => [p.slug, p]));
  const openOffers = offersr.status === 'fulfilled' && Array.isArray(offersr.value) ? offersr.value : [];
  renderOfferSheetBanner(openOffers);
  renderTradeRequestBanner(biosData);
  renderHeaderValue();
  Promise.all([homeTeamPromise, nbnDataReady]).then(([home]) => renderSeasonTop(home, {
    openOffers, poextEligible, myBlockEntries,
    calendar: (lyr.status === 'fulfilled' && lyr.value?.calendar) || {},
    biosData, currentOvr,
  }));
  const currentRosterRowsParsed = rr.status === 'fulfilled' ? parseCSV(rr.value) : [];
  const currentSlugs = computeCurrentSlugSet(currentRosterRowsParsed);
  const rawBlock = (blockr.status === 'fulfilled' ? blockr.value : {})[abbr];
  renderTradeBlockTab({ abbr, block: Array.isArray(rawBlock) ? { players: rawBlock } : rawBlock,
    biosData, rosterRows: currentRosterRowsParsed, currentOvr, attributesData });
  renderStaffingTab(abbr, (staffr.status === 'fulfilled' && staffr.value || {})[abbr] || null);

  let seasonRows = [];
  if (sr.status === 'fulfilled') {
    seasonRows = parseCSV(sr.value);
    whenTabShown('franchise', async () => {
      const tadvr = await settledText('/data/team-advanced.csv');
      if (tadvr.status === 'fulfilled') joinTeamAdvanced(seasonRows, parseCSV(tadvr.value));
      seasonsWrap.innerHTML = '';
      buildTimeline(seasonRows);
      seasonsWrap.appendChild(buildTable(SEASON_COLS, seasonRows, 'SEASON', -1, makeSeasonRenderCell(seasonRows)));
    });
  } else {
    seasonsWrap.innerHTML = '<div class="status">Failed to load season data.</div>';
  }

  buildPersonnelSection(membersData, allGames);
  whenTabShown('franchise', () => renderRivalries(allGames));
  renderHeaderFacts(seasonRows, membersData);

  if (pr.status === 'fulfilled') {
    playersWrap.innerHTML = '';
    const playerRows = parseCSV(pr.value);
    const renderPlayer = makePlayerRenderCell(currentSlugs);
    // The top 25 by default; the rest is one click away, and a re-sort or a
    // Per game / Totals switch keeps whichever choice is in force.
    let capped = playerRows.length > 25;
    let allTime = null;
    const draw = totals => {
      allTime = totals
        ? buildTable(PLAYER_TOTAL_COLS, playerRows, 'PTS', -1, renderPlayer)
        : buildTable(PLAYER_COLS, playerRows, 'GMSC_TOT', -1, renderPlayer);
      allTime.classList.toggle('alltime-capped', capped);
      playersWrap.replaceChildren(allTime);
    };
    draw(false);
    // Totals need the build's PTS..3PM columns; an older CSV gets no switch.
    if (playerRows.length && 'PTS' in playerRows[0]) {
      const toggle = document.createElement('div');
      toggle.className = 'ui-segmented alltime-view';
      toggle.setAttribute('role', 'group');
      toggle.setAttribute('aria-label', 'Per game or totals');
      [['pg', 'Per game'], ['tot', 'Totals']].forEach(([key, label]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.classList.toggle('active', key === 'pg');
        b.setAttribute('aria-pressed', String(key === 'pg'));
        b.addEventListener('click', () => {
          toggle.querySelectorAll('button').forEach(x => {
            x.classList.toggle('active', x === b);
            x.setAttribute('aria-pressed', String(x === b));
          });
          draw(key === 'tot');
        });
        toggle.appendChild(b);
      });
      playersWrap.before(toggle);
    }
    const total = playerRows.length;
    if (total > 25) {
      const more = document.createElement('button');
      more.type = 'button'; more.className = 'ui-btn alltime-more';
      more.textContent = `Show all ${total} players`;
      more.onclick = () => {
        capped = allTime.classList.toggle('alltime-capped');
        more.textContent = capped ? `Show all ${total} players` : 'Show the top 25';
      };
      playersWrap.after(more);
    }
  } else {
    playersWrap.innerHTML = '<div class="status">Failed to load player data.</div>';
  }

  // Franchise Records — best single games by anyone who played for this team.
  // Sourced from data/franchise-records.csv (top 5 per stat per team), which the
  // build writes alongside the league-wide game-highs; a franchise with no
  // all-time great never cracks those, but still has its own record book.
  whenTabShown('alltime', async () => {
    const recr = await settledText('/data/franchise-records.csv');
    const recordsWrap = document.getElementById('records-wrap');
    const escAttr = s => String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

    const REC_STATS = [
      ['P', 'Points'], ['R', 'Rebounds'], ['A', 'Assists'], ['S', 'Steals'],
      ['B', 'Blocks'], ['3PM', '3-Pointers'], ['GMSC', 'Game Score'],
    ];

    if (recr.status !== 'fulfilled') {
      recordsWrap.innerHTML = '<div class="status">Failed to load franchise records.</div>';
    } else {
      const mine = parseCSV(recr.value).filter(r => r.TEAM === abbr);
      const byStat = new Map();
      for (const r of mine) {
        if (!byStat.has(r.STAT)) byStat.set(r.STAT, []);
        byStat.get(r.STAT).push(r);
      }
      for (const arr of byStat.values()) arr.sort((a, b) => (+a.RANK) - (+b.RANK));

      // OPP is stored "@DEN" for road games, "DEN" for home.
      const opponent = opp => (opp || '').startsWith('@')
        ? `@ ${opp.slice(1)}` : `vs ${opp || '—'}`;
      // Playoff rows carry SEASON "20-21 Playoffs"; the PO badge already says
      // that, so show the bare season and don't print it twice.
      const seasonOf = r => r.SEASON.replace(' Playoffs', '');
      const po = r => r.gametype === 'PLAYOFF' ? ' <span class="rec-po">PO</span>' : '';
      const whenFull = r => `${opponent(r.OPP)} · ${seasonOf(r)}${po(r)}`;
      // Sub-rows are narrow — the opponent is dropped so the name isn't clipped.
      const whenShort = r => `${seasonOf(r)}${po(r)}`;
      const nameLink = r =>
        `<a href="/players/?p=${encodeURIComponent(r.SLUG)}">${escAttr(displayNameFromBio(r.PLAYER))}</a>`;
      // Values are whole numbers except Game Score, which carries two decimals.
      const val = r => r.STAT === 'GMSC' ? (+r.VALUE).toFixed(1) : String(+r.VALUE);

      const cards = REC_STATS.map(([key, label]) => {
        const rows = byStat.get(key) || [];
        if (!rows.length) return '';
        const [top, ...rest] = rows;
        return `
          <div class="rec-card">
            <div class="rec-stat">${escAttr(label)}</div>
            <div class="rec-top">
              <span class="val">${escAttr(val(top))}</span>
              <span class="who">${nameLink(top)}</span>
            </div>
            <div class="rec-when">${whenFull(top)}</div>
            ${rest.length ? `<div class="rec-rest">${rest.map(r => `
              <div class="rec-row">
                <span class="val">${escAttr(val(r))}</span>
                <span class="who">${nameLink(r)}</span>
                <span class="when">${whenShort(r)}</span>
              </div>`).join('')}</div>` : ''}
          </div>`;
      }).filter(Boolean).join('');

      recordsWrap.innerHTML = cards
        ? `<div class="rec-grid">${cards}</div>`
        : '<div class="status">No games recorded for this franchise yet.</div>';
    }
  });

  const allSeasons = psr.status === 'fulfilled' ? parseCSV(psr.value) : [];
  const latestSeasonBySlug = computeLatestSeasonBySlug(allSeasons,
    gsr.status === 'fulfilled' ? gsr.value : null);
  TWO_WAY_GAMES = computeSeasonGames(allSeasons, currentSeasonYr());

  whenTabShown('franchise', async () => {
    const stdr = await settledText('/standings/standings-history.csv');
    const standingsRows = stdr.status === 'fulfilled' ? parseCSV(stdr.value) : [];
    const radarEl = buildTeamRadar(abbr, allSeasons, standingsRows);
    if (radarEl) {
      document.getElementById('identity-wrap').appendChild(radarEl);
      document.getElementById('identity-section').style.display = '';
    }
  });

  // Season Records — the season-total analog of the single-game records above:
  // this franchise's best regular season, and the best single season by any
  // player who wore its jersey, per stat. Built entirely from data the build
  // already computes and this page already fetches for other tabs —
  // `seasonRows` (Season History) and `allSeasons`/player_seasons.csv (Draft
  // History's career join) — so no new build output was needed for this.
  {
    const seasonRecordsWrap = document.getElementById('season-records-wrap');
    const escAttr = s => String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

    // Best team season: highest win% among seasons this team actually played
    // (guards the 0-0 row a season-in-progress or expansion year can leave in
    // {abbr}-seasons.csv), point differential as the tiebreak.
    // A season still being played isn't a candidate: 7-8 isn't a better
    // season than a finished 36-46, whatever the percentages say.
    const playedSeasons = seasonRows.filter(r => (parseInt(r.W) || 0) + (parseInt(r.L) || 0) > 0
      && !(r.SEASON === currentSeasonYr() && !(r.PLAYOFF_RESULT || '').trim()));
    const bestSeasons = [...playedSeasons].sort((a, b) => {
      const pctDiff = (parseFloat(b.PCT) || 0) - (parseFloat(a.PCT) || 0);
      return pctDiff || ((parseFloat(b.DIFF) || 0) - (parseFloat(a.DIFF) || 0));
    });

    const teamSeasonCard = (() => {
      if (!bestSeasons.length) return '';
      const [top, ...rest] = bestSeasons.slice(0, 3);
      const badges = r => `${r.FOTY === 'TRUE' ? ' <i class="ui-icon ui-icon--star rec-badge" aria-hidden="true"></i>' : ''}${r.COTY === 'TRUE' ? ' <i class="ui-icon ui-icon--medal rec-badge" aria-hidden="true"></i>' : ''}`;
      const line = r => `${escAttr(r.W)}–${escAttr(r.L)} (${fmtPct(r.PCT)}) · ${escAttr(r.PLAYOFF_RESULT || '—')}${badges(r)}`;
      return `
        <div class="rec-card">
          <div class="rec-stat">Best Regular Season</div>
          <div class="rec-top">
            <span class="val">${escAttr(top.SEASON)}</span>
            <span class="who">${line(top)}</span>
          </div>
          ${rest.length ? `<div class="rec-rest">${rest.map(r => `
            <div class="rec-row">
              <span class="val">${escAttr(r.SEASON)}</span>
              <span class="who">${line(r)}</span>
            </div>`).join('')}</div>` : ''}
        </div>`;
    })();

    // Best individual seasons: season *totals* (not per-game averages), same
    // counting-stat flavor as the single-game cards above — "most points in a
    // season for this franchise", not a rate stat.
    const SEASON_REC_STATS = [
      ['PTS', 'Points'], ['REB', 'Rebounds'], ['AST', 'Assists'], ['STL', 'Steals'],
      ['BLK', 'Blocks'], ['3PM', '3-Pointers'], ['GMSC', 'Game Score'],
    ];
    const mySeasons = allSeasons.filter(r => r.TEAM === abbr && (parseInt(r.G) || 0) > 0);
    const seasonNameLink = r =>
      `<a href="/players/?p=${encodeURIComponent(r.SLUG)}">${escAttr(displayNameFromBio(r.PLAYER))}</a>`;

    const seasonCards = SEASON_REC_STATS.map(([key, label]) => {
      const withValue = mySeasons
        .map(r => ({ r, v: parseFloat(r[key]) }))
        .filter(x => !isNaN(x.v));
      if (!withValue.length) return '';
      // LAST_DATE as the tiebreak keeps ordering stable and deterministic,
      // same role it plays for single-game ties in franchise_records().
      withValue.sort((a, b) => b.v - a.v || (a.r.LAST_DATE || '').localeCompare(b.r.LAST_DATE || ''));
      const [top, ...rest] = withValue.slice(0, 5);
      const val = v => key === 'GMSC' ? v.toFixed(1) : String(Math.round(v));
      return `
        <div class="rec-card">
          <div class="rec-stat">${escAttr(label)}</div>
          <div class="rec-top">
            <span class="val">${escAttr(val(top.v))}</span>
            <span class="who">${seasonNameLink(top.r)}</span>
          </div>
          <div class="rec-when">${escAttr(top.r.SEASON)}</div>
          ${rest.length ? `<div class="rec-rest">${rest.map(x => `
            <div class="rec-row">
              <span class="val">${escAttr(val(x.v))}</span>
              <span class="who">${seasonNameLink(x.r)}</span>
              <span class="when">${escAttr(x.r.SEASON)}</span>
            </div>`).join('')}</div>` : ''}
        </div>`;
    }).filter(Boolean).join('');

    const groups = [];
    if (teamSeasonCard) groups.push(`<div class="rec-group-title">Best Team Season</div><div class="rec-grid">${teamSeasonCard}</div>`);
    if (seasonCards) groups.push(`<div class="rec-group-title">Best Individual Seasons</div><div class="rec-grid">${seasonCards}</div>`);

    seasonRecordsWrap.innerHTML = groups.length
      ? groups.join('')
      : '<div class="status">No season data recorded for this franchise yet.</div>';
  }

  // Draft History tab — sourced from player bios (/api/players via biosData),
  // the canonical per-player draft record: draft_team (who made the pick) plus
  // draft_year / draft_round / draft_pick (the slot). This covers every season,
  // pre- and post- the live draft shows; draft_team is stamped on the bio when a
  // pick is entered "for real" (transactions / Article VII). Career stats are
  // joined from player_seasons by SLUG; a just-drafted rookie with no games yet
  // still appears (with zeroed stats).
  whenTabShown('draft', async () => {
    const allTxns = await fetch('/api/transactions?limit=500')
      .then(r => r.ok ? r.json() : { transactions: [] })
      .then(v => v.transactions || [], () => []);
    draftedWrap.innerHTML = '';
    {
      // Build rights-trade map from transactions (same logic as /draft page):
      // a player's rights were traded if a trade txn moved them as an asset
      // after their pick txn and before their first sign txn.
      const draftPickTxnTime = {}, signTxnTime = {}, rightsHolder = {};
      for (const t of allTxns) {
        if (t.type === 'pick') {
          const s = t.details?.player;
          if (s) draftPickTxnTime[s] = t.created_at;
        }
        if (t.type === 'sign') {
          const s = t.details?.player;
          if (s && !signTxnTime[s]) signTxnTime[s] = t.created_at;
        }
      }
      for (const t of [...allTxns].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
        if (t.type === 'trade') {
          for (const transfer of t.details?.transfers || []) {
            for (const asset of transfer.assets || []) {
              const s = asset.type === 'player' && asset.slug;
              if (s && draftPickTxnTime[s]) {
                const afterPick = t.created_at > draftPickTxnTime[s];
                const beforeSign = !signTxnTime[s] || t.created_at < signTxnTime[s];
                if (afterPick && beforeSign) rightsHolder[s] = transfer.to_team;
              }
            }
          }
        }
      }

      // Career totals per drafted player, keyed by slug.
      const careerBySlug = {};
      for (const row of allSeasons) {
        const s = (row.SLUG || '').trim();
        if (!s) continue;
        const c = careerBySlug[s] || (careerBySlug[s] = { G: 0, PTS: 0, REB: 0, AST: 0, GMSC: 0, name: row.PLAYER });
        c.G    += parseInt(row.G) || 0;
        c.PTS  += parseFloat(row.PTS)  || 0;
        c.REB  += parseFloat(row.REB)  || 0;
        c.AST  += parseFloat(row.AST)  || 0;
        c.GMSC += parseFloat(row.GMSC) || 0;
      }

      const makeDraftRow = (slug, bio) => {
        const c = careerBySlug[slug] || { G: 0, PTS: 0, REB: 0, AST: 0, GMSC: 0, name: '' };
        const round = parseInt(bio.draft_round) || 0;
        const pick  = bio.draft_pick != null && bio.draft_pick !== '' ? parseInt(bio.draft_pick) : null;
        const draftTeam = (bio.draft_team || '').toUpperCase();
        return {
          SLUG:        slug,
          PLAYER:      bio.name || c.name || slug,
          YEAR:        parseInt(bio.draft_year) || 0,
          ROUND:       round,
          PICK:        pick ?? 0,
          PICK_LABEL:  `R${round || '?'} · #${pick ?? '?'}`,
          // RIGHTS_TO: rights traded away from this team to another
          // RIGHTS_FROM: rights acquired by this team (drafted by another team)
          RIGHTS_TO:   (draftTeam === abbr && rightsHolder[slug]) ? rightsHolder[slug] : null,
          RIGHTS_FROM: (draftTeam !== abbr) ? draftTeam : null,
          GP:          c.G,
          GMSC_TOT:    Math.round(c.GMSC * 10) / 10,
          PPG:         c.G ? Math.round(c.PTS / c.G * 10) / 10 : 0,
          RPG:         c.G ? Math.round(c.REB / c.G * 10) / 10 : 0,
          APG:         c.G ? Math.round(c.AST / c.G * 10) / 10 : 0,
        };
      };

      const draftedRows = Object.entries(biosData)
        .filter(([slug, bio]) => {
          const draftTeam = (bio.draft_team || '').toUpperCase();
          // Players this team drafted, plus players whose rights were acquired by this team
          return draftTeam === abbr || (rightsHolder[slug] || '').toUpperCase() === abbr;
        })
        .map(([slug, bio]) => makeDraftRow(slug, bio));
      draftedRows.sort((a, b) => b.YEAR - a.YEAR || a.PICK - b.PICK);   // newest draft first

      const DRAFTED_COLS = [
        { key: 'PLAYER',    label: 'Player',  cls: '',            sortField: 'PLAYER',    defaultDir:  1 },
        { key: 'YEAR',      label: 'Year',    cls: 'right',       sortField: 'YEAR',      defaultDir: -1 },
        { key: 'PICK_LABEL',label: 'Pick',    cls: 'right muted', sortField: 'PICK',      defaultDir:  1 },
        { key: 'RIGHTS_TO', label: 'Rights',  cls: '',            sortField: 'RIGHTS_TO', defaultDir:  1 },
        { key: 'GP',        label: 'G',       cls: 'right',       sortField: 'GP',        defaultDir: -1 },
        { key: 'GMSC_TOT',  label: 'GMSC',    cls: 'right',       sortField: 'GMSC_TOT',  defaultDir: -1 },
        { key: 'PPG',       label: 'PTS',     cls: 'right',       sortField: 'PPG',       defaultDir: -1 },
        { key: 'RPG',       label: 'REB',     cls: 'right',       sortField: 'RPG',       defaultDir: -1 },
        { key: 'APG',       label: 'AST',     cls: 'right',       sortField: 'APG',       defaultDir: -1 },
      ];
      const renderDraftedCell = (td, col, row) => {
        if (col.key === 'PLAYER') {
          playerNameCell(td, row.SLUG, row.PLAYER);
        } else if (col.key === 'RIGHTS_TO') {
          // Words and a logo, not an arrow: "Traded to DEN", "From DEN".
          const t = row.RIGHTS_TO || row.RIGHTS_FROM;
          if (t) {
            const span = document.createElement('span');
            span.className = 'draft-rights';
            span.innerHTML = `${row.RIGHTS_TO ? 'Traded to' : 'From'} <img src="/logos/sm/logo-${t.toLowerCase()}.webp" alt="" onerror="this.style.visibility='hidden'"><b>${t}</b>`;
            attachTooltip(span, row.RIGHTS_TO ? 'Draft rights traded away' : 'Draft rights acquired from another team');
            td.appendChild(span);
          } else {
            td.textContent = '—';
          }
        } else if (['GMSC_TOT', 'PPG', 'RPG', 'APG'].includes(col.key)) {
          // A pick who never played shows dashes, not a row of zeros.
          td.textContent = row.GP ? fmt1(row[col.key]) : '—';
        } else {
          td.textContent = row[col.key] || (col.key === 'GP' ? '0' : '—');
        }
      };
      if (draftedRows.length) {
        draftedWrap.appendChild(buildTable(DRAFTED_COLS, draftedRows, 'YEAR', -1, renderDraftedCell));
      } else {
        draftedWrap.innerHTML = '<div class="status">No draft history found.</div>';
      }
    }
  });

  // Historical Rosters tab
  {
    const histWrap     = document.getElementById('hist-roster-wrap');
    const histControls = document.getElementById('hist-controls');
    const availableSeasons = [...new Set(allSeasons.filter(r => r.TEAM === abbr).map(r => r.SEASON))]
      .sort((a, b) => b.localeCompare(a));
    if (availableSeasons.length) {
      const sel = document.createElement('select');
      availableSeasons.forEach(s => {
        const o = document.createElement('option');
        o.value = s; o.textContent = s;
        sel.appendChild(o);
      });
      histControls.appendChild(sel);
      const renderHistSeason = season => {
        histWrap.innerHTML = '';
        const t = buildHistoricalRoster(allSeasons, abbr, season);
        if (t) {
          const wrap = document.createElement('div');
          wrap.className = 'ui-table-wrap table-wrap';
          wrap.appendChild(t);
          histWrap.appendChild(wrap);
        } else {
          histWrap.innerHTML = '<div class="status">No stats found for this season.</div>';
        }
      };
      sel.addEventListener('change', () => renderHistSeason(sel.value));
      renderHistSeason(availableSeasons[0]);
    } else {
      const histWrap = document.getElementById('hist-roster-wrap');
      histWrap.innerHTML = '<div class="status">No historical data available.</div>';
    }
  }

  const capEditWrap = document.getElementById('cap-edit-wrap');

  if (rr.status === 'fulfilled') {
    rosterWrap.innerHTML = '';
    const rosterRows = currentRosterRowsParsed;
    const rosterHeaders = parseLine(rr.value.trim().split('\n')[0]);

    // Overview / Contracts / Stats / Ratings mode switch. `liveRosterRows` tracks the
    // freshest row set (updated after a contracts-mode save) so switching
    // modes afterwards doesn't fall back to stale data. Overview (the depth
    // chart) is the default view; it must match the .active mode-tab above.
    let rosterMode = 'depth';
    let liveRosterRows = rosterRows;
    // Per-player move menu, only for a viewer who actually has a move available.
    // Offered on both roster views: Overview is the default tab, so gating it to
    // Contracts alone made the feature invisible to the owners it exists for.
    // Stats and Ratings are analytical views where an actions column is noise.
    const moveActions = makeRosterMoveActions(abbr, biosData, myBlockEntries, poextEligible);
    const MOVE_MODES = ['depth', 'contracts'];
    const renderRoster = rowsForDisplay => buildRosterTable(
      rowsForDisplay, biosData, capLevels, currentOvr, deadCapRows, seasonStates, attributesData, rosterMode, latestSeasonBySlug,
      MOVE_MODES.includes(rosterMode) ? moveActions : null,
      rotation, injuriesBySlug,
    );
    function rerenderRosterWrap() {
      rosterWrap.innerHTML = '';
      const t = renderRoster(liveRosterRows);
      if (t) rosterWrap.appendChild(t);
      else rosterWrap.innerHTML = '<div class="status">Couldn’t load the roster. Refresh to try again.</div>';
    }

    const t = renderRoster(rosterRows);
    if (t) rosterWrap.appendChild(t);
    else rosterWrap.innerHTML = '<div class="status">Couldn’t load the roster. Refresh to try again.</div>';

    const modeTabsEl = document.getElementById('roster-mode-tabs');
    if (modeTabsEl) {
      modeTabsEl.querySelectorAll('.mode-tab').forEach(btn => {
        btn.addEventListener('click', () => {
          // Switching modes mid-edit would silently discard unsaved changes.
          if (rosterWrap.querySelector('.roster-edit-toolbar')) return;
          if (btn.classList.contains('active')) return;
          modeTabsEl.querySelectorAll('.mode-tab').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          rosterMode = btn.dataset.mode;
          rerenderRosterWrap();
        });
      });
    }

    // Hard cap banner + exceptions section. Apron-level (NTMLE/TMLE) comparisons
    // exclude pure free-agent cap holds (UFA/RFA) — rulebook § 1.3/1.4 — while
    // Room Exception eligibility stays Cap-based and still counts them (§ 3.2).
    // Mirror both figures from the backend's _compute_team_salary(_ex_holds).
    const curYr = currentSeasonYr();
    const { teamSalaryFull, teamSalaryExHolds } = computeCapSummary(rosterRows, deadCapRows, biosData, capLevels, curYr);
    renderCapHealth({
      rosterRows, biosData, capLevels, season: curYr, teamState,
      teamSalaryFull, teamSalaryExHolds,
      erc: computeEmptyRosterCharge(rosterRows, biosData, capLevels, curYr),
    });
    renderExceptionsSection(teamState, capLevels, teamSalaryFull, teamSalaryExHolds, curYr);
    renderTradeExceptionsSection(tradeExceptions);

    setupWhatIfMode(rosterRows, biosData, capLevels, currentOvr, deadCapRows, seasonStates, attributesData, latestSeasonBySlug, teamState);

    setupEditable('roster-title', 'roster-wrap', rosterHeaders, rosterRows, `/roster/${abbr}`, rows => {
      liveRosterRows = rows;
      return renderRoster(rows);
    }, rosterCellConfig(rosterHeaders, biosData));
    coachingTab.record = coachingRecord;
    setupTeamSettingsTab('team-settings-wrap', rosterRows, biosData, attributesData, currentOvr);
    setupCoachingSettingsTab('coaching-settings-wrap', biosData);
    if (canViewCoachingSettings(abbr)) {
      setupStreamerNote();
      setupCoachingHistory(biosData);
    }

    setupDeadCapEditable(
      document.getElementById('dead-cap-edit-wrap'),
      deadCapRows, biosData, currentSeasonYr(),
      newRows => {
        deadCapRows.length = 0;
        newRows.forEach(r => deadCapRows.push(r));
        rerenderRosterWrap();
      }
    );

    // Cap numbers edit button (rosters role)
    const token = localStorage.getItem('nbn_token');
    if (canEditRosters()) {
      const season = currentSeasonYr();
      const editCapBtn = document.createElement('button');
      editCapBtn.className = 'edit-toggle-btn';
      editCapBtn.style.cssText = 'margin-top:0.75rem;font-size:var(--text-xs);padding:0.15rem 0.45rem';
      editCapBtn.textContent = 'Edit Team State';
      capEditWrap.appendChild(editCapBtn);

      let capFormEl = null;
      editCapBtn.addEventListener('click', () => {
        if (capFormEl) { capFormEl.remove(); capFormEl = null; editCapBtn.textContent = 'Edit Team State'; return; }
        capFormEl = document.createElement('div');
        capFormEl.className = 'cap-edit-form';

        const curState = teamState || {};

        // ── Per-season hard cap controls ──────────────────────────────────────
        // Seasons displayed in the roster table: any salary season >= current.
        const capSeasonSet = new Set([season]);
        rosterRows.forEach(r => {
          const bio = biosData[r.SLUG] || {};
          Object.keys(bio.salaries || {}).forEach(k => {
            if (/^\d{2}-\d{2}$/.test(k) && k >= season) capSeasonSet.add(k);
          });
        });
        deadCapRows.forEach(r => Object.keys(r).forEach(k => {
          if (/^\d{2}-\d{2}$/.test(k) && k >= season) capSeasonSet.add(k);
        }));
        const capSeasons = [...capSeasonSet].sort();

        const hcBlock = document.createElement('div');
        hcBlock.style.cssText = 'display:flex;flex-direction:column;gap:0.35rem;width:100%';
        const hcTitle = document.createElement('div');
        hcTitle.textContent = 'Hard Cap (per season)';
        hcTitle.style.cssText = 'font-size:var(--text-xs);color:var(--text-muted);font-weight:600';
        hcBlock.appendChild(hcTitle);

        // season → { sel, reason } controls, for diffing on save
        const hcControls = {};
        capSeasons.forEach(s => {
          const st = seasonStates[s] || {};
          const row = document.createElement('div');
          row.style.cssText = 'display:flex;gap:0.4rem;align-items:center';
          const lbl = document.createElement('span');
          lbl.textContent = s;
          lbl.style.cssText = 'font-size:var(--text-xs);color:var(--text-muted);width:3.2rem';
          const sel = document.createElement('select');
          [['', 'None'], ['first_apron', 'First Apron'], ['second_apron', 'Second Apron']].forEach(([v, l]) => {
            const o = document.createElement('option');
            o.value = v; o.textContent = l;
            if (v === (st.hard_cap || '')) o.selected = true;
            sel.appendChild(o);
          });
          const reason = document.createElement('input');
          reason.type = 'text'; reason.placeholder = 'reason';
          reason.value = st.hard_cap_reason || '';
          reason.style.width = '12rem';
          row.appendChild(lbl); row.appendChild(sel); row.appendChild(reason);
          hcBlock.appendChild(row);
          hcControls[s] = { sel, reason };
        });
        capFormEl.appendChild(hcBlock);

        const fMleTypeLbl = document.createElement('label');
        fMleTypeLbl.textContent = 'MLE Type';
        const fMleType = document.createElement('select');
        const curMleType = curState.mle_type === 'room_exception' ? 'room' : curState.mle_type;
        [['', 'Auto (calculated)'], ['room', 'Room Exception'], ['ntmle', 'Non-Taxpayer MLE'], ['tmle', 'Taxpayer MLE']].forEach(([v, l]) => {
          const o = document.createElement('option');
          o.value = v; o.textContent = l;
          if (v === (curMleType || '')) o.selected = true;
          fMleType.appendChild(o);
        });
        fMleTypeLbl.appendChild(fMleType);
        capFormEl.appendChild(fMleTypeLbl);

        const fMleUsedLbl = document.createElement('label');
        fMleUsedLbl.textContent = 'MLE Used ($)';
        const fMleUsed = document.createElement('input');
        fMleUsed.type = 'number'; fMleUsed.placeholder = '0';
        fMleUsed.value = curState.mle_used || 0;
        fMleUsedLbl.appendChild(fMleUsed);
        capFormEl.appendChild(fMleUsedLbl);

        const fBaeUsedLbl = document.createElement('label');
        fBaeUsedLbl.style.cssText = 'flex-direction:row;align-items:center;gap:0.4rem;cursor:pointer';
        const fBaeUsed = document.createElement('input');
        fBaeUsed.type = 'checkbox'; fBaeUsed.checked = !!curState.bae_used;
        fBaeUsedLbl.appendChild(fBaeUsed);
        fBaeUsedLbl.appendChild(document.createTextNode('BAE Used'));
        capFormEl.appendChild(fBaeUsedLbl);

        const saveBtn = document.createElement('button');
        saveBtn.className = 'edit-btn edit-btn-primary';
        saveBtn.textContent = 'Save';
        saveBtn.style.cssText = 'align-self:flex-end;margin-top:0.6rem';
        const statusEl = document.createElement('span');
        statusEl.style.cssText = 'font-size:var(--text-xs);color:var(--danger);align-self:flex-end';
        capFormEl.appendChild(saveBtn);
        capFormEl.appendChild(statusEl);

        saveBtn.addEventListener('click', async () => {
          saveBtn.disabled = true; statusEl.textContent = 'Saving…';

          // One PUT per season that needs writing. Each season's MLE/BAE state is
          // preserved from its existing slot; only the current season's MLE/BAE
          // fields are editable here.
          const puts = [];
          capSeasons.forEach(s => {
            const st = seasonStates[s] || {};
            const newCap = hcControls[s].sel.value || null;
            const newReason = hcControls[s].reason.value.trim();
            const isCur = s === season;
            const capChanged = (st.hard_cap || null) !== newCap || (st.hard_cap_reason || '') !== newReason;
            if (!isCur && !capChanged) return;  // nothing to write for this season
            puts.push({
              season: s,
              body: {
                hard_cap: newCap,
                hard_cap_reason: newReason,
                mle_type: isCur ? (fMleType.value || null) : (st.mle_type || null),
                mle_used: isCur ? (+fMleUsed.value || 0) : (st.mle_used || 0),
                bae_used: isCur ? fBaeUsed.checked : !!st.bae_used,
              },
            });
          });

          try {
            for (const { season: s, body } of puts) {
              const resp = await fetch(`/api/team-state/${abbr}?season=${encodeURIComponent(s)}`, {
                method: 'PUT',
                headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
              });
              if (resp.status === 403) { statusEl.textContent = 'Not authorized.'; saveBtn.disabled = false; return; }
              if (!resp.ok) throw new Error(`Save failed for ${s}.`);
            }
            location.reload();
          } catch (e) {
            statusEl.textContent = e.message; saveBtn.disabled = false;
          }
        });

        editCapBtn.after(capFormEl);
        editCapBtn.textContent = 'Cancel';
      });
    }
  } else {
    rosterWrap.innerHTML = '<div class="status">Failed to load roster data.</div>';
  }

  if (pkr.status === 'fulfilled') {
    picksWrap.innerHTML = '';
    const allPicks = allpkr.status === 'fulfilled' ? allpkr.value : [];
    const t = buildPicksTable(pkr.value, abbr, allPicks);
    if (t) picksWrap.appendChild(t);
    else picksWrap.innerHTML = '<div class="status">No picks on file.</div>';
    setupPicksEditable('picks-title', picksWrap, pkr.value, abbr, biosData, allPicks);
  } else {
    picksWrap.innerHTML = '<div class="status">Failed to load picks data.</div>';
  }

  // Championship banners, then conference-title banners, each oldest first,
  // from Season History's PLAYOFF_RESULT. A Finals loss is still a
  // conference title; the conference is the one in that season's SEED.
  const fullSeason = s => `20${s.slice(0, 2)}–${s.slice(3, 5)}`;
  const champBanners = seasonRows
    .filter(r => r.PLAYOFF_RESULT === 'Champion' || r.PLAYOFF_RESULT === 'Runner-Up')
    .sort((a, b) => a.SEASON.localeCompare(b.SEASON));
  if (champBanners.length) {
    document.getElementById('retired-section').style.display = '';
    const el = document.getElementById('champ-banners');
    champBanners.sort((a, b) => (b.PLAYOFF_RESULT === 'Champion') - (a.PLAYOFF_RESULT === 'Champion'));
    el.innerHTML = champBanners.map(r => {
      const title = r.PLAYOFF_RESULT === 'Champion';
      const conf = String(r.SEED || '').startsWith('East') ? 'Eastern' : 'Western';
      return `<div class="champ-banner${title ? ' is-title' : ''}" title="${r.SEASON}: ${r.W}–${r.L}, ${title ? 'won the Finals' : 'lost the Finals'}">
        <span class="champ-banner-logo"><img src="/logos/sm/logo-${slug}.webp" alt=""></span>
        <span class="champ-banner-what">${title ? 'NBN Champions' : `${conf} Conference Champions`}</span>
        <span class="champ-banner-year">${fullSeason(r.SEASON)}</span>
      </div>`;
    }).join('');
  }

  const retired = RETIRED_JERSEYS[abbr];
  if (retired?.length) {
    document.getElementById('retired-section').style.display = '';
    const bannersEl = document.getElementById('retired-banners');
    retired.forEach(({ no, player, date }) => {
      const banner = document.createElement('div');
      banner.className = 'retired-banner';
      const [y, m, d] = date.split('-');
      banner.innerHTML = `
        <span class="retired-no">${no}</span>
        <span class="retired-name">${player}</span>
        <span class="retired-date">Ret. ${y}</span>
      `;
      bannersEl.appendChild(banner);
    });
  }
})();

// The Front Office Ledger's line on this franchise (Franchise tab). Flavor,
// from data/franchise-finances.csv; the full books are /finances. Fetched on
// its own so a missing file costs the page nothing, and only once the tab opens.
whenTabShown('franchise', function renderFrontOffice() {
  const money = v => {
    const a = Math.abs(v), sign = v < 0 ? '-' : '';
    return a >= 1e9 ? `${sign}NB¥${(a / 1e9).toFixed(2)}B` : `${sign}NB¥${Math.round(a / 1e6)}M`;
  };
  const signed = v => `<span class="${v >= 0 ? 'fo-up' : 'fo-down'}">${v >= 0 ? '+' : ''}${money(v)}</span>`;
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  fetch('/data/franchise-finances.csv')
    .then(r => r.ok ? r.text() : Promise.reject())
    .then(text => {
      const rows = parseCSV(text);
      const seasons = [...new Set(rows.map(r => r.SEASON))].sort();
      const latest = seasons[seasons.length - 1];
      const mine = s => rows.find(r => r.SEASON === s && r.TEAM === abbr);
      const now = mine(latest);
      if (!now) return;
      const rank = rows.filter(r => r.SEASON === latest).sort((a, b) => b.VALUE - a.VALUE).findIndex(r => r.TEAM === abbr) + 1;
      const done = [...seasons].reverse().find(s => mine(s)?.IN_PROGRESS === 'FALSE');
      const last = done && mine(done);
      const profit = [...seasons].reverse().map(mine).find(r => r && r.PROFIT && r.PROFIT !== 'NA');
      const item = (label, body, sub) => `<div class="fo-item"><span class="fo-label">${label}</span>${body}${sub ? `<span class="fo-sub">${sub}</span>` : ''}</div>`;
      document.getElementById('frontoffice-wrap').innerHTML = [
        item('Franchise value', `<span class="ui-statline"><b>${money(+now.VALUE)}</b></span>`, `#${rank} of 30 · ${signed(+now.VALUE_CHANGE)} this season`),
        last ? item(`${done} crowds`, `<span class="ui-statline"><b>${(+last.AVG_ATTENDANCE).toLocaleString()}</b><small>a night</small></span>`, `${last.SELLOUTS} sellouts`) : '',
        profit ? item(`${profit.SEASON} profit`, `<span class="ui-statline"><b>${signed(+profit.PROFIT)}</b></span>`, profit.IN_PROGRESS === 'TRUE' ? 'projected' : '') : '',
        now.JERSEY_PATCH && now.JERSEY_PATCH !== 'NA' ? item('Jersey patch', `<span class="fo-patch">${esc(now.JERSEY_PATCH)}</span>`) : '',
        '<div class="fo-item" id="fo-arena" hidden></div>',
      ].join('');
      document.getElementById('frontoffice-section').style.display = '';
      // Arena naming rights: bought with NB¥ by any member (GET /api/arenas/{team}).
      fetch(`/api/arenas/${abbr}`).then(r => r.ok ? r.json() : Promise.reject()).then(a => {
        const el = document.getElementById('fo-arena');
        if (!el || !a.name) return;
        el.innerHTML = `<span class="fo-label">Arena</span><a class="fo-patch" href="/finances/?team=${abbr}#arenas">${esc(a.name)}</a>`
          + `<span class="fo-sub">${a.by ? `named by ${esc(a.by)} · ` : ''}NB¥${a.to_beat.toLocaleString()} to rename</span>`;
        el.hidden = false;
      }).catch(() => {});
    })
    .catch(() => {});
});
