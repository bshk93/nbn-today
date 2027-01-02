#!/usr/bin/env python3
"""Give every page its static Open Graph / description tags.

    python3 build/og_tags.py            # write the tags
    python3 build/og_tags.py --check    # fail if any page is missing or stale

These are deliberately **static** rather than injected by nav.js: the consumers
are crawlers — Discord's unfurler above all, since that is where league links
actually get pasted — and none of them run our JavaScript.

Four pages are not fully covered by this map, for that same reason. Each is one
shell serving many items:

    /news/view/?id=    /players/?p=    /proposals/view/?id=    /members/{name}

so the entries below are placeholders and every item unfurled as the same card.
nginx routes those to nbn-api's routers/og.py when the User-Agent is a
known unfurler ($nbn_unfurler in /etc/nginx/sites-enabled/nbn.today), which
renders the real item's head; the entries below are what everything else sees,
and are also what og.py serves back when there is no item to render (it reads
the block out of the shell rather than restating it). /boxscores/?game=, /recap/
and /nbntv-classics/?game=|series=|run= work the same way. Another per-item page
would want the same treatment — see nbn-api/CLAUDE.md § Link previews.

PAGES below is the source of truth for every page's description, so a new page
means a new entry here. --check runs from the pre-commit hook and fails when
one is missing, which is what stops the map from quietly rotting as pages are
added.

The block also carries the icon links (favicon, apple-touch-icon, manifest;
the files are build/make_icons.py's). Same reason as the tags: every page
needs them, and this is the one thing that already writes every page's head.

Search engines read the same block. Each page also gets a canonical link, or
noindex if it is a member tool (NOINDEX), and sitemap.xml is written from the
pages that are left. A page showing many items by query string (ITEM_PARAMS) has
its canonical set by a small inline script, because a static one would tell
Google that every player is the same page. robots.txt must never block /api or
the CSVs: Google renders these pages and needs both.

Re-runnable: an existing NBN:og block is replaced, never duplicated.

The card images themselves (og-default.png, og/team-*.png) are generated
artefacts committed to the repo; build/og_cards.py rebuilds them.
"""
import html
import json
import re, sys, pathlib

CHECK = '--check' in sys.argv
ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = 'https://nbn.today'

BEGIN = '  <!-- NBN:og -->'
END = '  <!-- /NBN:og -->'

TAGLINE = 'Nothing But Net — fantasy basketball GM simulation league'

