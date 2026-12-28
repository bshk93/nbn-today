# Discord integrations — the feeds and the anti-dump gates

Detail split out of `CLAUDE.md` on 2026-08-24. Every path between the API and
Discord lives here. The load-bearing requirement across all of them is
negative — **no channel may ever receive a dump** — so read the gates before
adding a caller.

## Discord transaction notifications

`routers/discord_notify.py` posts an embed to Discord for every **live**
transaction, using the existing `DISCORD_BOT_TOKEN` (same channel-post endpoint
as `misc._notify_join_discord`). Set `DISCORD_TXN_CHANNEL` in `.env` to the target
channel id; **unset, the module is a complete no-op**, so it is safe to deploy
before the channel exists.

**Delivery lives in `routers/discord_transport.py`**, shared with `fa_notify`
(below). One paced queue and one worker process-wide: two modules each pacing
themselves correctly would still collectively exceed Discord's rate limit. The
burst cap is keyed **by channel**, so a runaway on one feed can't silence
another, and each module sizes its own. `transport.send` takes a callable
payload built only *after* the gates pass — a transaction embed loads every
player bio, and refusing a message has to stay cheap.

The load-bearing requirement is negative — *the channel must never receive a
dump*. 1,935 of the ledger's 2,241 entries are backfill, so any path that iterates
it and notifies would fire ~2,000 messages and rate-limit the bot. Three
independent gates enforce that; all three must be defeated at once for a flood:

1. **Call-site opt-in.** Only the two live submit paths (`POST /api/transactions`,
   `POST /api/self/renounce`) call `notify_transaction`. `_append_transaction` is
   deliberately *not* the hook — it's also the append path for `_append_historical`.
   There is no startup, replay, migration, or scheduled hook that notifies.
2. **Freshness.** A transaction whose `created_at` is older than `MAX_AGE_SECONDS`
   (300s) is never announced. This makes replaying old entries structurally silent
   regardless of caller intent.
3. **Burst cap.** `MAX_BURST` (250) messages per `BURST_WINDOW` (900s), plus a
   `MAX_QUEUE` (400) backlog ceiling. A runaway loop posts 250 and then goes quiet
   with a log line.

**Sizing gate 3 is measured, not guessed** — get this wrong in either direction and
you either spam the channel or silently lose a busy day. From the real ledger:
busiest single day **52** live transactions (2026-06-21), tightest actual 10-minute
burst **19**. Draft day is expected to beat both (~30 pick signings plus trades,
50+). An earlier 20/300s setting would have clipped that real 19-transaction burst.
`tests/test_discord_notify.py` pins those figures, so if league activity outgrows
them a test fails rather than messages quietly going missing.

**Delivery is a paced queue, not a thread per message.** Discord rate-limits channel
messages at roughly 5 per 5 seconds; firing a draft day's worth concurrently would
429 most of them, and a dropped announcement is worse than a late one. A single
daemon worker drains `_queue` at `SEND_INTERVAL` (1.25s, ~4 per 5s) and honours the
`retry_after` Discord returns, retrying up to `MAX_RETRIES`. A 4xx that isn't a rate
limit (bad channel id, bot not in the guild, missing Send Messages) fails fast — it
won't fix itself. A draft day drains in about two minutes.

`tests/test_discord_notify.py` proves each gate independently — including that
replaying all 2,241 entries sends zero messages, and that a 429'd message is
delivered rather than dropped.

**Contract shorthand mirrors `teams/team.js`'s `summarizeContract`** — `2+1 PO`,
`1 NG+1 TO`, tags PO/TO/NG. Divergent shorthand for the same deal is worse than
none, so `_contract_str` reimplements that function's rules, including treating a
trailing UFA/RFA line as the hold the deal *rolls into* rather than a contract year
(counting it would inflate the total on every deal that has one). Contract-carrying
types also get a `Year by year` field: a code block of per-season figures with
option/non-guaranteed years labelled.

