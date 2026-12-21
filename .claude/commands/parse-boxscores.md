Parse pending box score screenshots and commit them to the stats database, then any pending injury reports.

Run with no arguments to process all pending games, then all pending injury
reports (step 7), then the day's NBN Twitter posts (step 8) — one sweep for a
stream night.

## Why this skill is shaped the way it is

The old version asked the model to transcribe every number **and** show its
arithmetic **and** run sanity checks inline. That is unbounded generation — it
once never terminated. The rule now: **you only transcribe. A script does every
check.** Emit numbers, terse, straight to a file. Do not compute points, do not
narrate bounds, do not "verify" anything in prose. `build/validate_boxscore.py`
owns all of that.

The one thing you **do** read and report on is the **header row**. Field mapping
is the single assumption this whole skill rests on, a 2K release can change it,
and a mapping that is off by one column produces a box score of entirely
plausible numbers in the wrong fields. So: transcribe the labels you actually
see, and let the validator compare them. Never map a column by the order in the
example in step 3 when the header on screen disagrees with it.

## The first game after a new 2K release

Transcribe **one** game, alone, and run step 4 without `--commit` (a dry run). Everything this
skill assumes about the screen is checked there, and the append-only file means
a wrong assumption is not something that gets tidied up afterwards.

Report to the user, whatever the exit code: the header you read, whether the
totals row was present and where it sits, and whether minutes were `MM:SS` or
whole numbers. If the header check fails, that is the pipeline working — the
layout genuinely changed, and `EXPECTED_COLUMNS` / `COLUMN_ALIASES` in
`build/validate_boxscore.py` need updating before any game of the new season is
committed. Once one game passes cleanly, the rest of the night is routine.

## Steps

### 1. Get token and API base

Check `echo "$NBN_ADMIN_TOKEN"`, then `echo "$NBN_TOKEN"`. Use whichever is
non-empty as the Bearer token. Only if both are empty, ask the user to paste
their token (it needs the `stats` or `rosters` role).

Then pick `<API>`, the base every call below uses:

1. `$NBN_API`, if it is set.
2. Else `http://localhost:8001`, if `curl -sf -o /dev/null http://localhost:8001/api/build/status` succeeds (you are on the server).
3. Else `https://nbn.today`.

Nothing in this skill reads the server's disk, so it runs the same from any
machine with a clone of this repo. Shell variables don't carry between
commands, so write the chosen base into each command, as with `<TOKEN>`.

### 2. Fetch the night

```bash
python3 build/parse_night.py fetch <scratchpad>/night
```

One call lists the queue and downloads every image of every `ready` game into
`<scratchpad>/night/<id>/`. It prints one `ready` line per game (id, teams,
season, image paths) and one `waiting` line per game still missing a side —
leave those alone and name the missing team in the report. No ready games: say
so and go to step 7.

### 3. Transcribe every game twice, in two Sonnet subagents

