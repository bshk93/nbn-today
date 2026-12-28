# Front Office Ledger — franchise finances spec

**Status:** v1 built 2026-10-24; v2 (tax brackets, tax share, concessions,
unique jersey patches) 2026-10-26. Model: `nbn-api/stats_build/finances.py`
(pinned by `nbn-api/tests/test_finances.py`); page: `finances/index.html`.
This file is the design record; where it and the code disagree, the code's
constants are current.

A fake, tongue-in-cheek P&L for every franchise: ticket sales, merch, media,
payroll, a "luxury tax" bill, and a franchise valuation reconstructed over all
of NBN history. Flavor only. It exists to make the league feel like a league,
and to give NBN Today and Discord something to roast.

## Decisions (settled with the user, 2026-10-23/24)

- **Cosmetic only.** No link to NB¥ balances, the cap, the validators or the
  rulebook. Nothing here goes through `nbn-api/routers/wallet.py`.
- **Markets are earned (v3, 2026-10-26).** Every team has the same arena and
  starts at the same valuation and a market of 1.0. Market grows with success
  and shrinks without it (see "Market" below), so every difference still comes
  from what happened on the court. A city's real size never counts: this
  replaced "equal markets" because the spread was too narrow (1.7×, against
  the NBA's ~3×), and the user chose success over real market size.
- **No owner levers.** No ticket pricing, no decisions. Nobody can play it.
- **Tongue in cheek.** Line items, headlines and labels are written for laughs.
  The numbers stay plausible.
- **Denominated in NB¥, at NBA scale.** Every team starts at **¥3.0B** in 20-21.
  The scale is only there to make the numbers easy to think about. These are
  display figures: the page says "Franchise figures. Not spendable." and they
  never appear next to a member's real balance.
- **Milestones barely count.** Only an all-time top-10 pass would give a merch
  bump; round-number totals are too common to matter. Not in v1 (the detection
  lives in `milestones.js`, which Python can't call).
- **Star power is All-NBN selections** (1st/2nd/3rd team, 15 a season). The
  plan was All-Star count, but `awards-history.json` has no All-Star list for
  25-26, and All-NBN is named for every season. OVR only exists from 2025-09.
  A season with none named yet borrows the latest list, counted for whoever
  those players play for now.
- **Stream bonus stays**, though it only exists from 26-27 (see below).

## Principles

- **Derived, never stored.** Every figure is recomputed from data we already
  keep. Nothing to back up, nothing to drift.
- **Deterministic.** Randomness is seeded on game identity (date + both teams),
  so a reload or a rebuild never changes history.
- **Versioned formula.** A formula change rewrites all history, which is fine
  for flavor. The page shows "Model v1" so a change is visible, and the
  constants live in one place.
- **Valuation reads profit where it exists (v6).** Winning, playoffs, titles
  and awards exist for every season; payroll only from 26-27. A season with no
  payroll is valued on revenue alone, which prices it as an average earner, so
  a team far from the league's margin steps at 26-27. That step is wanted:
  until v6 the books priced a team deep in the tax (CLE, 3rd) as one of the
  richest while the market priced it near the bottom (2026-12-07).

## What the data supports

| Input | Coverage | Source |
|---|---|---|
| Games, home/away, scores | 20-21 → now | `allstats-*.csv`. The away side's `OPP` is `@HOME` (`OPP_RAW` strips the `@`, so don't read that one) |
| Playoff home games | 21 → now | `allstats-playoffs-*.csv`, same `@` marker |
| Series results, titles | 21 → now | `standings/playoff-brackets.csv`, `{abbr}-seasons.csv` |
| All-Stars, MVP, ROTY etc. | 20-21 → now | `players/player_awards.csv` |
| Payroll, apron position, dead money | 2026-08-25 → now, daily | `cap-history.jsonl` |
| Streamed games | 26-27 → now | `schedule-26-27.json` (`stream` flag) |

**Home/away gaps.** 19 of 7,380 regular-season games (20-21 to 25-26) have no
single away side (2 in 20-21, 6 in 21-22, 6 in 22-23, 5 in 25-26). Every
playoff game is clean. The ledger splits those 19 games' gate 50/50 rather than
guessing. They may be real data errors and are worth a separate look, through
`nbn-api/edit_allstats.py` only.

## Revenue (per team per season)

All amounts in NB¥. Starting constants, to be tuned against the sanity checks.

### 1. Regular-season gate — per home game

`gate = 19,000 seats × ¥120 × market × fill`

`fill` for one home game, clamped to `[0.45, 1.00]`:

| Term | Value |
|---|---|
| Base | 0.70 (tuned up from 0.60, which gave 1-3% sellouts) |
| Form | up to +0.25, linear in the home team's win % over its previous 10 games (season-to-date before game 10; the season opener uses last season's final win %) |
| Home stars | +0.05 per All-NBN player on the home team that season, max 2 |
| Visiting stars | +0.02 per All-NBN player on the visitors, max 2 |
| Bandwagon | last season's finish: title +0.10, Finals loss +0.07, conf finals +0.04, second round +0.02. Fades: full the next season, half the one after, a quarter the third |
| Rivalry | +0.03 per playoff series the two teams played in the last three seasons, max 2 |
| Champ in town | +0.04 when the visitors are last season's champion |
| Noise | ±0.04, seeded on the game |

