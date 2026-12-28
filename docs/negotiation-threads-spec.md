# Negotiation threads — one chat per FA offer, extension proposal and trade

Status: built 2026-12-21 (proposal 2026-11-01). From suggestion #12 ("More
conversation-based FA and extension process"). The 2026-12-21 revision adds the
committee as a party (owner's ask: agents, committee and team all see one
sequence) and corrects the inbox section against `inbox.py`.

## What it is

The FA and extension process does not change: who submits, who remands, who
votes and who finalizes all stay the same. What changes is where the back and
forth happens. Today it is spread over inbox notices ("Your offer was sent
back: …"), remand notes pinned on the offer form, and Discord DMs. After this,
each offer has one thread that shows the whole story in order, and both sides
can type into it.

## One thread per offer, not per player

A free agent can have several offers from rival teams. Each one gets its own
thread, so a team only ever sees its own conversation with the agent. An
extension has one live proposal per player (§ 2.4, only the incumbent
extends). A rejected proposal followed by a new one is two threads: each
proposal is its own negotiation cycle, with its own agent claim and vote.

## Who sees it and who can post

A thread's parties are the people its offer already involves. Everyone else
gets a 404, the same answer as a thread that doesn't exist, so nobody can
learn a team bid on a player by probing ids.

| Who | Read | Post |
|---|---|---|
| The team's front office (any holder of the team role) | yes | yes |
| The claiming agent | yes, once the offer is submitted | yes |
| `fac_head` / `poext_head`, admin | yes | yes |
| Assigned sub-committee members (`fac` / `poext`) | yes, once advanced | yes, once advanced |

Posting opens when the offer is submitted and closes when the player is
finalized or the offer is voided. A closed thread stays readable. Drafts have
no thread, because the agent can't see a draft.

An assigned voter loses the thread while the head has sent the player back to
the agent, and gets it back on the re-advance. An agent who releases the
player loses it too.

If nobody has claimed the player yet, a team's message goes to the head, so it
doesn't go unanswered. Once an agent holds him, the head is no longer notified
of each message (they can still read and post).

## Trades (added 2026-12-28)

A proposed trade has a thread too (kind `trade`), drawn in the trade's own
page (`/trades/view/?id=…#chat`) instead of the window. It differs from the
other two on purpose, because the owner wants trade talks secret:

- **Its parties are the front offices of the teams in the trade, and nobody
  else.** The TRC, its head and an admin outside the trade get the 404, before
  and after the teams agree. Nobody can hide a message or publish the thread.
- **The TRC doesn't see the trade itself until every team has consented**, and
  then only the final terms: no superseded versions, no counters in its history.
- **A counter is new terms, not a remand.** `POST /api/trade-requests/{id}/counter`
  replaces the trade in the same request, keeps the old terms under `versions`,
  and clears every consent. It must name the version it answers
  (`base_version`), and consent names its version too, so nobody agrees to
  terms that changed under them (409). The teams can't change in a counter: a
  team added later would read a chat it wasn't part of. Once every team has
  consented the trade can't be countered, only withdrawn.
- The thread shows the first deal in full, then what each counter moved.
- **A proposal or a counter can carry a note** (`note`, up to 2,000 characters).
  It is saved as its author's message in the thread, right after the terms, and
  quoted in the teams' notices. It is never on the request or in its stored
  trade, so the TRC doesn't get it.

The workbench opens on the current terms from the Counter button
(`/trade/?counter=ID#workbench`).

## What the thread shows

Messages and events in one timeline:

- **Messages**: plain text, with author name and time.
- **Events**, drawn from data the offer already stores, not copied:
  submitted (v1), sent back (the remand note, shown as the agent's message),
  resubmitted (v2, with the term diff the form already computes), amended,
  voided, restored, claimed / released by an agent, advanced to the
  committee, returned to the agent, ballot or vote closed, winner declared,
  finalized. Each is one line with who and when. The advance note and the
  head's reason for sending a player back to the agent are left out: they
  are addressed to the committee and the agent, not the team.
- **Terms** ride on the submit, resubmit and amend lines, each year with what
  changed since the version before (old figure struck through, a dropped
  option struck through).
- **Individual ballots are not shown**, only that voting closed and the
  result. A ballot is a committee member's judgment, and a team reading
  each one by name turns every vote into a grievance.

A remand note *is* the agent's message in the thread. It is not posted twice.

**A counter is a remand, not a new object.** "Offer, counter, decision" reads
in the thread as: v1 submitted, the agent's remand note ("needs $5M more in
year 1"), v2 resubmitted with its diff, advanced, decided. That is the same
sequence the data already records; the thread just shows it in one place.

**The agent note stays private.** The FA agent's note to the sub-committee
(`PUT /api/fa/offers/{id}/agent-note`, § 4.7) is advice to the voters about a
bid, and the team never sees it today. It stays out of the thread.

**A message never changes terms.** Terms change only by resubmitting or
amending, exactly as now. This keeps the record clean: what was agreed is
always the offer's versions, and the chat is the context around them.

Messages can't be edited or deleted by their author. The head (or admin) can
hide one (kept in storage, marked hidden), for the rare post that shouldn't be
there. Everyone else sees "Hidden by the head" in its place, published or not.

## Getting to it

The suggestion's point is "easily accessible", so there are three ways in:

1. **`/free-agency`**: a Negotiations list at the top, one row per offer thread
   the member is a party to (team, agent, voter or head): live ones, and ones
   that ended in the last 30 days. Each shows the last line and an unread
   count. The player's ⋯ menu has "Negotiation thread" too. Published
   threads are listed below it for everyone.
2. **`/extensions`**: the same list for extension proposals, and a Thread
   button on each proposal. The list and `?thread=` work before the page's
   team-role gate, so agents and voters arriving from the inbox get the thread.
3. **`/committees/pdc`**: the list for both kinds at the top, and a Thread
   button with the unread count on each offer card and on the extension
   proposal.
4. **Inbox**: a new message sends one inbox notice linking to
   `/free-agency?thread=offer:<id>` or `/extensions?thread=extension:<id>`.
   Further messages fold into that notice ("3 new messages") while it is
   unread: `inbox.notify_member(..., ref=, stack=)`. Opening the thread marks
   it read, for that member only (`mark_read_where(..., username=)`).

The thread opens as a panel on the right, polls every 20 seconds while open,
and marks itself read. Ctrl/Cmd+Enter sends.

No Discord posts. Negotiation is private, and the public FA feed stays as it is.

## API

`nbn-api/routers/negotiation.py`. Both kinds share every endpoint; `kind` is
`offer` or `extension`. They live under `/api/fa/` because the session cookie
is honoured there (`auth._cookie_accepted`), so a member signed in anywhere
needs no stored token. A chat line has no blast radius beyond itself.

| Endpoint | Does |
|---|---|
| `GET /api/fa/threads/{kind}/{id}` | Events and messages, oldest first, plus `my_role`, `can_post`, `last_read`, `unread`. Parties only, or anyone once published |
| `POST /api/fa/threads/{kind}/{id}/messages` | `{text}`, up to 2,000 characters. Parties only, while the offer is submitted or sent back |
| `POST /api/fa/threads/{kind}/{id}/read` | Marks it read for this member and clears their inbox notice |
| `POST /api/fa/threads/{kind}/{id}/messages/{mid}/hide?hidden=` | Head or admin. Hide or show one message |
| `POST /api/fa/threads/{kind}/{id}/publish?published=` | Head or admin, once decided. Make it public, or private again |
| `GET /api/fa/threads/mine` | Every thread this member is a party to (live, or ended in the last 30 days), with unread counts |
| `GET /api/fa/threads/published` | Public. Every published thread |

Storage: messages live on the offer or proposal record (`messages: [{id, at,
by, role, text, hidden?}]`), and `published: {at, by}` beside them, so they
share its lock and its file. Read marks go in `thread-reads.json`
(`{member: {"offer:<id>": last_read_at}}`), since they are per reader.

Tests: `nbn-api/tests/test_negotiation.py`.

## What this reverses

`docs/fa-offers-pipeline.md` says "Negotiation itself happens in Discord; the
site models only what it changes … No message thread, no counter-offer object."
This keeps the second half (still no counter-offer object; terms only change
through versions) and drops the first. It was rewritten when this shipped.

## Decisions (2026-12-21)

1. **The voting sub-committee reads and posts.** They can ask the team a
   question before voting. The lobbying risk is accepted.
2. **FA and extensions ship together.** Extension negotiations will likely
   happen first, so FA may not get a real test before it's used.
3. **Private after finalize, unless the PDC head publishes it.** `fac_head` /
   `poext_head` (and admin) can publish a closed thread; it is then readable
   by anyone. Hidden messages stay hidden when published. A voided bid can't be
   published while the player's other bids are still being decided, and
   unlocking or restoring a decision makes its thread private again.

## Not done

- **A rejected extension and its next proposal are separate threads.** The
  second doesn't show the first's conversation. If that turns out to matter,
  the thread view could list earlier proposals for the same player and team.
- **A thread from an earlier FA round** loses its agent and voters' access
  once the player is reopened, since claims are round-scoped. The team and
  the head keep it.