# path -> (title override or None, description)
PAGES = {
 '/': ('Nothing But Net (NBN) | Fantasy Basketball GM League', 'Nothing But Net (NBN) is a fantasy basketball GM league: members run all 30 NBA teams, make the trades, sign the free agents, draft the rookies and watch every game play out in NBA 2K.'),
 '/404.html': (None, 'That page does not exist on NBN.'),
 '/awards/': (None, 'NBN award winners by season — MVP, DPOY, All-NBN teams and the rest of the ballot.'),
 '/recap/': (None, 'One NBN team’s season on a page: record, result, who carried them, the game of the season, the trades and the honours.'),
 '/awards/race/': (None, 'Who leads the MVP, DPOY, Rookie, Sixth Man and Most Improved races, by formula — and how often that formula has named the real winner.'),
 '/awards/weekly/': (None, 'Players of the Week and Month for the East and West, every week of every NBN season, picked by formula from the box scores.'),
 '/teams/compare/': (None, 'Two NBN franchises side by side: this season, the roster, the cap and picks, head to head and their history.'),
 '/lottery/': (None, "The draft lottery as the standings stand: each team's balls and odds for every pick under the 3-2-1 format, who owns each pick, and a button to run the draw."),
 '/about/': (None, 'About NBN — the members, the roles, the constitution, the rulebook and how to join.'),
 '/trades/tree/': (None, 'A trade tree: everything one team got in a trade, and what each player and pick turned into after it.'),
 '/glossary/': (None, 'What the salary cap, trade and contract terms on NBN mean, in plain words: aprons, Bird rights, cap holds, exceptions and options.'),
 '/office/': (None, 'The NBN league office — proposals, suggestions, memos and league settings.'),
 '/media/': (None, 'NBN media — league news, NBNTV Classics and the YouTube channel.'),
 '/games/': (None, 'NBN games: trading cards, the daily Perry and Poeltl, trivia and Tetris.'),
 '/backlog/': (None, 'Internal working list of what needs doing on the NBN site.'),
 '/bet/': (None, 'Put NB¥ on NBN: open bets, the daily Pick\'em and futures markets, all in one place.'),
 '/nbyen/': ('NBN | NB¥ Balances', 'Every NB¥ balance, and every NB¥ that has moved since the restart.'),
 '/boxscores/': (None, 'Every NBN box score, searchable by game, team and player.'),
 '/boxscores/submit/': (None, 'Submit a box score to the NBN stats database.'),
 '/cards/': (None, 'NBN trading cards: a card for every player season, opened a pack at a time.'),
 '/cards/render/': ('NBN | Card', 'One NBN trading card, front and back, drawn for the Discord /card command.'),
 '/cards/game/': ('NBN | Card Game', 'Two fives of NBN trading cards play a game of basketball.'),
 '/calendar/': (None, 'Key dates in the NBN league year — free agency, the draft, deadlines and windows.'),
 '/cap-settings/': (None, 'League-wide cap, apron and minimum-salary settings by season, and the § 7.1 rookie scale.'),
 '/cap-summary/': (None, 'Where all 30 NBN teams sit against the cap, the aprons and the roster floor.'),
 '/teams/rosters/': (None, 'Every NBN roster and contract: flip through all 30 teams, compare two side by side, or see every payroll against the cap and aprons.'),
 '/champions/': (None, 'Every NBN champion, finals matchup and title run.'),
 '/changelog/': (None, 'What changed on nbn.today, release by release.'),
 '/compare/': (None, 'Put any two NBN players side by side, career or season.'),
 '/committees/': (None, 'The NBN committees — who runs what, which roles sit on each, and the dashboard each one works from.'),
 '/committees/pdc/': (None, 'The Player Decision Committee dashboard — free-agency review, ballots and rulings.'),
 '/committees/recruiting/': (None, 'The recruiting committee dashboard — applications sent in from the join page.'),
 '/committees/rosters/': (None, 'The rosters committee dashboard — who is out of compliance with the rulebook, which draft picks need a ruling, and which player records are incomplete.'),
 '/committees/stats/': (None, 'The stats committee dashboard — each day\'s games, their box score screenshots, and which still need entering.'),
 '/committees/stream/': (None, 'The streamer dashboard — claim games to broadcast and enter team coaching settings into the game.'),
 '/committees/trc/': (None, 'The Trade Review Committee dashboard — proposed trades, team consent, votes and finalized deals.'),
 '/constitution/': (None, 'The founding document of the NBN sim league.'),
 '/draft/': (None, 'Every NBN draft, pick by pick, with who took whom and where they landed.'),
 '/draft/guide/': (None, 'How the NBN draft works — order, rounds, rookie scale and signing rights.'),
 '/draft/live/': (None, 'The NBN draft as it happens, pick by pick.'),
 '/draft/pick/': (None, 'Make your selection in the NBN draft.'),
 '/extensions/': (None, 'Contract extensions across NBN — who is eligible, who has signed and on what terms.'),
 '/free-agency/': (None, 'NBN free agency: the pool, open bidding windows and where your team’s offers stand.'),
 '/frivolities/': (None, 'Odd corners of the NBN data — charts, career earnings, and every trade regraded.'),
 '/finances/': (None, 'A share price for every NBN franchise, built on its fake books: ticket sales, payroll, the luxury tax and what the franchise is worth, back to 20-21.'),
 '/h2h/': (None, 'All-time head-to-head records between every NBN team and every owner.'),
 '/hof/': (None, 'NBN Hall of Fame scores, rings and career totals for the league’s best players.'),
 '/injuries/': (None, 'Who is hurt in the NBN 2K sim right now, and every injury since — from the injury report the streamer shows each stream day.'),
 '/teams/notifications/': (None, 'Choose what the NBN bot posts in your front office’s private Discord thread, and who it pings.'),
 '/inbox/': (None, 'Your NBN notifications.'),
 '/invest/': (None, 'Buy and sell shares in NBN teams. Prices move with game results.'),
 '/join/': ('Join a Fantasy Basketball GM League | NBN', 'Join Nothing But Net, a fantasy basketball GM league: run an NBA team as owner, GM or coach. What you would do, how much time it takes, and the application.'),
 '/legal/': (None, 'NBN disciplinary record — filings, findings and penalties.'),
 '/legal/nothing-but-net-sim-league-v-jdbeats/': (None, 'Disciplinary findings in NBN Sim League v. JDBeats.'),
 '/members/': (None, 'Everyone in NBN — tenures, teams, achievements and rings.'),
 '/members/profile/': (None, 'An NBN member’s tenures, achievements and league history.'),
 '/nbntv-classics/': (None, 'The greatest playoff performances in NBN history, ranked and annotated.'),
 '/news/': (None, 'League news, written by NBN members.'),
 '/news/new/': (None, 'Write an article for NBN News.'),
 '/news/rankings/': ('NBN | Power Rankings Ballot', 'Rank all 30 teams and write the blurbs for an NBN power-rankings edition.'),
 '/news/view/': (None, 'An article from NBN News.'),
 '/memos/': (None, 'Memos from the NBN league office to the league.'),
 '/twitter/': (None, 'NBN Twitter: the league\'s made-up timeline, and every account\'s profile.'),
 '/memos/2026-01-sac-2028-first/': (None, "League office ruling: how six 2028 firsts tied together by swap rights resolve. Trades execute in the order they were made."),
 '/owners/': (None, 'Career records, ratings and playoff résumés for every NBN general manager.'),
 '/perry/': (None, 'The daily NBN Perry game. One guess a day.'),
 '/players/': (None, 'Every player in NBN — career stats, contracts, ratings, awards and game logs.'),
 '/players/injuries/': (None, 'One NBN player’s injuries: who he missed games for, how long, and every 2K report along the way.'),
 '/players/ratings/': (None, 'One NBN player’s 2K ratings: every attribute and badge, and how they have moved.'),
 '/players/contract/': (None, 'One NBN player’s contract: the deal at a glance and every season’s salary.'),
 '/players/history/': (None, 'One NBN player’s history: every transaction, a recap of each season, and the edit log.'),
 '/poeltl/': (None, 'The daily NBN Poeltl. Guess the player in eight tries.'),
 '/proposals/': (None, 'Rule proposals up for a vote in NBN.'),
 '/proposals/new/': (None, 'Put a rule change to the NBN league.'),
 '/proposals/view/': (None, 'A rule proposal before the NBN league.'),
 '/preview/': (None, 'One NBN game ahead of tip-off: form, head-to-head, projected starters and career milestones in reach.'),
 '/ratings-changes/': (None, 'Every OVR, position, attribute and badge change the 2K ratings scrape has picked up, player by player.'),
 '/roles/': (None, 'Who can do what in NBN — roles, committees and permissions.'),
 '/rulebook/': (None, 'The NBN rulebook: salary cap, trades, free agency, extensions and the draft.'),
 '/season-summary/': (None, 'Every NBN season at a glance — champion, award winners and statistical leaders.'),
 '/standings/': (None, 'NBN standings season by season, with every playoff bracket.'),
 '/stats/': (None, 'The NBN stat lab — season stats, career leaders, single-game highs, head-to-head records and data viz.'),
 '/stats/highs/': (None, 'The biggest single games in NBN history in 15 categories, and the most triple-doubles, 50-point games and more — for any season, franchise or the playoffs.'),
 '/stats/achievements/': (None, 'NBN player achievements: league leaders, 2K Club, 50/40/90, Iron Man, streaks, career milestones and playoff takeovers, and every player who has earned each one.'),
 '/stats/team-records/': (None, 'NBN team records: the biggest wins, most points and closest games, the longest winning and losing streaks, the best and worst seasons, and franchise value highs and lows.'),
 '/stats/stream-sim/': (None, 'How streamed NBN games differ from quick-simmed ones: about 60 team measures side by side, with the biggest real gaps called out.'),
 '/stats/seasons/': (None, 'Season-by-season statistical leaders across NBN.'),
 '/stats/totals/': (None, 'NBN career leaders in every category — totals or per game, regular season or playoffs, league-wide or by franchise.'),
 '/strikes/': (None, 'The NBN strike record — who has one and what for.'),
 '/donations/': (None, "League funding tracker — who's donated, how much, and to what."),
 '/suggestions/': (None, 'Suggest a change to NBN, and see what the league thinks of it.'),
 '/tetris/': (None, 'Tetris, for the wait between games. Your best score is kept in your browser.'),
 '/teams/': (None, 'All 30 NBN franchises — rosters, salary cap, draft picks and franchise history.'),
 '/trade/': (None, 'The NBN trade hub: what every team is shopping, where each one stands, and a workbench that checks a trade as you build it.'),
 '/transaction-sim/': (None, 'Model a signing, RFA offer sheet or extension and see every cap rule it passes or fails — before you submit it.'),
 '/trades/': ('NBN | Trade Votes', 'Who won each NBN trade? See what every team got, vote, and see how the league voted.'),
 '/trades/view/': ('NBN | Trade', 'One trade request: what each team gives and gets, whether it is legal, and where it stands with the TRC.'),
 '/transactions/': (None, 'Every trade, signing, extension and release in NBN, with the cap rules each one cleared.'),
 '/trivia/': (None, 'NBN trivia. How well do you actually know this league?'),
}