A season's gate is the sum over its actual home games, so a team that hosted
42 games earns a little more than one that hosted 40. A fill of 1.00 prints as
"sellout" on the box score.

### 2. Playoff gate

Every playoff home game sells out, at a round multiplier on the regular-game
gate: R1 2×, R2 2.5×, conf finals 3×, Finals 4×. Home games come straight from
the playoff box scores. A seven-game series is literally good business, and
the page should say so.

### 3. Merch

Base ¥40M × market, plus: ¥10M per All-NBN player, ¥15M for an MVP, ¥6M for a
ROTY, ¥30M for a title.

### 4. Media

National TV ¥150M, the same for everyone, plus local TV and sponsors at
¥80M × market (v3). The same split in every season: from 2026-10-29 to
2026-11-28 most of the national deal went local from 27-28, which v5 undid
(see "Model v5" below). One `MEDIA` column holds both. Plus the **NBNTV bonus**:
¥1.5M per streamed game the team plays in (home or away), from 26-27 on.

The stream bonus starts in 26-27 because stream flags only exist from then.
Every team gets streamed games, so it should read as a small league-wide step
that season rather than a jump for one team. The sanity checks confirm it stays
small.

### Market (v3)

How much a city spends on its team, as a multiplier on the ticket price, base
merch and local media. Concessions are per head, so they follow the crowd and
not the market.

- Everyone opens 20-21 at **1.0**.
- After each finished season: `1 + (market − 1) × 0.85 + step + 0.30 × (win % − .500)`,
  clamped to `[0.5, 2.0]`. The step is title +0.16, Finals loss +0.11, conf
  finals +0.07, second round +0.04, first round +0.02, missed −0.03.
- Then the league is re-centred so the mean market is 1.0 every season. It is
  relative: winners grow at losers' expense, and the multiple alone carries
  league-wide growth, so the league average shows no step.
- A season's market reads only seasons already finished, so it doesn't move
  during a season.

By 26-27 this runs from CHA 0.51 to PHX ~1.7. Fair value projects it: each
later season grows from the season before's simulated finish odds and win %,
re-centred the same way.

### Buzz (v4)

How hot a team is right now, on top of its market. Before each game:
`buzz = 0.01 × (sum of the last 10 opponent-adjusted margins) ÷ 10`, clamped to
`[−0.15, +0.20]`. An adjusted margin is the margin plus the opponent's average
margin so far this season, shrunk toward 0 by five games, so beating a good
team by 10 counts for more than beating a bad one by 10. Dividing by 10 even
early on means buzz builds over the first ten games and one blowout can't max
it.

- It scales that home game's ticket price.
- Its season average scales base merch and adds `0.5 × average` to next
  season's market step.
- `BUZZ` in the CSV is buzz after the team's latest game, `BUZZ_AVG` the season
  average. At 0.01 per point about 1% of games sit at the top and 5% at the
  floor (0.015 put 13% at the floor, so the clamp was doing the work).

Fair value runs this season's buzz from today's for the next ten games, then at
what the team's rating sustains (`0.01 × rating`, the rating being the expected
margin against an average team); later seasons use their rating's.

### 5. Championship bonus

One-time ¥100M in the title season.

### 6. Concessions (v2)

¥40 a head on every crowd: the regular-season attendance (projected to 41
home games for a season in progress, like the gate) plus 19,000 at every
playoff home game. Attendance exists for every season, so this one does feed
valuation. It makes a full arena worth more than its tickets.

### 7. Tax share (v2)