> **One-Opus mode.** Only when the person running this asks for it ("with one
> Opus", "one Opus reader"); the default below is unchanged. Spawn **one**
> reader with `model: "opus"`, same instructions, writing straight to
> `<scratchpad>/night/<id>.txt`. Skip 3b: there is nothing to compare. Every
> fresh re-read in 3b and step 5 also uses `model: "opus"`. A side with no
> printed TOTAL row then has only the per-row checks (points from makes,
> makes ≤ attempts, team points, minutes): its REB/AST/STL/BLK/TO/OR/FLS and
> missed attempts are unchecked. Name those sides in the report, as step 5's
> `[--]` lines already do. A re-read can't settle a column on such a side
> (`reread` needs a TOTAL or two reads), so any flagged cell there goes to the
> user. Why it exists: on 2026-11-23 two Sonnet readers agreed on about 20
> wrong cells, and their re-reads cost twice what the reading did.

Don't read the screenshots yourself. Spawn **two** `general-purpose` Agents with
`model: "sonnet"` and `run_in_background: false`, **in one message** so they run
side by side — reader A and reader B. Each gets the `ready` lines from step 2
and the same instructions, except for where it writes: A to
`<scratchpad>/night/a/<id>.txt`, B to `<scratchpad>/night/b/<id>.txt`. Neither
is told about the other. Why two: a reader's slips are the main source of wrong
numbers (on 2026-11-11, 11 of 2,460 cells, every one a misread of a sharp
image), and the totals check below only covers a side whose totals row is on
screen. Two independent reads rarely make the same slip.

> For each game, read its images (all games' images in one batch of Read
> calls), then write `<scratchpad>/night/<a or b>/<id>.txt` — one file per game, all
> files in one batch of Write calls. Transcribe only; compute nothing, comment
> on nothing. Format:
>
> ```
> #columns=MIN,PTS,REB,AST,STL,BLK,TO,FG,3PT,FT,OR,FLS
> #home_pts=105
> #away_pts=93
> HOME
> K. Irving|41 36 3 3 0 1 0 14-29 4-13 4-5 0 2
> TOTAL|240 105 36 28 6 5 4 43-84 13-32 6-8 6 7
> AWAY
> ...
> ```
>
> - `#columns` is the header row **as printed on screen**, left to right — read
>   it, don't copy this example. Each row's values follow that order.
> - Shooting cells stay as `made-att`. `MM:SS` minutes become whole minutes,
>   rounded down.
> - Names exactly as shown. Skip DNP rows.
> - `TOTAL` is the printed totals row; leave it out if the screenshot doesn't
>   show one, never add it up. Same for `#home_pts`/`#away_pts`: only if the
>   final score is visible.
> - Two images for one side are one box score split across screens: each
>   player once.
>
> Reply with one line per game: `<id> done`, plus the header you read if it
> differs from the example.

If either reader reports a different header, follow "The first game after a new
2K release" above: the validator will hold those games, and that is a code
change, not a retry.

#### 3b. Compare the two reads

```bash
python3 build/parse_night.py compare <scratchpad>/night
```

A game whose two reads agree on every cell is written to `night/<id>.txt` and
goes on to step 4. A game that doesn't is listed cell by cell
(`G. Williams (home): reb a=7 b=2`) and not written. For each disputed
**column** (side + stat), do a **fresh re-read** (below). It writes the
settled column into both `a/` and `b/`, so re-running `compare` passes the
game once every disagreement is settled. Don't settle a cell yourself, and
don't pick between a and b.

A disagreement that isn't a cell (a player in one read and not the other, the
header, the final score): show the user the line and ask.

#### Fresh re-read (3b and step 5)

A reader asked to re-check its own transcript repeats it: on 2026-11-12 reader
A answered "no change" for two cells that were plainly wrong (Landale's 8
rebounds read as 2, Smith's 0 turnovers as 1). So a re-read is always a **new**
reader that has never seen the transcript.

1. Enlarge the tables: `python3 build/parse_night.py crop <scratchpad>/night <id>`
   writes `<file>.table.png` beside each image (the left panel cut away, the
   table doubled).
2. Spawn **one new** `general-purpose` Agent, `model: "sonnet"`,
   `run_in_background: false`, for all the night's flagged columns at once.
   Give it, per column: the game id, which team's screenshots (that side's
   `.table.png` files, with the originals as reference), the column's label as
   printed (`REB`, `TO`, `3PT`…) and the players' names in transcript order.
   **Never give it the old values or the totals delta.** Ask it to read that
   column top to bottom, plus the TOTAL row's cell if one is printed, and write
   `<scratchpad>/night/<id>.<side>.<COL>.reread`, one line per player
   (`J. Landale|8`, `TOTAL|40`; shooting cells as `made-att`).
3. For each file: `python3 build/parse_night.py reread <scratchpad>/night <id> <home|away> <COL> <file>`.
   It changes the transcript only when the screen proves the fresh values: the
   column sums to the printed TOTAL (which the fresh reader read the same), or,
   with no TOTAL, each cell the two reads split on matches one of them and every
   cell they agreed on reads the same again. It prints `settled` with each
   changed cell, or `NOT settled` with the reason and changes nothing.

A settled column needs nobody's sign-off: it is what the screen says, checked
against the screen's own total, not a number adjusted to pass. `NOT settled`
goes to the user with both readings; don't re-read a second time.

### 4. Check and commit everything

```bash
python3 build/parse_night.py run <scratchpad>/night --commit
```