**Offer sheets name the destination, never an arrow.** `details.teams` is stored
`[offering, retaining]`; joining them with `→` stated the opposite of what happened
on a non-match, where the player leaves for the *offering* team. `_headline_team`
resolves whoever actually ends up with the player, and the roles are labelled
("CLE offering · SAC incumbent") rather than implied by ordering.

Enqueueing happens outside the API lock, after the roster write and ledger append
are already committed: Discord being down must never delay or fail a transaction.
Forced transactions (`force: true` overriding a failed check) are posted with the
overridden check names and a distinct colour — the override is already in the ledger
as `_forced_checks`, this just surfaces it. Owner self-serve moves are marked in the
footer via `details._source`.

## PDC free-agency Discord feeds

`routers/fa_notify.py` (spec: `docs/pdc-free-agency-spec.md` § 9) posts the FA
pipeline's events to two channels with deliberately different appetites:

| Channel | Env var | Gets |
|---|---|---|
| `pdc-alerts` (private) | `DISCORD_PDC_CHANNEL` | Everything: offer submitted/resubmitted with a **diff vs the version frozen at the remand**, remands with their note and conflict flag, voids/restores with the head's reason and the terms removed, mode changes, rounds, clock start/expiry, finalize totals |
| `fa-news` (public) | `DISCORD_FA_NEWS_CHANNEL` | **FFA mode only**, and only clock events: clock started, window closed, and window extended/reopened by the head |

Each is inert without its own env var, which is how it rolled out (module, then
private channel, then public last).

**The result is the one exception, and it is not from `fa_notify`.** When the
FAC head declares a winner, the signing it writes is public, and nobody posts it
by hand. So `declare_winner` posts one line to `fa-news` through
`roster_move_notify.announce_fa_result` ("The Orlando Magic sign Blake Hinson —
1+1 TO · $3.7M."; an offer sheet also names the team that can match). A QO win
goes through `apply_accept_qo`, which announces it the same way. The embed is
sent with `relay_to_roster_log=True`, since the relay skips bot posts in
`fa-news`. Until 2026-10-08 neither happened: a declared signing reached only
`#roster-log-nbn-today`.

**Outcomes ping the team.** The declared signing, a QO win and an agreed
extension (`poext_notify`) each end with the team's Discord role mention, on its
own line; an offer sheet pings both teams, since the incumbent has to decide. The
role ids are `TEAM_ROLE_IDS` in `discord_notify.py`, and `with_team_pings` sets
`allowed_mentions` to exactly those roles. Other #fa-news posts (the team's own
moves, FFA clocks, waivers) ping nobody. Added 2026-10-20.

**No team abbreviation and no `$` may ever reach `fa-news`** — that a team is
bidding is committee information. This is enforced by signature, not by care:
`_news(slug, text)` is the only function that can reach the public channel and
it cannot be handed an offer. `tests/test_fa_notify.py` asserts it against
rendered output.

**How long an FFA window runs is the head's setting** (`PUT /api/fa/ffa-window`,
default 24h, 1–168), not a constant and not a rulebook rule. It is read in exactly
one place — `_start_ffa_clock`, which stamps `deadline` *and* `window_hours` onto
the player's clock — so a change applies to clocks started from then on and to
nothing already running: it can't move a deadline a team is bidding against, and
shortening it can't retroactively close an open window. Every string naming a
length (the § 8.1 refusal, both § 9.2 posts, the dashboard) goes through
`ffa_window_label` on *that clock's* stamp, never the current setting. Don't add a
reader of the setting anywhere else.

**One named exception, and only one: `POST /api/fa/players/{slug}/ffa-extend`**
(head-only, required reason). It moves *one* player's deadline — the thing the
setting may never do — and is safe for the reasons the setting isn't: one player,
by a named actor, with a reason, announced on both channels before anyone can act
on it. It works on a lapsed clock as well as a live one (extending from
`max(now, deadline)`), recomputes `window_hours` so `ffa_window_label` keeps
describing the window that actually ran, and clears `closed_posted` so a revived
window's second expiry is still announced. `_start_ffa_clock` is untouched and
still reads the setting exactly once.