The NBA pays its tax out to the teams that didn't pay any, and so does this:
the season's whole tax bill, split evenly among every team with no bill.
Only for a season where all 30 teams have payroll on record, so it is
payroll-era only and, like payroll, counts toward profit (and so, from v6,
toward valuation's profit part).
Shown as "Share of other teams' luxury tax".

## Expenses (26-27 on)

| Line | Source | Label |
|---|---|---|
| Payroll | mean of `payroll` over the season's in-season days in `cap-history.jsonl` | "Payroll" |
| "Luxury tax" | NBA-style brackets over the first apron (NBN has no separate tax line): 1.5×, 1.75×, 2.5×, 3.25×, then +0.5× a bracket. A bracket is 3.5% of the season's cap, so it grows with it. Before v2 it was a flat 1.5× over each apron | "Luxury tax" |
| Dead money | the team's deadcap for that season | "Dead money (released players)" |
| Arena ops | ¥0.8M per home game | "Arena costs" |
| Team operations | ¥100M a season, the same for every team (v5): coaches, front office, travel, scouting | "Team operations" |

**Payroll is money, not cap.** `salary` and `salary_ex_holds` are cap
figures and carry placeholders nobody is paid: UFA/RFA holds, draft-rights
holds, § 3.15 offer-sheet holds and the § 2.1a Empty Roster Charge. Cap history
rows carry a separate `payroll` (from 2026-10-24; `_payroll` in
`routers/cap_history.py`): rostered contracts, skipping UFA/RFA-tagged seasons
and draft rights, plus dead cap. Older rows fall back to `salary_ex_holds -
empty_roster_charge`, which matched `payroll` for all 30 teams on the day it
was added. Never read `salary`. Dead money is part of payroll and shown as a
breakdown line, not a second expense.

Seasons before payroll data show expenses as **"No payroll records before
{first season with payroll}"**. Profit is blank for those seasons, not zero.

The ledger labels are plain on purpose (2026-10-26). An earlier round of joke
labels ("Paid to not employ him", "Hot dogs, mostly") read as broken English.

## Valuation

- 20-21: every team ¥3.0B. Prior revenue is seeded at the league average, so
  the trailing average in the formula below is level for everyone.
- Each later season:

  `value = multiple(season) × brand × (0.8 × revenue + max(−0.2 × revenue, 0.2 × 6.37 × profit))`

  where `revenue` is the trailing 3-season mean and `profit` the mean over
  the seasons in that window that have payroll. This is `sale_price`, the
  same sale fair value prices on its projected seasons (its constants,
  `SALE_*`, live in `finances.py`). The 6.37 makes an average earner sell
  for what revenue alone would fetch; a loss can take the value down to
  75% of the revenue part. With no payroll in the window it is
  `multiple × brand × revenue`, the formula before v6. Profit here is the
  P&L's, less NBNTV and plus the in-progress postseason credit below, to
  match the revenue it sits beside.

  - `multiple` is the same for every team and grows by a fixed rate each year
    (start: chosen so 20-21 lands on ¥3.0B, then +6% a year) up to 26-27, so
    the whole league inflates together. From 27-28 it holds, and revenue
    carries the growth instead (below).
  - `brand = 1 + 0.04 × titles in the last 6 seasons`.
- Revenue here **excludes the NBNTV bonus**, so the 26-27 data step can't move
  valuations. It still shows in that season's P&L.
- **A season in progress** is projected: its regular-season gate to 41 home
  games, and for valuation only, every team gets the league-average postseason
  of the last finished season (gate, title bonus and title merch). Without that
  the calendar read as a league-wide crash every October.
- **Prices grow with the cap after 26-27** (`price_level`). Every NB¥
  constant here is 26-27 money; a later season's revenue and arena costs are
  scaled by its cap over 26-27's. A cap the committee hasn't set yet is the
  last one on file grown 5% a season, the same guess fair value makes for
  payroll. Before this (2026-10-29) revenue was flat at ~¥408M a season from
  20-21 on while payroll grew with the cap, so the league's mean profit would
  have hit zero around 33-34.
- A title counts in the trailing revenue for three seasons, so a champion's
  value drops when that season leaves the window (CLE, 26-27). That is the
  model working, not a bug.

## Outputs

1. **`/finances` league page**
   - **Valuation over time**: one line per franchise, 20-21 to now, with a
     league-average line. Hover or pick a team to highlight it; title seasons
     carry a 🏆 marker. This is the main sanity-check tool.
   - **Per-season breakdown on hover/click**: revenue by line, change in value,
     and the biggest driver ("+¥210M: playoff gate, 11 home games"). When a
     line moves wrong, this says which term did it.
   - **Most Valuable Franchises** table for a chosen season, with
     year-over-year change.
2. **Team page Finances tab**: that team's P&L by season, and its own
   valuation line against the league average.
3. **Box score attendance**: "Attendance: 18,204" or "Attendance: 19,000
   (sellout)", on every game back to 20-21.
4. **Owners**: "Value added" during each GM's tenure (valuation at the start vs
   the end of their run). Unlike profit it has full history. Best Steward and
   Biggest Money Pit fall out of it.