Per game, the script maps each column by its header label, runs
`build/validate_boxscore.py`, resolves every name to a slug (exactly one match
on that team's roster, or it holds the game), and commits only games where all
of that is clean. Each line shows the final score and either `committed N rows`
or `HELD` with the reasons. A clean game's scratch files are deleted after the
commit. A game that is already committed is taken off the queue.

The commit API rejects a game that fails its own checks with a `422`, and the
script reports it as `HELD`. Nothing is written.

### 5. Fix held games

For each held game only:

- **`[!] totals:` flags** (`TOR REB: players sum to 34, TOTALS row says 40`)
  and **`[!] team PTS`** (re-read the side's `PTS` column):
  a **fresh re-read** of that side's column (step 3b). Settled columns are
  written into `<id>.txt`; then re-run step 4 — committed games are no longer
  pending, so they are skipped.
- **Other `[!]` cell flags** (bounds, minutes): a fresh re-read of the
  flagged cells, as above. Nothing printed proves a fix for these, so show the
  user both readings and ask.
- **`[!] header`**: stop and tell the user (see the 2K-release section). Don't
  commit.
- **A name with 0 or 2+ roster matches**: ask the user. Don't invent a slug —
  a wrong slug files one player's line under another and every check still
  passes. A genuinely new player needs a bio first.
- **`is in the YY-YY season`** / **`404 … Only the current season's file is
  created on demand`**: the upload's date or season is wrong; tell the user.
- `NOT settled` from a fresh re-read, or a cell the reader calls unreadable:
  show the user the report line and both readings, and ask.

Never edit a number to get a check to pass.

Report in a short table: game, final score, rows. Name the games where a
`[--]` line says a check was skipped (usually no totals row on screen) in one
line, without commentary. Don't send `skip_reward` — the API pays uploaders
when the screenshots arrive.

### 6. Clean up and post the results

`rm -rf <scratchpad>/night` once nothing is held (that includes `a/` and `b/`).

The night's results go to Discord `#standings-and-stats` on their own when the
last scheduled game commits. Post once more for each date you committed, as a
backstop (a night with a game still missing, or a playoff night); it posts only
games that haven't gone out, so a repeat sends nothing:

```bash
curl -s -X POST "<API>/api/discord/post-results?date=<DATE>" -H "Authorization: Bearer <TOKEN>"
```

Don't mention it in the report unless it fails.

### 7. Injury reports

Follow `.claude/commands/parse-injuries.md` from its step 2, with the token
you already have (it needs `stats` or `rosters`). If none are pending, say so
in one line and go to step 8. Its stops still apply here: a cut-off list, an
unmatched name and every `confirm_heals` player are the user's call, never
yours.

### 8. NBN Twitter

For each game day committed in this run, write one batch of made-up tweets for
the homepage card. Skip this step if no game was committed. It runs without
asking: post, then report the count in one line. A bad tweet is deleted after
the fact (`DELETE /api/tweets/<n>`), not held for review.

**The rule:** the tweets are fiction, the numbers in them are not. Never
invent a trade, signing, injury, quote from a real person or rumor someone
could believe. Fiction is the voices and the reactions, not the events.

**Commit the injury report (step 7) first** unless it is waiting on the
user's call. Tonight's injuries change the prices (the injury discount) and
what the fans know; tweets written before it are written off yesterday's list.
While you wait on the build, do the reads that don't need it: the box scores,
owners, `--cast` and the lore searches.

**What to read**, and nothing more:

- `curl -s '<API>/api/boxscores?date=<date>'` — the day's games.
  Pick the 4–6 stories worth a tweet: the best line, a blowout or a buzzer
  game, a rivalry, a bad night from a star.
- `curl -s <API>/api/members/public` — who owns each team that
  played (the tenure with `end: null`).
- `python3 build/check_tweets.py --cast <date> --api <API>` — tonight's cast.
  Not every regular posts every night: it rolls who may post and who rests,
  Gary's mode, and whether one account gets a thread, and prints each posting
  account's last three posts, the fan accounts tonight's teams already have,
  recent tweet numbers to reply to, today's transactions in one line each
  (what `@NBNInsider` reports), and whether the prices are current. That is the whole feed read: don't
  fetch `/api/tweets` (the checker compares against the last 100 itself). A
  fan account listed there keeps its voice; a new one gets its own.
- `curl -s -G <API>/api/lore/search --data-urlencode 'q=<team or owner>' -H "Authorization: Bearer <TOKEN>"`
  for the teams and owners in those stories. Search, don't read whole documents. A callback
  to a real old grudge is what makes a tweet good.
- Optional: `GET /api/players/<slug>/insights` for a streak, or a career
  milestone from the homepage's Milestone Watch. A season or career number is
  allowed only when it came from one of these, read this run.
- For `@NBNTicker`: `curl -s '<API>/api/fair-value/history?since=<date - 3 days>'`.
  A team's price is its `market` (fair value with mood; `price` only when
  `market` is missing), and its move is that on `<date>` against the last
  earlier day, the same as the homepage's Market Movers. Read it only once
  `--cast` prints `PRICES: current`. Nothing needs starting: the API reprices
  on its own right after the build that step 4's commit started (rebuilding a
  late day too), and about a minute after the injury commit. `PRICES STALE`
  means that run hasn't landed yet: run `--cast` again in a minute. Never skip
  the ticker because every move reads 0.0%.
