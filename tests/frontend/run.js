#!/usr/bin/env node
'use strict';

// Frontend smoke tests — "does the page actually render?"
//
// build/smoke_test.py guards the *data contract*: that the columns a page reads
// still exist in the CSVs the build writes. Nothing checked that a page renders,
// which is a whole class of breakage it cannot see — a JS error in an inline
// boot, a fetch that 404s, a table that comes up empty because a selector moved.
// The API side has 47 test suites; the 114 pages had none.
//
// Each page gets four questions, and they are deliberately cheap:
//
//   1. Does it answer 200?
//   2. Did any script throw?
//   3. Did every same-origin request it made succeed?
//   4. Did the thing the page exists to show actually appear?
//
// (4) is what stops this from being a liveness check. A page that 200s with an
// empty table is broken, and only an assertion about content catches it.
//
// ── Why this runs against a URL and not a local server ──
//
// It cannot use `python3 -m http.server`. This repo contains no data files —
// the CSVs live in /var/lib/nothing-but-stats and are served by nginx from the
// `public/` view — so a static server rooted at the repo 404s every fetch a
// page makes. It also cannot proxy /api. The target is therefore a real vhost,
// `https://nbn.today` by default. Every request made here is a GET of a public
// page; nothing signs in and nothing writes.
//
// Set NBN_BASE to point elsewhere (dev.nbn.today needs its basic-auth
// credentials, which is why it is not the default).
//
// ── Why it is not in the pre-commit hook ──
//
// It launches a browser and loads ~14 pages over the network. That is tens of
// seconds and a hard dependency on the site being up and on `npm ci` having
// been run — none of which belongs between a commit and its author. The hook
// keeps build/smoke_test.py; this is run by hand, or by anything periodic that
// wants it.
//
//   npm ci && node run.js               # all pages
//   node run.js --only teams            # just the ones whose path matches
//   NBN_BASE=https://dev.nbn.today node run.js

const puppeteer = require('puppeteer-core');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { freshProfileDir } = require('./chrome-profile');

const BASE = process.env.NBN_BASE || 'https://nbn.today';
const NAV_TIMEOUT = 45000;
// Pages settle their tables after the CSV fetch resolves; networkidle2 gets us
// most of the way and this covers the render that follows it.
const SETTLE_MS = 1500;
const SELECTOR_WAIT_MS = 10000;