5. **Later**: feed and NBN Today headlines ("PHX posts record loss after a ¥40M
   tax bill"), generated sponsor names, a Business section in the season recap.

## Sanity checks

Pinned as a test once built:

- A champion's value rises in its title season.
- A team that misses the playoffs every season ends below the league average.
- Spread: top ÷ bottom valuation between 1.8× and 3× (v3; it was 1.3–2× with
  equal markets). The NBA's is about 3×; wider means a term is too strong.
- No visible step at 25-26, or from the stream bonus, which valuation
  doesn't read. At 26-27 a step from profit is expected (v6); the league
  average should not step.
- Fill-rate distribution looks real: some sellouts every season, few games at
  the 0.45 floor.

## Where it lives

- **Model**: `nbn-api/stats_build/finances.py`, run by `build/build.sh` as its
  own non-fatal step after either engine (not inside `pipeline.build`, which the
  port harness diffs against R). Writes `data/franchise-finances.csv` (one row
  per team per season) and `data/franchise-attendance.csv` (one row per game),
  under `derived/`. `python3 -m stats_build.finances --dry-run` prints the
  valuations and spread.
- **Page**: `finances/index.html` ("Franchise Finances"), in the Front Office
  nav section. Since 2026-11-06 it opens on the **Market** tab (fair value,
  below); this ledger is the **Books** tab and arena naming rights the
  **Arenas** tab. The page keeps one team across tabs: `?team=` opens that
  team's market row and draws its books. Tabs are the hash (`#books`,
  `#arenas`).
- **Box scores**: `GET /api/boxscores` attaches each game's `attendance`
  (count, sellout, arena) from the attendance CSV, cached on its mtime
  (`_with_attendance` in `routers/boxscores.py`); the page shows it under the
  leaders. The same change keys a game by its two teams, so the 19 games
  without one clear away side no longer split into two half games.
- **Owners** (v1.1): `data/franchise-owners.csv`, one row per owner per team
  run. Each season's change in value goes to whoever owned the team on Jan 1
  (or today, for a season not there yet), not to every owner whose tenure
  touched it as the playoff stats do, since a summer takeover would otherwise
  count twice. `VS_LEAGUE` is the change beyond the league average over the
  same seasons, zero-sum across owners. Inheriting a champion reads as a money
  pit (KVL, ATL), because the title leaves the revenue window on their watch.
  Shown on `/finances` as Best stewards / Money pits.
- **Jersey patches** (v1.1): `JERSEY_PATCH`, a seeded sponsor per team-season
  from `SPONSORS`, renewed 60% of the time. Since v2 no sponsor is on two
  teams in one season, and a team that doesn't renew signs someone new.
- **Team page**: a Front Office section on the Franchise tab (value and rank,
  crowds, profit, jersey patch, link to `/finances`), at the end of
  `teams/team.js`.
- **Arenas** (v2): every game's `ARENA` is the name in force that day. The
  default is the team's real arena, as the schedule names most of its home
  games; a neutral-site game keeps its own. Members can buy a name with NB¥
  (`nbn-api/routers/arenas.py`, the Arena naming rights table on
  `/finances`), which takes over from the UTC day it is bought. The one place
  this ledger touches real NB¥, and it is still cosmetic: no revenue line
  reads it.
- **Not built yet**: headlines, a recap Business section.

## Fair value (shadow DCF, 2026-10-24)

A share price per franchise built on this ledger. Since 2026-11-06 it is the
Market tab that `/finances` opens on (`finances/market.js`, with
`finances/heatmap.js`, `finances/indexes.js`, `finances/market-summary.js` and
`finances/compare.js`); it started as the
hidden `/invest/fair/`, which now redirects (`redirects.js`). Wall Street (`/invest`) is a
separate market and is unchanged. The model is the docstring of
`nbn-api/routers/fair_value.py`, pinned by `tests/test_fair_value.py`. It
runs hourly after the playoff odds (`snapshot_playoff_odds.py`) and keeps one
row per team per day in `fair-value-history.jsonl`. Nothing trades on it.

**Why it exists.** Wall Street's price moves only on game margins. The user
wanted a price that also moves on trades and signings, so the market can like
a trade when a team gets better at a fair price, and dislike it when it
doesn't. A pure DCF gives nonsense here (most teams' profit is small or
negative, and the ledger's values are 15-20× revenue), so the model is profit
for three seasons plus a sale at the ledger's own valuation.

**A rebuilt day is priced on its own league, never today's.** After a model
change, `nbn-api/rebuild_fair_value.py` reprices the season so the change
doesn't read as a day's move. Each hourly run records what it priced
(rosters, dead cap, contract fields, OVRs, the pick store, cap levels, the
schedule) in `fair-value-inputs/` in NBS_DATA_DIR, and a rebuild reads only
that record; a day with none stops it before anything is written. Game
results, injury reports and staff tenures are dated, so a day counts those by
their own dates.