**Extending is not reopening, and confusing the two loses a round of votes.**
`PUT /api/fa/players/{slug}` with `status: "open"` clears `ffa` and mints a fresh
`round_id` — a deliberate *second* window, with ballots already cast left in the
old bucket. `ffa-extend` keeps `round_id`, the offers and the ballots, and only
buys time. Both are on the player view's "FAC Head controls" (`windowControls` /
`extendModal` in `committees/pdc/index.html`), and the Open button confirms what it will
discard when a clock exists.

Expiry has no scheduler (§ 4.1) — `free_agency._sweep_ffa_expiry` announces from
whichever read request first observes a deadline has passed, stamping
`ffa.closed_posted` under the lock *before* sending so simultaneous observers
produce one post. Nothing consults that stamp for offerability, so it can't
reopen a player; and a window that expired more than a day ago is stamped but
never announced.

## TRC alerts

`routers/trc_notify.py` posts to the private `#trade-vote` channel
(`DISCORD_TRC_CHANNEL`; it was `trc-alerts` from 2026-09-29 until 2026-10-01,
when the committee asked for the move), the TRC analogue of `pdc-alerts`. The bot
sees `#trade-vote` through the TRC Discord role. `DISCORD_TRC_MIRROR_CHANNEL`,
if set, gets a copy of every alert; it points at `trc-alerts` so the
commissioner, who isn't in `#trade-vote`, still sees them. Unset it to stop the
copies.
It posts twice per trade, at the two points where the committee has something
to do: **ready for a vote** (every team has agreed; with the legs and live
legality) and **ready to finalize** (third approval in). Nothing on proposal,
on individual votes, or on reject / withdraw / finalize — decided 2026-09-29.

**Voting from the post.** The ready-for-a-vote post carries two emoji-only
buttons, 👍 and 👎 (`trc_notify.vote_buttons`). A click reaches
`/api/discord/interactions` as a component interaction and is handled by
`routers/trc_discord.py`: the clicker is matched by their linked Discord id
(`/link`) and must hold `trc`. The click is the whole vote (decided
2026-09-29): it goes through `ballot_trade_request` with the fixed note "Voted
from Discord", so it is the same record as a site vote. Every reply is
ephemeral. Changing a vote is clicking the other button. Pinned by
`tests/test_trc_discord.py`.

**The finalized trade goes to #transactions** (`DISCORD_TRADES_CHANNEL`), the
league's public record of trades, as a card with "Who won?" vote buttons
(`trade_votes.post_trade`). The votes show on `/trades/`, with names. Rules and
what #roster-log copies: `nbn-api/docs/discord-and-twitch.md` § "Trade votes".

A "releases" block appears only when the trade carries a release
(`docs/trc-trade-pipeline.md` decision 12). Each release also opens the waiver
wire like any other, so #waivers gets its usual post.

The number is counted per league year and assigned when the trade is
finalized, not when it was proposed (`trade_numbers` in `trade-requests.json`,
stamped on the request as `finalized.trade_number`). 26-27 continues from the
51 trades numbered by hand before 2026-09-29; every later year starts at 1. The
ledger entry's description is the same "Trade 52".

**This is the only number members see** (decided 2026-09-29). Until a trade is
finalized it is named by its teams — "LAL ⇄ UTA trade — ready for a vote" in
trc-alerts, the inbox, and the Discord vote replies (`trc_notify.trade_name`).
A request also has its own `number`, the order it was submitted in, but it is
internal: showing it made the first request read as "Trade #1" next to a
#transactions count at 51. Don't put it back in anything a member reads. The
#roster-log relay copies this post, so the `apply_trade` embed in
#roster-log-nbn-today (`DISCORD_TXN_CHANNEL`, the record of everything done on
the site) keeps its do-not-relay marker, or #roster-log would get it twice.

Same gates as the PDC feeds: a no-op while the env var is unset, the shared
paced queue with its own burst cap (60 per 15 minutes), and it never raises.
The calls are in `routers/trade_requests.py`, after the write. Pinned by the
trc-alerts block of `tests/test_trade_requests.py`.

## The #roster-log mirror