// One row per page. `min` is a floor, not an exact count — these assertions
// should survive the league playing more games, not need editing every season.
const PAGES = [
  { path: '/standings/',              selector: 'table tbody tr',  min: 30, what: 'a row per team' },
  { path: '/owners/',                 selector: 'table tbody tr',  min: 20, what: 'a row per owner' },
  { path: '/players/',                selector: 'table tbody tr',  min: 500, what: 'the player index' },
  { path: '/players/?p=curry-stephen', selector: 'table tbody tr', min: 5,  what: 'a profile with season rows' },
  { path: '/players/injuries/?p=wagner-franz', selector: 'tr.stint', min: 1, what: 'a player\'s injury log' },
  { path: '/players/ratings/?p=curry-stephen', selector: '.attr-categories-grid', min: 1, what: 'a player\'s 2K ratings' },
  { path: '/players/contract/?p=curry-stephen', selector: '.salary-table tbody tr', min: 2, what: 'a player\'s salary by season' },
  { path: '/players/history/?p=curry-stephen', selector: '.txn-history-table tbody tr', min: 3, what: 'a player\'s history' },
  { path: '/teams/UTA/',              selector: 'table tbody tr',  min: 10, what: 'roster, picks and history tables' },
  // The Cap Health card is built from an API call and a rules module loaded
  // separately from team.js, so a page that renders its tables fine can still
  // come up with no card at all.
  { path: '/teams/UTA/',              selector: '#cap-health-section .ch-row', min: 5, what: 'the cap health standing rows' },
  // The season-first top (renderSeasonTop) is one /api/home/team call: the
  // hero record, the form/standings/leaders/fives grid and the starter cards.
  { path: '/teams/UTA/#cap',          selector: '.cc svg path',   min: 1, what: 'the salary-by-day chart' },
  { path: '/teams/UTA/',              selector: '#season-grid .tn-card', min: 4, what: 'the season grid (form, standings, leaders, fives)' },
  // One card per *filled* slot. A saved rotation can name a player who has since
  // left the team, and the page rightly draws no card for him, so a fixed 5 went
  // red on a trade. The lineup the page was given says how many to expect.
  { path: '/teams/UTA/',              selector: '#starter-cards .tn-pc', min: () => filledStarters('UTA'), what: 'a card per filled starting slot' },
  { path: '/h2h/',                    selector: 'table tbody tr',  min: 30, what: 'the head-to-head matrix' },
  { path: '/hof/',                    selector: 'table tbody tr',  min: 100, what: 'the HOF board' },
  { path: '/stats/highs/',            selector: 'table tbody tr',  min: 50, what: 'single-game points highs' },
  { path: '/stats/highs/?stat=TD&type=po&team=DEN', selector: 'table tbody tr', min: 1, what: 'a filtered feat board' },
  { path: '/stats/team-records/',     selector: 'table tbody tr',  min: 50, what: 'most points by a team' },
  { path: '/stats/team-records/?rec=best&team=BOS', selector: 'table tbody tr', min: 5, what: 'one franchise\'s best seasons' },
  { path: '/stats/team-records/?rec=peak',  selector: 'table tbody tr', min: 25, what: 'each franchise at its peak value' },
  { path: '/stats/team-records/?rec=fall',  selector: 'table tbody tr', min: 10, what: 'each franchise\'s biggest fall from a peak' },
  { path: '/stats/stream-sim/',       selector: '#t-metrics tbody tr', min: 50, what: 'streamed vs simmed comparison' },
  { path: '/stats/totals/',           selector: 'table tbody tr',  min: 50, what: 'career points leaders' },
  { path: '/stats/totals/?stat=AST&type=po&per=pg', selector: 'table tbody tr', min: 20, what: 'a filtered career board' },
  { path: '/season-summary/',         selector: '.ss-season',      min: 5,  what: 'a card per season' },
  { path: '/nbntv-classics/',         selector: '.classic-entry',  min: 10, what: 'the classics list' },
  { path: '/nbntv-classics/#series',  selector: '.sr-card .mg-g',  min: 40, what: 'the series list with its margin bars' },
  { path: '/nbntv-classics/?game=2021-06-20_curry-stephen&team=GSW', selector: '.dt-table tbody tr', min: 12, what: 'a performance with both box scores' },
  { path: '/nbntv-classics/?series=24-25_ATL_BKN', selector: '.dt-table tbody tr', min: 14, what: 'a series with its games and leaders' },
  { path: '/nbntv-classics/#runs',    selector: '.classic-entry',  min: 10, what: 'the playoff runs list' },
  { path: '/nbntv-classics/?run=25-26_durant-kevin', selector: '.dt-table tbody tr', min: 7, what: 'a player\'s postseason with his team' },
  { path: '/finances/',              selector: '#tbody tr.row',   min: 30, what: 'a share price per franchise (Market tab)' },
  { path: '/finances/?team=PHX#books', selector: '#ledger tbody tr', min: 10, what: 'one team\'s books' },
  { path: '/trade/#market',           selector: '.th-table tbody tr', min: 5, what: 'the trade hub market' },
  { path: '/trade/?teams=BOS,LAL',    selector: '.tb-row',         min: 20, what: 'two teams\' players and picks in the trade builder' },
  { path: '/draft/',                  selector: 'table tbody tr',  min: 30, what: 'draft history' },
  { path: '/lottery/',                selector: '#odds tbody tr', min: 16, what: 'the lottery odds' },
  { path: '/lottery/',                selector: '#order tbody tr', min: 30, what: 'the first-round order' },
  { path: '/boxscores/',              selector: 'table tbody tr',  min: 5,  what: 'recent box scores' },
  // The sidebar is drawn by nav.js, which team.js injects late — the second
  // row is the one that catches nav.js running before its page list exists.
  // This run is signed out, so the six Committees links are not counted.
  { path: '/rulebook/',               selector: '.sidebar .sb-link', min: 24, what: 'the site sidebar' },
  { path: '/teams/UTA/',              selector: '.sidebar .sb-teams-btn.holds-active', min: 1, what: 'the sidebar, with Teams highlighted' },
  { path: '/boxscores/?date=2026-10-20&game=BOS-DET', selector: '.game.focus.open', min: 1, what: 'a linked game, opened' },
  { path: '/teams/BOS/#schedule',     selector: '.sched-table tr', min: 80, what: 'the team schedule' },
  // The game list, which lives on /calendar — /schedule is a 38-line redirect
  // stub with no games in it, and this row went on asserting against the old
  // page for however long after the move. It only surfaced now because this
  // suite is run by hand and nothing had run it since.
  //
  // `.sched-schd-game` is a *scheduled fixture*, not a played one
  // (`.sched-game`): the played rows legitimately empty out in the offseason,
  // and this should outlive a season the way the old scope=all row was meant
  // to. The whole season's schedule is on file, so this stays populated.
  { path: '/calendar/',               selector: '.sched-schd-game', min: 20, what: 'scheduled games' },
  // A fixed, already-played game, so the row never depends on this season's
  // schedule. Checks the head-to-head, the section every game has.
  { path: '/preview/?away=ORL&home=PHX&date=2026-06-18', selector: '.pv-h2h dd', min: 3, what: 'the game preview head-to-head' },
  { path: '/cap-summary/',            selector: 'table tbody tr',  min: 30, what: 'a row per team' },
  { path: '/teams/rosters/#bos',      selector: '.lr-table tbody tr', min: 10, what: "a team's roster and contracts" },
  { path: '/teams/rosters/#payrolls', selector: '.lr-pay a',      min: 30, what: 'a payroll bar per team' },
  { path: '/teams/rosters/#okc-picks', selector: '.lr-tok',        min: 5,  what: "a team's draft picks" },
  { path: '/committees/',             selector: '.cmte',           min: 4,  what: 'a card per committee' },
  // Hub pages draw their cards from NAV_SECTIONS (hub.js); gated cards don't count.
  { path: '/office/',                 selector: '.ui-hub-card:not([hidden])', min: 7, what: 'a card per League Office page' },
  { path: '/glossary/',               selector: 'dt[id]', min: 35, what: 'the cap terms' },
  { path: '/teams/WAS/',              selector: '.ch-row-label .ui-term', min: 4, what: 'definitions on the Cap Health labels' },
  { path: '/about/',                  selector: '.ui-hub-card:not([hidden])', min: 2, what: 'a card per About page' },
  { path: '/media/',                  selector: '.ui-hub-card:not([hidden])', min: 4, what: 'a card per Media page' },
  { path: '/games/',                  selector: '.ui-hub-card:not([hidden])', min: 4, what: 'a card per game' },
  { path: '/committees/rosters/',      selector: '#comp-body tr',   min: 30, what: 'a row per team on the Compliance tab' },
  // A published power-rankings edition, by id — the only stable way to reach
  // one, since /news/ lists whatever is newest. Editions are never deleted.
  { path: '/news/view/?id=ee63b136-b6aa-4408-af8a-a5c3dbcbb93f',
                                      selector: '.rank-row',       min: 30, what: 'the power-rankings table' },
  // The homepage, signed out — which is all this harness can see, since it
  // holds no token. That still covers the dashboard's public band: the slate,
  // the transaction feed and the newsstand all render from `.dash-feed-item`,
  // and a band that silently stopped fetching would come up at zero.
  { path: '/',                        selector: '.dash-feed-row',  min: 5,  what: 'the merged league feed' },
  // The page list that used to sit below the dashboard is the site sidebar
  // now; the homepage is the one place every row of it must be reachable from.
  { path: '/',                        selector: '#visitor-intro:not([hidden]) .ui-btn', min: 2, what: 'the welcome for a signed-out visitor: Join and Watch' },
  { path: '/',                        selector: '.sidebar .sb-row', min: 25, what: 'the site sidebar (hub sections fold League Office, About, Media and Games into one row each)' },
  // The rankings strip resolves the newest published edition across every
  // series and then fetches it — two chained calls, so it fails in ways the
  // single-fetch cards cannot. Five, not 30: this is the top of the standing.
  { path: '/',                        selector: '.dash-rank-team', min: 5,  what: 'the power-rankings top five' },
  { path: '/',                        selector: '#dash-hero .hero-line, #dash-hero .th-poster', min: 1, what: 'the headline: the Tonight graphic, or its plain fallback' },

  // ── The rest of the public site ────────────────────────────────────────────
  //
  // Added 2026-09-19, taking the suite from 18 pages to 43 (22 rows to 47 —
  // a few pages carry more than one assertion). Every `min` below
  // was read off a real render and then set well under it, because a floor that
  // sits at today's count is a test that fails the next time the league does
  // something ordinary.
  //
  // `min` is chosen to survive the league *growing*, and where a count can
  // legitimately shrink the row says so.
  { path: '/teams/',                  selector: '.team-link',      min: 30, what: 'the 30 team links' },
  { path: '/champions/',              selector: 'table tbody tr',  min: 15, what: 'a row per title' },
  { path: '/members/',                selector: '.member-name',    min: 40, what: 'the member directory' },
  { path: '/roles/',                  selector: '.role-card',      min: 8,  what: 'a card per role' },
  { path: '/memos/',                  selector: '.memo-item',      min: 1,  what: 'a card per memo' },
  { path: '/rulebook/',               selector: '.doc-section',    min: 35, what: 'the numbered sections' },
  // The 🔒 badges are generated from nbn-api's validators
  // (build/check_rulebook_badges.py). smoke_test.py already fails when the HTML
  // disagrees with the manifest; this catches the other half — the page
  // rendering with no badges at all.
  { path: '/rulebook/',               selector: '.badge-enforced', min: 25, what: 'the system-enforced badges' },
  { path: '/changelog/',              selector: '.entry',          min: 100, what: 'release entries' },
  { path: '/cap-settings/',           selector: '.season-card',    min: 3,  what: 'a card per season on file' },
  { path: '/bet/',                    selector: '.act-title', min: 3, what: "the Action view's three sections" },
  { path: '/bet/#pickem',             selector: '.pk-bar', min: 1, what: "the Pick'em tab" },
  { path: '/cap-settings/#rookie-scale', selector: '#years table tbody tr', min: 30, what: 'the § 7.1 scale' },
  { path: '/stats/seasons/',          selector: 'table tbody tr',  min: 100, what: 'per-season player lines' },
  { path: '/stats/team-records/',     selector: '.ui-leader',       min: 15, what: 'a top-5 card per team record' },
  { path: '/stats/highs/',            selector: '.ui-leader',       min: 25, what: 'a top-5 card per category and feat' },
  { path: '/stats/totals/',           selector: '.ui-leader',       min: 15, what: 'a top-5 card per category' },
  { path: '/donations/',              selector: 'table tbody tr',  min: 10, what: 'the donations list' },
  { path: '/draft/guide/',            selector: '.step',           min: 8,  what: 'the walkthrough steps' },
  { path: '/frivolities/',            selector: '.team-card',      min: 30, what: 'the default tab\'s per-team charts' },
  { path: '/awards/',                 selector: '.season-card',    min: 2,  what: 'a card per season with awards' },
  { path: '/awards/25-26/results/',   selector: 'table tbody tr',  min: 50, what: 'the full ballot' },
  { path: '/news/',                   selector: '.article-card',   min: 3,  what: 'published articles' },
  { path: '/proposals/',              selector: '.proposal-card',  min: 3,  what: 'open proposals' },
  // Diffs between consecutive 2K scrape snapshots. This one *can* legitimately
  // fall — a scrape that changes nothing produces nothing — so the floor is far
  // below the ~490 rows it carries today.
  { path: '/ratings-changes/',        selector: '.player-name',    min: 20, what: 'per-player rating diffs' },
  // An empty list is a real state (nobody injured, or no report yet), so the
  // assertion is that either the table or the empty notice drew, not a row floor.
  { path: '/injuries/',               selector: '#content .ui-table, #content .ui-empty', min: 1, what: 'the injury list, or its empty notice' },
  // Two players by slug, since the page renders nothing without both params.
  // Retired players, deliberately: their career and attributes are frozen, so
  // this row cannot start failing because someone got traded.
  { path: '/compare/?a=curry-stephen&b=durant-kevin',
                                      selector: '.attr-row',       min: 40, what: 'the two-player attribute comparison' },
];