**Corrections count back to the start** (the user's call, 2026-11-28). A
record is the league as it stood; a rebuild applies every later fix to the
days before it, wherever the fixed field still held the value the fix
replaced. A fix is a write by a script, the office CLI, a direct bio edit
(`PUT /api/players/{slug}`) or the pick-structure tool, read from the edit
log (`is_correction` in `fair_value.py`). Everything else (transactions, FA,
PDC and TRC paths, waivers, direct roster or pick edits, timers) is a real
move and keeps its date: in doubt it is a move, because applying a move back
is the bug this replaced. A pick fix made the same day as a real pick move is
not applied back, and the rebuild says so. A rating fixed in place reaches
the days that used it; a new rating is a move. A cap level entered where there
was none (missing or 0) counts from the start too (the user's call,
2026-12-28): the 27-28 to 30-31 estimates, entered 2026-12-25, had moved CLE
+12%, TOR +11% and PHX +10% that day. Changing a level already on file is a
move. `rebuild_fair_value.py` lists every correction it applied.

This replaced a rebuild that read today's files for every day. The fv7 rebuild
(2026-11-27) put Brunson on WAS and Harden on SAS from opening night, gave
October November's ratings, and erased both trades from the chart. The days
before recording began (opening night to 2026-11-28) were recorded by
`backfill_fair_value_inputs.py` from the backup repo and the edit log, and
checked against the rows the live run wrote. Two limits: the gate so far comes
from the ledger's attendance file, which credits last season's All-NBN stars to
a player's current team for the whole season (under 0.05% of a price), and a
day the hourly run never ran has no record, so it stays missing.

**Before it could carry NB¥** (the backlog item that decides this):

- **Insider trading on transactions.** Wall Street locks a team while one of
  its games is played but not entered. A price that moves on trades needs the
  same lock while a TRC trade request involving the team is open, and probably
  a ban on trading your own team.
- **Drift.** Gone within a season since fv5 (valued as of opening night), but
  the rollover still steps every price up a season's discounting at once. A
  tradable version would need to pay it out or price against the league
  average across the rollover.
- **Payout budget.** Wall Street's `MOVE_DIVISOR` was tuned against the NB¥
  budget (`docs/nbyen-economy.md` § 3). This model's volatility is
  different and would need the same backtest, which it can't have until
  there is a season of snapshots.
- **First guesses.** `REVERT`, `PRIOR_FLOOR`, `SALE_PROFIT_WEIGHT`, the re-signing
  rule and `CAP_GROWTH` (27-28 onward has no apron figures yet, see the
  backlog's cap estimate item) are all unfitted.

### Draft picks and stock figures (2026-10-27)

- **Picks** count once their player is inside the three projected seasons,
  so only the next two drafts matter. OVR from the pick number,
  `80.74 − 3.04·ln(pick)` (fit on the 2025 and 2026 classes, ±1.8), aged by
  `AGE_CURVE`; the slot is where the pick's team finishes in the simulated
  season before (no lottery). Since fv5 a contingent pick is resolved, not
  shared (below). A pick below replacement level never lowers a team's
  strength.
- **Rejected: pricing the sale on the seasons after the horizon**, which is
  what would make picks and young cores really count. Every version pulled
  teams toward .500 (the far projection regresses and rosters churn): the
  spread fell from 2.27× to 1.74× fully forward, 1.99× blended, and the user
  chose to keep the sale on the three projected seasons.
- **Stock figures** are page-only (`stockStats` in `finances/market.js`):
  market cap, P/S on this season's projected revenue, P/E on its projected
  profit (blank for a loss), the season's price range, the **NBN 30** (the
  equal-weighted average price) and each team's beta against it, shown after
  ten days of history. P/S lands around 10–12×, which is where real NBA
  franchises trade.

### Free agency, and what was tried for GM skill (fv3, 2026-10-27)

The user asked for cap space to be worth something and for a GM premium.

- **Free agency.** Before fv3, a player whose team let him walk was gone from
  the projection, and his spot was filled at replacement level, so a team
  with ¥40M of room looked no better than one with none. Now everyone who
  walks, league-wide, is a pool (`free_agency`). Best OVR first, each goes to
  the biggest offer that has a roster spot: cap room, else the NTMLE under
  the first apron, else the TMLE under the second (`fa_budget`). Between
  equal offers he picks the team rated higher the season before. Without that
  rule the alphabet decided every MLE tie, and TOR, MIL and SAS gained from
  it. His price is `fa_ask`: ln(share of cap) = −12.946 + 0.1278·OVR, fit on
  the 2026 offseason's 50 signings above ¥4M (minimums out, Bird re-signings
  in, ±0.44), capped at 35% of the cap. He takes down to 65% of it (one sd)
  rather than not sign, and never goes back to the team that let him walk. A
  signing stays on the books at that salary through the projection.
- **The re-sign ceiling moved from the first apron to the second, plus a
  bargain rule.** At the first apron, OKC let SGA (97 OVR, ¥57M hold) walk in
  27-28. A team now re-signs under the second apron, and past it anyone whose
  `fa_ask` is at least his hold. That re-sign change is most of fv3's effect:
  OKC +5.4%.