# One set of award pages per season folder on disk, so a new season is a
# copied folder and no edit here.
for _d in sorted((ROOT / 'awards').glob('[0-9][0-9]-[0-9][0-9]')):
    _s = _d.name
    _y = f'20{_s[:2]}-{_s[3:]}'
    PAGES[f'/awards/{_s}/'] = (f'NBN | {_y} Awards', f'The {_y} NBN awards ballot and results.')
    PAGES[f'/awards/{_s}/results/'] = (f'NBN | {_y} Award Results', f'Full voting results for the {_y} NBN awards.')
    PAGES[f'/awards/{_s}/vote/'] = (f'NBN | {_y} Award Voting', f'Cast your ballot in the {_y} NBN awards.')


# Member tools and forms: nothing a searcher wants, so they stay out of results.
NOINDEX = {
    '/404.html', '/backlog/', '/boxscores/submit/', '/committees/', '/committees/pdc/',
    '/committees/recruiting/', '/committees/rosters/', '/committees/stats/', '/committees/stream/', '/committees/trc/',
    '/draft/pick/', '/inbox/', '/news/new/', '/proposals/new/', '/teams/notifications/',
    '/transactions/', '/cards/render/', '/cards/game/',
} | {u for u in PAGES if re.match(r'^/awards/[^/]+/vote/$', u)}