// ── What is deliberately not here ──────────────────────────────────────────
//
// **Authenticated pages** — /committees/pdc, /free-agency, /extensions, /strikes,
// /committees/stream, /transactions, /inbox, /bet, /invest. Signed out they correctly
// render a sign-in prompt, so a row asserting content would only ever assert
// the prompt. Covering them for real needs a session cookie minted against the
// live API, and a write path exercised from a page is a real write — that is a
// decision, not just effort (see BACKLOG.md).
//
// **/suggestions/, and the rosters dashboard's three reconciliation tabs** —
// all public and all render fine, but none has a stable signed-out assertion.
// Their content is a *worklist*: /suggestions shows 1 open item, Cap & Salaries
// shows the open cap-sheet diffs. A `min` on either fails the day the list is
// cleared, which is the day the league did the right thing. A test that goes
// red on success is worse than no test. The Compliance tab is different and is
// covered above — it has a row per team whether or not anyone is in breach.
//
// **/committees/stats/** — its one stable number is the missing-box-score list,
// which is empty in the offseason and empty again whenever the committee is
// caught up. Same "red on success" problem.
//
// **/trade-retros/, /schedule/, /pdc/, /stream/ and /tradeblock/** — redirect stubs.
// /calendar, /frivolities, /committees and /trade carry what they used to.

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const base = path.join(os.homedir(), '.cache/puppeteer/chrome-headless-shell');
  if (!fs.existsSync(base)) {
    throw new Error(
      'No Chrome found. Set CHROME_PATH, or install one with:\n' +
      '  npx @puppeteer/browsers install chrome-headless-shell@stable');
  }
  // Several versions accumulate here; take the newest by name.
  const version = fs.readdirSync(base).sort().pop();
  return path.join(base, version, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
}