`routers/roster_log_relay.py` is the one place the API **reads** Discord. It
polls `#fa-news`, `#transactions`, `#waivers` and `#roster-log-nbn-today` every
60s and reposts new **parent** messages into `#roster-log`
(`DISCORD_ROSTER_LOG_CHANNEL`) verbatim, replacing the hand-copying that fed that
channel. Bot posts are relayed per source: skipped on `#fa-news` (our FFA clock
posts aren't sheet changes; the humans there post the signings, renounces, team
options and guarantees, and all of those go through untouched), relayed on
`#roster-log-nbn-today`, whose embeds are collapsed to text. Each entry lands as a
bare card (description + colour, no title or source label) purely so consecutive
entries have an edge. The same event arriving from two sources is relayed twice on
purpose.

It relays, it never interprets — no summarizing and no deciding whether a message
"is" a transaction, because a human enters what the line says. Full rules, the
four anti-dump gates, and the admin endpoints for carrying an older message
across (`GET/POST /api/roster-log/*`) are in `nbn-api/CLAUDE.md`.

**Per-transaction opt-out.** The office form at `/transactions` has a "Also post
to #roster-log" checkbox, **off by default** — most transactions are typed into
#roster-log by hand as part of working them, so mirroring by default would
double every one up. Checking it sends `relay_to_roster_log: true` on
`POST /api/transactions`; `discord_notify` stamps the decision into that
transaction's embed footer rather than storing it anywhere the relay would have
to look up separately, and the relay's `_opted_out` reads it back off the same
message it's already relaying.

A trade finalized by the TRC keeps the marker too. It reaches #roster-log
through its #transactions post instead (§ TRC alerts).

## Owner moves on the site

An owner used to make a move and then post it in Discord by hand, and that post
was the league's news. When the owner makes the move from the team page's ⋯
menu instead, nobody posts it, so the site does. `routers/roster_move_notify.py`
posts one plain line in the league's own wording ("The Milwaukee Bucks stash
the draft rights to Vsevolod Ishchenko."), no dollars, to the channel the
humans used for that move:

| Move | Channel |
|---|---|
| Renounce, team option (exercise or decline), two-way conversion, rookie-scale signing, stash | #fa-news |
| Release | #waivers, via `waiver_notify.notify_waived` — it opens the claim window and says so |
| Void | #waivers (decided 2026-09-30) |

The difference between the two channels: a **waived** player is still under
contract and can be claimed (§ 5.1), and a void is a release with nothing owed,
so it sits with them. A **renounced** player had only a cap hold, so he is a
free agent (§ 3.10), which is free-agency news.

Each move reaches #roster-log **once**, by whichever route is relayed:

- **#fa-news moves:** the relay skips bot posts in #fa-news, so the self-serve
  routes send their transaction embed with `relay_to_roster_log=True`
  (`_notify_self_serve` in `transactions.py`). #roster-log gets the embed's
  text, which carries the contract year by year.
- **Release and void:** #waivers is relayed, so the line there is what
  #roster-log gets, and the embed keeps its do-not-relay marker.