# Pages where the query string picks the item: path -> the parameters that do.
# Everything else in the query (filters, sorts, tabs) is dropped from the
# canonical. /members/profile/ is the exception: its item is the path.
ITEM_PARAMS = {
    '/awards/race/': ['season'],
    '/awards/weekly/': ['season'],
    '/boxscores/': ['date', 'game'],
    '/members/profile/': [],
    '/nbntv-classics/': ['game', 'series', 'run', 'team'],
    '/news/rankings/': ['id'],
    '/news/view/': ['id'],
    '/players/': ['p'],
    '/players/contract/': ['p'],
    '/players/history/': ['p'],
    '/players/injuries/': ['p'],
    '/players/ratings/': ['p'],
    '/preview/': ['away', 'home', 'date'],
    '/proposals/view/': ['id'],
    '/recap/': ['team', 'season'],
    '/teams/compare/': ['a', 'b'],
    '/trades/': ['id'],
    '/trades/tree/': ['id', 'team'],
    '/trades/view/': ['id'],
    '/twitter/': ['u'],
}

# Empty without an item, or just a redirect (/awards/{season}/), so the bare URL
# stays out of the sitemap.
UNLISTED = {
    '/cards/render/', '/cards/game/', '/members/profile/', '/news/rankings/', '/news/view/', '/players/contract/',
    '/players/history/', '/players/injuries/', '/players/ratings/', '/preview/',
    '/proposals/view/', '/recap/', '/trades/tree/', '/trades/view/',
} | {u for u in PAGES if re.match(r'^/awards/[0-9-]+/$', u)}


def search_tags(url):
    if url in NOINDEX:
        return ['  <meta name="robots" content="noindex">']
    if url not in ITEM_PARAMS:
        return [f'  <link rel="canonical" href="{SITE}{url}">']
    return ['  <script>(function () {'
            " var q = new URLSearchParams(location.search), c = new URLSearchParams(), l = document.createElement('link');"
            f' {json.dumps(ITEM_PARAMS[url])}.forEach(function (k) {{ if (q.get(k)) c.set(k, q.get(k)); }});'
            f" l.rel = 'canonical'; l.href = '{SITE}' + location.pathname + (c.toString() ? '?' + c : '');"
            ' document.head.appendChild(l); })();</script>']


def sitemap(urls):
    rows = ''.join(f'  <url><loc>{SITE}{u}</loc></url>\n' for u in sorted(urls))
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            f'{rows}</urlset>\n')