const only = (() => {
  const i = process.argv.indexOf('--only');
  return i === -1 ? null : process.argv[i + 1];
})();

// How many of a team's five starting slots name a player, from the same call
// the team page draws its cards from. Never less than 1: no cards is a failure.
async function filledStarters(team) {
  const res = await fetch(`${BASE}/api/home/team/${team}`);
  if (!res.ok) throw new Error(`/api/home/team/${team} answered ${res.status}`);
  const { five } = await res.json();
  return Math.max(1, five.players.filter(Boolean).length);
}

async function checkPage(browser, spec) {
  const page = await browser.newPage();
  // The box is small; a wide viewport costs nothing but a tiny one can collapse
  // layouts into a state no real visitor sees.
  await page.setViewport({ width: 1280, height: 900 });
  // Every check does its own fetch. Tabs share one browser cache, so a path
  // listed twice — /teams/UTA/ is, deliberately, once for its tables and once
  // for the Cap Health card — had its second load answered 304 from cache.
  // That failed the `expected 200` assertion below, and worse, it meant the
  // second check never exercised the fetch it was there to exercise.
  await page.setCacheEnabled(false);

  const uncaught = [];
  const sameOrigin = [];
  const thirdParty = [];
  const consoleErrors = [];

  page.on('pageerror', (e) => uncaught.push(String(e.message).split('\n')[0].slice(0, 160)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    // Resource failures arrive twice — once here, once on `response`. The
    // response handler is the one that knows the URL and the status, so this
    // half is dropped rather than reported twice.
    if (text.startsWith('Failed to load resource')) return;
    consoleErrors.push(text.slice(0, 160));
  });
  page.on('response', (r) => {
    if (r.status() < 400) return;
    const url = r.url();
    const entry = `${r.status()} ${url.slice(0, 120)}`;
    (url.startsWith(BASE) ? sameOrigin : thirdParty).push(entry);
  });

  let status = null;
  let navError = null;
  // `min` is a number, or a function for a count only the live data knows.
  let min = spec.min;
  try {
    if (typeof min === 'function') min = await min();
    const res = await page.goto(BASE + spec.path, { waitUntil: 'networkidle2', timeout: NAV_TIMEOUT });
    status = res.status();
    // A page that fetches a lot (/preview reads every roster) can still be
    // drawing after the network goes quiet, so give the counted element up to
    // SELECTOR_WAIT_MS to appear before counting. Missing still fails below.
    await page.waitForFunction(
      (sel, min) => document.querySelectorAll(sel).length >= min,
      { timeout: SELECTOR_WAIT_MS }, spec.selector, min,
    ).catch(() => {});
    await new Promise((r) => setTimeout(r, SETTLE_MS));
  } catch (e) {
    navError = e.message.split('\n')[0];
  }

  let count = 0;
  if (!navError) {
    count = await page
      .$$eval(spec.selector, (n) => n.length)
      .catch(() => 0);
  }
  await page.close();

  const failures = [];
  if (navError) failures.push(`navigation failed: ${navError}`);
  else if (status !== 200) failures.push(`answered ${status}, expected 200`);
  for (const u of uncaught) failures.push(`uncaught: ${u}`);
  for (const c of consoleErrors) failures.push(`console error: ${c}`);
  // Same-origin failures are ours and are always a defect. Third-party ones are
  // someone else's uptime, so they are reported and do not fail the run — a
  // rate-limited image host must not turn the suite red.
  for (const r of sameOrigin) failures.push(`request failed: ${r}`);
  if (!navError && count < min) {
    failures.push(`found ${count} × "${spec.selector}", expected at least ${min} (${spec.what})`);
  }

  return { spec, failures, warnings: thirdParty, count };
}