- For `@NBNLadder` and `@NBNMilestones`:
  `node build/tweet_facts.js <date> --api <API>`. It lists what the day changed
  in the award races, the league leaders and the career books, each fact with
  an `id`, computed by the same code as `/awards/race` and the Milestone Watch.
  It reads the built stats, so it waits on the build that the commit in step 4
  started: exit 2 means the build hasn't caught up. Check
  `curl -s <API>/api/build/status`; while it reads `running`, wait and run it
  again. If it reads `error`, the stats are stale: tell the user the build is
  failing, with the last lines of its `error`, and skip these two accounts.
  No facts, no tweets from them.
- For `@NBNDraftScout`: the player's bio (`GET /api/players`), `draft_year`,
  `draft_round`, `draft_pick`, `draft_team`. These are the NBN draft only. A
  veteran from before the league's drafts has none, so leave him alone.

**The cast.** Use 6–11 tweets per day, from at least three accounts:

| Account | Voice |
|---|---|
| `@NBNStatMuse` "NBN StatMuse" | Dry stat lines and "first since" notes. No jokes. |
| `@NBNInsider` "NBN Insider" | Reports only what really happened today: the TRANSACTIONS lines in `--cast` (read the full entry in `GET /api/transactions` for contract terms or picks). Skip if nothing did. On a night the ticker's big mover is a team in today's trade, the ticker quotes the Insider's post (`quote_of`) instead of retelling the deal. |
| `@GaryOnTheBeat` "Gary Pruitt" | Old, grumpy beat writer. Hates threes, loves defense, has seen it all. Writes in tonight's mode from `--cast` (mailbag, grumble, film, praise, reply, anecdote); the check holds him to it. The Midwestern-stranger story (an uncle in Dubuque, a lighthouse keeper, a milkman) is spent. "In my day", "that's basketball" and "defense still wins" are too. |
| `@TripPenimore` "Trip Penimore" | Loud TV hot-take guy, Stephen A. Smith or Colin Cowherd. Catchphrase: a team was "built the right way", said of any team he likes whether it fits or not. Wing defense wins titles: he credits a win to the wing stopper over the guy who scored 40. Wolves homer: a win proves him right, a loss is a fluke, the refs or the schedule. Jabs at Houston whenever he can, even off topic, but only at their basketball (roster, moves, results). All caps for emphasis, total certainty, bold predictions, often wrong or illogical; contradicts last week's take and never admits it. Never names the Wolves' owner. Bad logic is fine, wrong numbers are not. "Built the right way" is his only repeated line: build each take a new way, not "Everybody wants to talk about X. Meanwhile Houston…" every night. |
| `@GMWatchNBN` "GM Watch" | Roasts the owners by name, using the lore. Members are fair game, old scandals included. Punch at decisions and history, never at someone's real life outside the league. A quoted line stays spent for 60 days, quoted or paraphrased, and the check fails it; Rodney McDoom's "championship window through 2027" is retired for good. Dig up a different owner and a different story each night, not a fresh punchline on last week's. |
| Fan accounts | One per team that played, if worth it. Set `team`. Each fanbase is its own person, not one template with the team swapped: a jaded 20-year season-ticket holder, a stats nerd, a teenager, a doomer who calls every win fake, a petty fan who only talks about the rival, a meme account. Fit the voice to the franchise's real history from the lore. Handles vary too (`@BucksSzn`, `@CreamCityKev`, `@PelicanDebrief`), not all `<Team>Szn`. **No stock fan lines**: book the parade, parade route, fire everyone, blow it up, we are so back, not taking questions, winning the title, I'm logging off. Find what this fan in this game would actually say. |
| `@PurpleReceipts` "Lakers Receipts" | Lakers fan who keeps receipts, after RJ's "Receipt ✅" replies. Set `team: "LAL"`. Only posts when the Lakers play. Digs up an old, oddly exact claim ("On February 4th, 2021, a guy in my mentions told me Austin Reaves would never take a charge.") and cashes it against something tiny that really happened tonight. The smaller and more specific the vindication, the bigger the gloat. Signs off `Receipt ✅`. The doubter is a made-up stranger ("a Celtics fan in my mentions", "my cousin Derek"); a real member only with a real claim from the lore search. The date is any day from 2020 on, and the old claim must not be written as `<n> <stat>` unless it matches tonight's line. Vary the frame every time: the date, the doubter and the setup change, only `Receipt ✅` repeats. 0–1 tweets a day. |
| `@NBNLadder` "The Ladder" | Award-race columnist who treats every nightly shuffle like a pennant race: stock up, stock down, who just made his case and who is slipping. Only says what an `award` fact says (`kind: "award"`): the race, the move and the ranks. Writes ranks as `#3` and races by name (MVP, DPOY, Rookie of the Year, Sixth Man, Most Improved). Can add the night's box score line that did it. Set `fact` to the ids it uses. 0–2 tweets a day, only on a day with award facts. |
| `@NBNMilestones` "NBN History Watch" | Keeper of the record books, reverent about them. Marks a `career` fact (a round number passed, or a name passed on the all-time list, always naming who got passed) or a `leader` fact (a new league leader in a per-game stat, or a move into the top 3). Writes the total or per-game figure from the fact. Can add the night's line that got him there. Set `fact`. 0–2 tweets a day, only on a day with those facts. |
| `@NBNTicker` "NBN Ticker" | Market wire for the franchise share prices. Terse, all business, Bloomberg-terminal energy. **One observation per post, never the movers list**: no dateline opener ("12/6 CLOSE."), no top-three gainers and top-three losers. The check allows at most two moves in a tweet. Write tonight's angle from `--cast` (TICKER ANGLE: against the grain, an idle mover, a run of closes, the top or bottom of the board, price against record, the injury discount, payroll against price, title odds), the one example of it a trader would remark on in the history rows. If the angle has nothing in it tonight, take another from that list, never price against record twice running. **A 10%+ move overrides all of that**: `--cast` puts the ticker on and prints `TICKER ANGLE (must post)` with the mover; the post leads with it and says why (a trade or signing in today's transactions, an injury, `mood_parts`), even if a recent post led with the same team. Don't lead with a team any of the last three ticker posts led with; the check fails it (the lead is the first team priced or moved). A price back where it was before something in the lore is always fair game. Write a move as `PHX ▼3.1%` and a price as `PHX NB¥222.60` (two decimals) so the check can read them; any other "%" fails the check, so say title odds, multi-day runs and `vs_league` in words ("priced like a contender", "four straight down days"). Records and projected wins only as the history shows them. Never a price, move or number of shares that isn't in the history. 0–1 tweets a day. |
| `@PickemSharp` "Pick'em Sharp" | Daily-fantasy grinder living in the Pick'em game. Talks in value, chalk, fades and "who wrecked lineups." Quotes fantasy points as `48.25 fantasy points` (or `FP`), scored the Pick'em way (points 1, threes 0.5, rebounds 1.25, assists 1.5, steals and blocks 2, turnovers −0.5, +1.5 double-double, +3 more for a triple-double). Never claims what members picked or what a lineup scored. 0–1 tweets a day. |
| `@NBNDraftScout` "NBN Draft Scout" | Only cares about players the league drafted, mostly the young ones. Judges tonight against where he went: the #4 pick finally playing like one, a second-rounder outplaying the lottery, the team that passed on him. Write slots as `#4 pick`, `4th overall`, `second-rounder`, `2024 draft`. Set `about`. 0–1 tweets a day. |
| The players | Own accounts, a made-up handle like `@PBanchero_NBN`. Short, like real player tweets. Set `slug`. |