- **Effect on 2026-10-27:** −2.5% (POR) to +5.4% (OKC), and the spread
  stays at 2.17×. There are 14 signings across 27-28 and 28-29: most teams
  sit between the cap and the first apron, so the MLE does most of the work.
  Cap room only wins a player who asks more than the MLE.
- **GM skill in the regular season: measured, not built.** The test was
  whether a GM's past seasons predict next season's point differential beyond
  what this season's does. Data: 150 team-season pairs, 20-21 to 25-26.
  Next season keeps 0.42 of this season's margin, and a GM's held-out past
  record adds nothing (correlation −0.03; past win % +0.12 ± 0.19 on next win
  %). A regular-season record is the roster, which the model already prices.
  The playoffs were different; see the next section.

### Playoff edge (fv4, 2026-10-27)

The user asked whether GMs' win % and playoff win % should count. The
regular season doesn't (above). The playoffs do, a little.

- **The measure.** Score each of the 90 series 20-21 to 25-26: 1 for a win,
  less the chance the two teams' point differentials gave it (logit 0.0575 a
  point). Credit it to **everyone on staff** for that playoff (owner, GM and
  coach equally, the user's call; staff read on May 1, from members.json
  tenures). A person's edge is the sum over n series ÷ (n + 8). A team's edge
  is its current staff's average.