- **An awarded waiver claim:** applied by the waiver sweep (or a PDC ruling),
  never by the dispatcher, so nothing posted it until 2026-10-17 (MIA's claim
  on Jaxson Hayes reached no channel that #roster-log reads).
  `waivers._announce_claim` now sends the `waiver_clear` entry as a
  transaction embed with `relay_to_roster_log=True` ("MIA — Waiver Claim").
  The #fa-news "claims have closed" line names the winning team too. A player
  who clears unclaimed gets only that #fa-news line, since nobody's roster
  changed.

The office form announces only voids (like releases, which it always has).
An office-entered renounce or option is usually recording something a human
already posted, so it stays quiet. Pinned by `tests/test_roster_move_notify.py`.

## Trade Block Discord notifications

The trade hub's desk (`/trade/#desk`) saves every change as it's made, so it
never posts per save. Once something has been listed or taken off, it shows
what changed since the desk loaded (or since the last post) with a **Post to
Discord** button. That sends the earlier state as `since` to
`POST /api/trading-block/{team}/announce`, which diffs it against the stored
block (`roster_picks._block_diff`), so only what is really listed now can be
announced as added. If something changed, `routers/tradeblock_notify.py` posts
a plain-text line to
`DISCORD_TRADEBLOCK_CHANNEL`: `**{member}** ({TEAM}) added X, Y to the
tradeblock and removed Z.` Players and picks share one added/removed list;
a pick reads `2027 1st` for the team's own or `2028 2nd (NYK)` for one it
acquired.

**This is for manual edits only, and there is no separate flag that makes
that true — it falls out of who calls the notify function.** A player also
comes off the block automatically when they're traded away
(`_scrub_trading_block`, called from `transactions.py`'s apply paths), and
that path never touches `tradeblock_notify`. Only the desk's button does (and
the whole-block `PUT`'s `notify_discord` flag, which the retired `/tradeblock`
page used and nothing sends now). Extending notification to any
other write path (the roster-page ⋯ menu's scoped `PUT`/`DELETE
/api/trading-block/{team}/player/{slug}`, say) means adding a call there
deliberately, not toggling a shared setting.

## Front office notifications

Each team's own feed in a private Discord thread under `#fo-notifications`, set up on
`/teams/notifications/` (`teams/notifications/index.html`). The page draws
whatever `GET /api/fo-notifications/{team}` returns: the options, their
defaults and the example messages all come from
`nbn-api/routers/fo_messages.py`, so a new option or a wording change needs no
edit here. Deadlines and Replies default to Post; everything else is off.

It saves each click straight away, one request at a time. Only the team's own
role and admins can open a team's settings. The rules the sender must keep are
in `nbn-api/docs/discord-and-twitch.md` § "Front office notifications".

## Injury report

`POST /api/injuries/commit` (`routers/injuries.py`) posts each committed 2K
injury report's **changes** to `DISCORD_INJURY_CHANNEL` (`#injury-report`):
one plain-text message with 🚑 New, 🔁 Updated and ✅ Cleared sections, one
line per player, each starting with that team's role mention (`@Lakers Paul Reed
- Hurt - Strained Left Hip - 4-6 weeks - OVR 73 (-2)`). A role is pinged
once per message however many of its players are listed, and
`allowed_mentions` names exactly those roles, so nothing else in the text can
ping. Past ~1,700 characters it splits
into several messages by team, each pinging only the teams it names.

Unchanged injuries are never reposted: a report that changes nothing posts
nothing, and an OVR move alone isn't a change. Unset channel, nothing is sent.


## Game results

`nbn-api/routers/results_post.py` posts each night's results to
`#standings-and-stats` through `DISCORD_STANDINGS_WEBHOOK` ("NBN.Today STATS",
the same webhook as the admin standings post). One embed per night, one field
per game: the score (winner first, OT from minutes), each side's top scorer,
both records through that date (the series in the playoffs) and a box score
link.

It posts on its own from the box score commit path once every game the schedule
has on that date has a box score; a playoff date, which the schedule doesn't
carry, posts once its upload queue is empty. `POST /api/discord/post-results?date=`
(`stats` or `rosters`, `dry_run=true` to see the body) is the backstop, and
`/parse-boxscores` step 6 calls it. Each game posts once:
`discord-results-posted.json` records what Discord accepted, so a later call
posts only late games, titled "More results". Unset webhook, nothing is sent.

## NBN Twitter

Every tweet `routers/tweets.py` stores is also posted to
`DISCORD_TWEETS_CHANNEL` (`#twitter`), one embed per tweet: the account as the
author line (with the player's headshot on a player's own account), the text
as the body, the team's colour, likes, retweets and the game in the footer.
That covers the game-day batch from `/parse-boxscores` step 8 and the arena
naming-rights tweets from `post_one`. Nothing in a tweet can ping
(`allowed_mentions` is empty).

Deleting a tweet on the site does not remove its Discord post, because the
shared transport keeps no message ids. Delete it in Discord by hand. Unset
channel, nothing is sent.