def url_for(p: pathlib.Path) -> str:
    rel = p.relative_to(ROOT).as_posix()
    return '/' + rel[:-len('index.html')] if rel.endswith('index.html') else '/' + rel


def block(title, desc, url, image, alt):
    esc = lambda s: (s.replace('&', '&amp;').replace('<', '&lt;')
                      .replace('>', '&gt;').replace('"', '&quot;'))
    return '\n'.join([
        BEGIN,
        f'  <meta name="description" content="{esc(desc)}">',
        *search_tags(url),
        f'  <meta property="og:type" content="website">',
        f'  <meta property="og:site_name" content="NBN">',
        f'  <meta property="og:title" content="{esc(title)}">',
        f'  <meta property="og:description" content="{esc(desc)}">',
        f'  <meta property="og:url" content="{SITE}{url}">',
        f'  <meta property="og:image" content="{SITE}{image}">',
        f'  <meta property="og:image:width" content="1200">',
        f'  <meta property="og:image:height" content="630">',
        f'  <meta property="og:image:alt" content="{esc(alt)}">',
        f'  <meta name="twitter:card" content="summary_large_image">',
        f'  <meta name="theme-color" content="#0d0e11">',
        f'  <link rel="icon" href="/icons/favicon.png">',
        f'  <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">',
        f'  <link rel="manifest" href="/site.webmanifest">',
        END,
    ])


TEAMS = dict(re.findall(
    r'(\w{3}):\s*"([^"]+)"',
    re.search(r'const TEAMS = \{(.*?)\n\};', (ROOT / 'teams/team.js').read_text(), re.S).group(1)))
assert len(TEAMS) == 30

changed = missing = stale = 0
listed = []
for p in sorted(ROOT.rglob('*.html')):
    rel = p.relative_to(ROOT).as_posix()
    # build/ holds test fixtures, not pages anyone links to or shares.
    if rel.startswith('build/') or '/node_modules/' in rel:
        continue
    url = url_for(p)
    text = p.read_text()

    m = re.match(r'^/teams/([A-Z]{3})/$', url)
    if m:
        ab = m.group(1)
        name = TEAMS[ab]
        title = f'NBN | {name}'
        desc = f'{name} on NBN: current roster, salary cap situation, draft picks, franchise records and season history.'
        image = f'/og/team-{ab.lower()}.png'
        alt = f'{name} — Nothing But Net'
        # these shells ship a placeholder <title>NBN</title>
        text = re.sub(r'<title>[^<]*</title>', f'<title>{title}</title>', text, count=1)
    elif url in PAGES:
        override, desc = PAGES[url]
        tm = re.search(r'<title>([^<]*)</title>', text)
        # The <title> text is already HTML; unescape it so esc() doesn't double it.
        title = override or (html.unescape(tm.group(1)) if tm and tm.group(1).strip() else 'NBN')
        if override and tm:
            text = re.sub(r'<title>[^<]*</title>', f'<title>{override}</title>', text, count=1)
        elif override and not tm:
            text = text.replace('</head>', f'  <title>{override}</title>\n</head>', 1)
        image = '/og-default.png'
        alt = TAGLINE
    else:
        print(f'  ! no entry in PAGES for {url}', file=sys.stderr)
        missing += 1
        continue

    text = re.sub(re.escape(BEGIN) + r'.*?' + re.escape(END) + r'\n', '', text, flags=re.S)

    blk = block(title, desc, url, image, alt)
    if '<title>' in text:
        text = re.sub(r'(<title>[^<]*</title>\n)', r'\1' + blk + '\n', text, count=1)
    else:
        text = text.replace('</head>', blk + '\n</head>', 1)

    if text != p.read_text():
        stale += 1
        if not CHECK:
            p.write_text(text)
    changed += 1
    if url not in NOINDEX and url not in UNLISTED:
        listed.append(url)

sitemap_file = ROOT / 'sitemap.xml'
if not sitemap_file.exists() or sitemap_file.read_text() != sitemap(listed):
    stale += 1
    if not CHECK:
        sitemap_file.write_text(sitemap(listed))

if CHECK:
    if missing or stale:
        print(f'{missing} page(s) with no PAGES entry, {stale} with stale tags — '
              f'run: python3 build/og_tags.py', file=sys.stderr)
        sys.exit(1)
    print(f'og tags up to date on {changed} pages')
else:
    print(f'{changed} pages tagged ({stale} rewritten), {missing} skipped')
    sys.exit(1 if missing else 0)