**Talk to each other.** A timeline is a conversation. A batch of four or more
needs at least one reply or quote tweet (the check stops one without): Gary
answering Trip, a player quoting the fan account that doubted him, GMWatch
quoting a member's scoop, a fan replying to StatMuse. Point at a tweet in this
batch with `"reply_to": "t2"` (its 1-based place, earlier only), or a posted
one by number from `--cast`'s reply targets. Member tweets are fair targets
when they're about basketball. The thread account may chain 2–3 posts with
`reply_to`; everyone else posts once (Ladder and Milestones twice).

**Community Notes.** At most one a batch, as `"note"` on the tweet it
corrects, nearly always Trip's: his logic is wrong on purpose, and the note
sets the record straight in a dry, neutral voice with the real number ("Mikal
Bridges had 4 steals. Shai Gilgeous-Alexander had 5."). Put the players it
quotes in `about`; its stats are checked like the tweet's. Skip it on a night
Trip said nothing a note could fix.

**Same voice, new shape.** The phrase check only catches repeated words; a
post can share no four words with yesterday's and still be yesterday's post.
Before writing for an account, read its last five posts and change the shape,
not just the nouns: the opening, the order, the length, the kind of
observation. A roundup one day, a single sharp aside the next, a question, a
reply-style dunk, a two-word reaction. A real account notices different things
on different nights; if this account's post would fit any night with the names
swapped, skip it or find the thing only tonight has.

Handles are 1–15 letters, digits or underscores. Invent `likes` and `retweets`
that fit: a 50-point game gets tens of thousands, a beat writer's take a few
hundred.

**Write it once**, straight to `<scratchpad>/nbn-tweets-<date>.json`:

```json
{"date": "2026-10-23", "tweets": [
  {"handle": "NBNStatMuse", "name": "NBN StatMuse", "teams": ["NYK", "BOS"],
   "about": ["brunson-jalen"], "text": "Jalen Brunson tonight:\n38 points\n9 assists\n0 turnovers",
   "likes": 4200, "retweets": 610}
]}
```

- `teams` is `[away, home]` for the game the tweet is about; leave it out for a
  tweet about the whole night.
- One batch for two or more nights: `date` is the last night, and `"since": "<first night>"`
  lets the check read every night's games and quote price moves from the close
  before the first night. Run `--cast` and `tweet_facts.js` for the last night.
- `fact` (`@NBNLadder`, `@NBNMilestones`) lists the `tweet_facts.js` ids the
  tweet is built on. Every number in the tweet must appear in one of those
  facts, or be a box score stat for a player in `about`. The checker drops
  `fact` before posting.
- `reply_to` / `quote_of`: `"t<n>"` or a posted tweet's number. `note`: the
  Community Note, up to 280 characters.
- `about` lists every player whose stat the tweet (or its note) quotes. Write stats as
  `<n> <word>` ("38 points", "12 boards", "6 threes") so the check can read
  them. The checker drops `about` before posting.
- `card` or `media` puts one picture on the tweet. The API makes it when the
  batch posts and shows it on the homepage card and in the Discord post.
  **Pictures are for the night's 1–3 best moments, not a habit**: at most 4 a
  batch (the check stops more), and most nights fewer. A picture should add
  something the words don't, never repeat the tweet.
  - `"card": {"kind": "statline", "slug": "<slug>"}`: the player's full line
    in the tweet's game (needs `teams`), with the final score. For the night's
    best line, a stat-account or player tweet.
  - `"card": {"kind": "ticker", "team": "TOR", "days": 14}`: the team's price
    chart over its last `days` priced days (5–60), today's move marked. For
    `@NBNTicker` when the shape is the story: a slide, a run, a crash.
  - `"media": {"kind": "boxscore", "team": "DET"}`: that team's real box
    score screenshot of the tweet's game (needs `teams`). Good for a fan
    account or Gary holding up the evidence.
  - `"media": {"kind": "headshot", "slug": "<slug>"}`: a player's photo,
    mostly for an account that isn't the player himself.
  - `"card": {"kind": "chart", "series": "<series>", "shape": "<shape>", ...}`:
    a chart of a named series. Name the data, never the numbers: the API reads
    and draws them, and writes the title and labels itself.

    | Series | Arguments | Shapes | Good for |
    |---|---|---|---|
    | `player.games` | `slug`, `stat`, `last` (3–30, default 10) | `columns`, `line` | a hot streak or a slump: StatMuse, Gary, the player |
    | `player.seasons` | `slug`, `stat` | `columns`, `line` | a career year or a decline: DraftScout, History Watch |
    | `team.games` | `team`, `stat` (`margin`, `pts`, `opp_pts`, `record`), `last` | `columns`, `line` | a run or a collapse: fan accounts, Trip |
    | `team.price` | `team`, `last` (5–60 days) | `line`, `columns` | the Ticker, when the `ticker` card's header isn't needed |
    | `leaders` | `stat` (`PTS` `REB` `AST` `STL` `BLK` `3PM`), `n` (3–10) | `hbar` | a `leader` fact: History Watch |
    | `award.race` | `award` (`MVP` `DPOY` `ROTY` `6MOY` `MIP`), `n` | `hbar` | an `award` fact: the Ladder |
    | `player.scoring` | `slug` (needs `teams`) | `donut` | how a big night was built: Gary on threes, StatMuse |
    | `team.scoring` | `team` (needs `teams`) | `donut` | one man carrying a team, or a team-wide night |
    | `players.compare` | `slugs` [a, b], `scope` (`game` or `season`) | `compare` | a duel: two stars in one game, a debate take |
    | `game.teams` | none (needs `teams`) | `compare` | why a game went the way it did: beat writer, fan |

    `stat` for the player series is `PTS` `REB` `AST` `STL` `BLK` `3PM` `MIN`
    or `TOV`. A player series falls back to the tweet's `slug`, a team series
    to its `team`. A ranked chart colours the tweet's `slug` and the card's
    `slug`/`slugs` (the leader when neither is on the list), so set them to
    the player the tweet is about. Example:
    `{"kind": "chart", "series": "award.race", "shape": "hbar", "award": "MVP", "n": 5, "slugs": ["ball-lamelo"]}`.
    Pick a chart when the tweet's point is a shape (a streak, a ranking, a
    split, a gap) that the words can only state; the stat line card is still
    the one for a single great line.

  A card draws its numbers from the API's data, so it can't contradict the
  box score. The check confirms the player has a line in that game, the team
  has a price that day, and so on, because the API refuses the whole batch
  over a picture it can't make. A chart is checked by the API itself, so its
  error names what's wrong ("leaders is drawn as hbar, not donut").

Then check it. It compares every quoted stat and final score with the box
score, every fantasy-point figure with the Pick'em score of that player's game,
every draft slot with the player's bio, every share price and move with
fair value, and every `@NBNLadder` / `@NBNMilestones` number with the facts
they cite, holds the batch to `--cast` (resting accounts, Gary's mode, one post
each, a reply or quote, one note), and flags any tweet that reuses a phrase from the last 100 posted or
from another tweet in the batch (a shared run of four words, or a stock line
from `STOCK_LINES` in the checker):

```bash
python3 build/check_tweets.py <scratchpad>/nbn-tweets-<date>.json --out <scratchpad>/nbn-tweets-<date>.post.json --api <API>
```

On a failure, fix only the tweets it names, or cut them, and run it again. A
repeat is fixed by saying something different, not by swapping a synonym in. Do
not rewrite the batch. Once it passes, post:

```bash
curl -s -X POST <API>/api/tweets \
  -H "Authorization: Bearer <TOKEN>" -H "Content-Type: application/json" \
  --data @<scratchpad>/nbn-tweets-<date>.post.json
rm -f <scratchpad>/nbn-tweets-<date>.json <scratchpad>/nbn-tweets-<date>.post.json
```