(async () => {
  const specs = only ? PAGES.filter((p) => p.path.includes(only)) : PAGES;
  if (!specs.length) {
    console.error(`No pages match --only ${only}`);
    process.exit(2);
  }

  console.log(`frontend smoke — ${specs.length} page(s) against ${BASE}\n`);
  const browser = await puppeteer.launch({
    executablePath: findChrome(),
    userDataDir: freshProfileDir('run'),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });

  const failed = [];
  const warned = [];
  try {
    // Serial on purpose: this box has under 1GB free and each tab is a real
    // renderer process.
    for (const spec of specs) {
      const r = await checkPage(browser, spec);
      if (r.failures.length) {
        failed.push(r);
        console.log(`  [FAIL] ${spec.path}`);
        for (const f of r.failures) console.log(`         ${f}`);
      } else {
        console.log(`  [ok]   ${spec.path}  (${r.count} × ${spec.selector})`);
      }
      if (r.warnings.length) {
        warned.push(r);
        for (const w of r.warnings) console.log(`         warn: third-party ${w}`);
      }
    }
  } finally {
    await browser.close();
  }

  console.log('');
  if (warned.length) {
    console.log(`${warned.length} page(s) had third-party request failures (reported, not fatal)`);
  }
  if (failed.length) {
    console.log(`${failed.length} FAILED: ${failed.map((f) => f.spec.path).join(', ')}`);
    process.exit(1);
  }
  console.log(`all ${specs.length} pages rendered`);
})().catch((e) => {
  console.error('FATAL', e.stack || e.message);
  process.exit(2);
});