- **Does it predict?** Each series scored only on the staffs' earlier series:
  +3.96 ± 2.26 on the series logit per unit of edge gap. Without PHX's series
  it is about half that and inside its error, so the model uses half of the
  full estimate (`PLAYOFF_EDGE_POINTS` 10.2 points a game per unit, since the
  sim's series logit moves 0.194 a point). The shrink of 8 was chosen over the
  fit's slight preference for 3 (log-likelihood +1.66 against +1.93) so that one
  title run doesn't count as much as five seasons of them.
- **Owner-only was wrong.** The first pass credited owners alone, which
  dropped nelson (WAS coach since 2024) and Jaywalker7, the Suns' head coach
  through the 2023 and 2025 titles, whose PHX tenure wasn't in members.json.
  It was added from the lore on 2026-10-27 (PHX coach, 2021-03-22 to
  2025-06-13).
- **Effect on 2026-10-27:** PHX +2.7% (chuck, malespmatt +0.22 over 18
  series, +2.2 a game), ORL +2.2%, MIA +1.5% (Jaywalker7), WAS +1.0% (nelson,
  Ball, Bowl, Avatar); IND −0.8% (KidMonotone −0.18, −1.8 a game). The
  public playoff odds don't use it: `playoff_odds.simulate` takes
  `playoff_bonus` only from fair value.

### Outlook season and the market price (2026-10-27)

The user's aim, in their words: "realistic stock price series".

- **Outlook season.** The sale price averages the three projected seasons
  plus one more, two seasons past the last (`OUTLOOK_YEARS`): the year-three
  roster held as it is, everyone aged (young players up, old ones down),
  every pick up to then drafted. Holding the roster is what keeps it from the
  rejected version's drift to .500. Effect on 2026-10-27: −4.7% (MIL, aging)
  to +6.6% (CHA, young with picks), spread 2.27× → 2.17×.
- **Market price** = fair value × exp(beta·league mood + team mood), in
  `market_series` (nbn-api `routers/fair_value.py`). Both moods are
  mean-reverting; shocks are seeded on season, date and team (fat-tailed,
  unit variance) with GARCH(1,1) volatility, and a fair-value move is overdone
  by 60% and given back. Tuned on a synthetic 180-day season against real
  single stocks: daily sd 1.8% (real 1.5–2%), kurtosis 5.4 (5–10), |return|
  autocorrelation +0.07 (+0.1–0.3), pairwise correlation +0.22 (+0.2–0.4),
  price vs fair value ±6.5% typical. A stronger GARCH gave 23% days and 74%
  premiums and was rejected.
- Recomputed over the season's history on every write (`write_history`), so
  a rebuilt or late day carries forward. `price` in the API stays fair value;
  `market` is the new field. The page leads with the market price.
- **Replaced 2026-10-28** by a mood built from real results (below).

### fv5 (2026-10-28)

Five changes from a review of the page, all asked for by the user.

- **The sale saw no payroll.** The sale was ~94% of every value and priced on
  revenue alone, so a team deep in the tax sold like one under the cap. Now
  `SALE_PROFIT_WEIGHT` (0.25) of it is a multiple of the three seasons' mean
  profit, scaled so the average team sells the same either way. Profit varies
  far more than revenue (¥14M a season for CLE, ¥249M for CHI), so 0.5 was
  tried and rejected: it took LAC to 0.39× the league and the spread to 4.3×.
- **Contingent picks are resolved, not shared.** Each sim keeps its draft
  order (`simulate(draft_samples=)`, which draws nothing from the generator
  so the public odds don't change), and `pick_odds` runs 400 of them through
  `picks_conveyance.resolver.resolve_all`, the draft-night engine. CHI's
  top-4-protected 2027 first is DEN's in every sample; DET takes the better of
  its HOU/LAL swap.
- **Age curve fit.** `AGE_CURVE` was a guess (+3 a year at 22, −3 past 33).
  It is now NBN's own box scores: the year-on-year change in game score per
  36, 20-21 to 25-26, ~1,700 player pairs, at 1 OVR a point. That is +0.7 at
  22 and under, flat through the late 20s, −0.5 to −0.7 in the early 30s.
  ovr-history.json can't give this: its one yearly pair (May → August 2026)
  is mostly the new 2K edition taking a point off almost everyone.
- **Outlook reversion: measured, kept.** Reverting the outlook season to four
  seasons out instead of two moves no team more than 0.6% against the league
  with the fitted age curve, so it stays.
- **Valued as of opening night.** This season counts whole and the sale is
  three seasons out, so a price no longer drifts up ~8% a season from
  discounting alone.
- **Rejected: driving the market mood from the title futures** (how far
  members have moved a team's odds from the opening line). Built and taken out
  the same day: the user doesn't want futures bets moving these prices. The
  random moods stay as tuned. MEM's +16% over fair on 10-28 was one of their
  fat-tail days (about one in 33), not news.
- **Effect on 2026-10-28**, against the league average: OKC +20%, CHI and ORL
  +12%, MIL and MEM +10%; CLE and LAC −21%, WAS and SAC −14%, CHA −12%. The
  spread goes from 2.23× to 3.0×. Without the profit weight (age, picks and
  valuation date alone) it is 2.49×, PHX +9% to CHA −8%.

### A mood from real results (2026-10-28)

The random mood put MEM up 8.2% on 10-28 with no game and no news (two
fat-tail draws in four days, the second scaled up by the GARCH term), 17%
over fair value. The user asked for a mood based on real things instead.
`market_series` now sums, capped at ±10%:

- **news:** 60% of each fair-value move, fading 3% a day (kept from before);
- **form:** 1% per win in the last ten games above what the model expected
  going into them (projected win % the day before), up to ±6%;
- **streak:** 0.75% a game past three, up to ±3%;
- **glow:** last season's champion +5%, runner-up +2%, fading to nothing by
  game 41 (`title_glow`, from `playoff-brackets.csv`).

No random draws, no league-wide mood and no beta (the page's Beta column
went with it: without a league mood it only measured which teams played on
the same nights). Each day's parts are in the history as `mood_parts`, and
the page names the one that moved on a quiet day. On 10-28 the moods run
from IND −4.5% (0-4) to MIL +6.0% (4-0); MEM is +0.4%, and no team moved
more than 0.11% on that day without games.

### fv6 (2026-10-29)

The user asked what a price does over 10-15 seasons. A team's price is
bounded: it is recomputed from the current state each day, and market (0.5 to
2.0), brand (+24% at most) and strength reversion all cap it. A toy run of the
ledger's formulas puts a perennial champion at ~2.4-2.7x the league and a
tanker at ~0.4-0.6x, each reached in about six seasons.

What wasn't bounded was the league. Revenue was flat while payroll grew with
the cap, so the league's profit thinned every season, and the sale's profit
multiple, measured each run as league revenue over league profit, blew up as
it did (the toy put a dynasty at 5x the league in the season before profit
went negative, then every price jumped when the weight switched off).

- Revenue and arena costs grow with the cap past 26-27 (`fin.price_level`,
  in the ledger and every projected season); replacement salaries too.
- The valuation multiple holds at its 26-27 level; revenue carries growth.
- `SALE_PROFIT_MULTIPLE` is fixed at 3.04 (league revenue / profit on
  2026-10-29) instead of measured each run.
- The cap index alone moved every price −0.3% to −2.6% (LAC +1.4%) and the
  mean −1.6%, because the sale in 28-29 is two seasons of 5% revenue growth
  at a flat multiple instead of two of 6% multiple growth.

Then the user asked for a wider spread. Today's 3.0x was mostly LAC near the
floor; the top fills only as markets grow, over 6-8 seasons. Levers were
estimated on today's numbers: brand per title barely moves it (8%: 3.04x),
the profit weight moves the bottom more than the top (0.5: 3.9x), and the
flat ¥150M national TV share, ~37% of mean revenue, was what squeezed every
price toward the middle (moving ¥100M of it local: ~4.8x). Two were taken:

- **National TV goes local from 27-28** (`media_revenue`): ¥50M national,
  ¥180M × market local, against ¥150M and ¥80M × market through 26-27. The
  same at an average market. In the ledger too, from 27-28, so no history
  changes; the first 27-28 books will show small markets losing TV money.
- **`SALE_PROFIT_WEIGHT` 0.25 → 0.35.**
- **Effect on 2026-10-29**, with the cap index: spread 3.0x → 5.1x (4th best
  over 4th worst 1.78 → 2.19). PHX +50% → +68% against the league, MIL +35%
  → +50%; LAC −50% → −67%, WAS −33% → −46%, CHA −30% → −43%. The mean price
  is unchanged and the order follows market: DET and BOS, under 0.9, drop
  past SAC and CLE.

## Model v5 and fv8 (2026-11-28)

The user asked for more realism. Three changes, in the ledger and in fair
value together, so the season's prices were rebuilt once:

- **National TV is shared again.** ¥150M national and ¥80M × market local in
  every season (`media_revenue`). The NBA splits its national deal equally,
  and it is what keeps small markets afloat; the fv6 move to local TV made a
  small market look like a far worse business than any real team.
- **Team operations, ¥100M a season** (`TEAM_OPS`, in `TEAM_OPS` and
  `EXPENSES`; fair value adds it to `ops`). Before it the league's mean margin
  was 38% (26-27: ¥155M profit on ¥404M); after it, 14% (¥56M), with CLE, LAC
  and CHA losing money. It is flat, so it hits small markets hardest. Payroll
  era only, like every expense, so no valuation history moved.
- **Ticket prices follow demand** (`ticket_demand`, `priced_fill`). A
  season's price is TICKET × (1 + last season's average fill − the league's),
  within 0.85–1.20, and every point the price rises takes half a point off
  each game's fill. A team that sold out raises prices until it nearly
  doesn't; one in a rebuild cuts them. 26-27's base prices run ¥54 (CHA) to
  ¥221 (PHX), market included (`TICKET_PRICE`, market × demand × money level,
  before buzz). This does move gate, so the ledger's valuation history moved
  with it (flavor; the spread is unchanged at 2.6×). Fair value takes this
  season's demand from the ledger's last season, a later season's from the
  season before's projected fill (`ticket_multipliers`, `game_fill`).
- **The sale, retuned.** With profit a third of what it was and far more
  levered, `SALE_PROFIT_MULTIPLE` is re-measured at 6.37 (league revenue over
  profit on 2026-11-28) and `SALE_PROFIT_WEIGHT` drops 0.35 → 0.2, which
  keeps the spread about where fv7 had it: 4.3× against 3.8×, 4th best over
  4th worst 2.19 against 2.13 (0.35 would have been 8.1×). The mean price
  fell about 6% (148 → 139), since every team now pays the operating cost;
  the rebuild moved the whole season with it, so it is not a day's move.

**fv9, the same day.** CLE fell 27% on 2026-11-06 with no real news: a
ratings update raised its projected payroll ¥3M, the tax (it is deep in the
brackets, ~¥6.7 a ¥1) made that ¥21M, and the sale priced the loss at ~15×.
`SALE_LOSS_FLOOR` went 0.5 → 0.75, so a team losing that much is priced at the
floor (a buyer would cut payroll, not pay for the losses) and the day became
about −8%, the rest being the extra tax in the three projected seasons. Only
CLE is at the floor (59 → ~82); spread and mean unchanged.

**fv11, 2026-12-24: half the rating gap in a playoff series.** ORL showed 54%
title odds here and 41% on `/standings`. The simulation carried a team's
rating into the playoffs in full, but the best regular-season margin won none
of the six titles 21 to 26. Putting season margins through the sim's own series
odds, the 90 series fit best with 0.35 of the gap (log-likelihood −60.8, against
−64.9 at 1.0) and the 467 single games with 0.7. `PLAYOFF_CARRY` in
`playoff_odds.py` is 0.5, for the public odds and fair value both. The staff
edge is not shrunk: its 10.2 points a unit were set on what a point is worth in
the sim. On 2026-12-24's inputs: ORL's title odds 54% → 34% here and 43% → 25%
on `/standings`, its price −7.7%; every other team moved between −2.6% and
+2.2%. Nobody's odds of making the playoffs changed. Refit it when a
postseason is added.

**fv12, 2026-12-27: bench pay is a mean, not a median.** The UTA/BOS trade
(Irving) took CLE, TOR and PHX down 8%, and none of them were in it. A later
season's empty roster spots are filled at what the league's 6th to 8th men earn
(`replacement`), which was their median salary. It sat at a gap, and the trade
moved it from ¥8M to ¥9M, for every spot on every team, with tax on top for the
teams over the line. It is now the mean of the middle half: ¥7.86M to ¥8.04M.
The same day's moves: CLE −8.2% → −1.9%, TOR −7.7% → −0.9%, PHX −7.6% → −1.4%,
BOS +4.9% → +2.8%, UTA −3.9% → −5.4%. The season's rows were rebuilt.

## Open

- The constants above are first guesses. Tune them against the sanity checks
  on the reconstructed history before the page ships.
