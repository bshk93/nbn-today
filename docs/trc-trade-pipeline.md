# TRC — Trade Request Committee (spec v1.0, 2026-09-20)

**Status: built.** Roles, backend store/endpoints, the ownership-check fix,
the `apply_trade` extraction, the transaction-sim submit button, and the
`committees/trc/index.html` dashboard are all live in this commit. What's
outstanding is granting the `trc`/`trc_head` roles to real members — the
feature is inert until then, same as PDC's own rollout.

## What this is

Trades were the one transaction type teams could never submit themselves —
`POST /api/transactions` gates every type, trade included, behind `rosters`.
The only trace of a trade committee anywhere in the codebase was a line in
`draft/guide/index.html`: "reach out to TRC with the details, they'll stage
the trade and announce it on the live board." This builds that committee for
real, reusing PDC's shape (a committee role, a head role, a pending-request
store, a dashboard) — `pdc-free-agency-spec.md` § (scope note) already said
trades should get this treatment.

Unlike PDC, TRC isn't reviewing competing offers for one slot — there's
exactly one proposed trade to judge. So there's no ball-splitting ballot, no
per-player sub-committee assignment, and no agent stage. It's simpler: any
`trc` member may ballot on any open request, and the bar to clear is a fixed
count, not a share of the committee.

## Changed 2026-12-28: proposing is not submitting

The workbench button used to say "Submit to TRC", but the first people it asks
are the other teams. It says **Propose trade** now, and the TRC (admins outside
the trade included) can't see a request until every team has consented. Until
then the teams talk and counter on the trade's page; the TRC never sees the
chat or the earlier terms. The TRC head can't reject a request the teams are
still working on. Details: `docs/negotiation-threads-spec.md` § "Trades".
Where a decision below says "Submit to TRC", read "Propose trade".

## Decisions

1. **Intake is transaction-sim's trade builder, not a new form.** The sim
   already assembles the exact body `/api/validate/trade` wants
   (`trade-builder.js`'s `runCheck()` → `tradeBody`). A "Submit to
   TRC" button, shown only when the signed-in member holds a role for one of
   the trade's own party teams, POSTs that same object to
   `POST /api/trade-requests`. This is a deliberate, permanent crack in the
   simulator's documented "read-only, no path to submission" contract
   (`nbn-today/CLAUDE.md`, Validation-endpoints section) — everything else
   on that page, including every other transaction type, stays preview-only.
   The stated long-term direction is one place to mock and submit any
   transaction type; this is the first step, not the final shape.

2. **New roles, `trc` and `trc_head`**, scoped to trades only. `trc_head` is
   let through `POST /api/transactions`' trade branch too (see § "Backend"
   below), but that grant is trade-only — it is not a `rosters` substitute
   for any other type. `bod` does **not** imply `trc` (matches the PDC/POEXT
   precedent: committee membership is a specific grant, not a board-wide
   one).

3. **A fixed 3 approvals**, not a majority of the committee's actual size —
   there's no per-request assignment, so "majority of whoever's assigned"
   doesn't apply the way it does on PDC's ballots. A reject ballot is
   recorded but never auto-rejects a request; only `trc_head`'s own
   `POST /.../reject` does that. Re-voting overwrites a member's prior ballot
   rather than appending a second one. If that takes a request back below 3
   approvals after it was ready, the vote reopens (`status` returns to
   `balloting`, history action `ballot_reopened`, the parties are told) and it
   can't be finalized until it has 3 again (ruled 2026-12-24).
   **If a head's own vote is one of the approvals, any `trc` member can
   finalize** (ruled 2026-12-27). Otherwise it takes `trc_head` or `admin`.
   Rejecting, and overriding a failed check (decision 11), stay with the head.
   Every request carries `head_approved`, worked out on read from the voters'
   current literal roles and never stored, so an admin voting as a plain `trc`
   member doesn't count as a head.

4. **A ballot judges fairness, not legality** — legality is already fully
   covered by `_validate_trade` (`nbn-api/routers/txn/trades.py`), computed
   live on every read and re-checked at finalize, so there's nothing for a
   human vote to duplicate there. A ballot requires a non-empty note for
   exactly this reason: "looks fine" isn't a legality check, it's a judgment
   call, and the note is the record of what was actually judged. Because a
   ballot is a judgment call and not an administrative action, **`admin`
   does not satisfy `PUT /api/trade-requests/{id}/ballot`'s gate** — the one
   place in this codebase's role system where `admin` isn't waved through.
   `admin` does satisfy `require_role("trc_head")` for reject, and finalize, same
   as every other head-power here.

5. **No time-based expiry.** A request stays open until it's rejected,
   withdrawn, or finalized — no clock. Instead, it just has to keep passing a
   live check for as long as it's open: `GET /api/trade-requests[/{id}]`
   returns a fresh `validation` block (legality + current ownership) computed
   on every call, never stored, so a request that's gone stale (an asset it
   names has since left the team that was supposed to trade it) shows that
   immediately rather than after some elapsed window.

6. **A real gap this design surfaced:** `_validate_trade` never checked
   whether a team still actually holds an asset it's proposing to trade —
   that check lived only inside `_apply_trade`, as a hard exception at write
   time, not as a `CheckResult`. A trade whose named player had already been
   traded elsewhere still came back "legal" from `/api/validate/trade`. Fixed
   by extracting that check into `_trade_leg_ownership_problems(details,
   bios, team_map, pick_index, conveyance_store) -> list[str]`
   (`nbn-api/routers/txn/picks.py`) — `_apply_trade` calls it and raises
   on the first entry (behavior-preserving, pinned by
   `test_exception_absorption_split.py` / `test_cap_room_contagion.py` /
   `test_tpe_and_hardcap.py`), and TRC's own live-check calls the same
   function to report every problem, not just the first. This closes a real
   hole in the simulator too, independent of TRC.

7. **Consent is per-team, from every party, including the proposer's own** —
   one rule, no exception for whoever happened to click Submit. Any
   front-office member (owner, GM, coach) can give it: it's gated on the team
   role, with the team derived from the request's parties, never from the
   body. Until 2026-10-29 it was owner-only (`is_team_owner`); the league
   opened it to the whole front office. Proposing still doesn't consent.

8. **No `remand` endpoint.** PDC/POEXT have one because there's an editable
   object downstream a team can revise in place; TRC's sim-built trade has
   no "load this back in for editing" path, and building one is out of scope
   here. A request needing changes gets rejected with a reason (`trc_head`),
   or superseded by a fresh `POST /api/trade-requests`.

9. **Discord reuses `#transactions`** — `apply_trade` calls the existing
   `notify_transaction()` (`nbn-api/routers/discord_notify.py`) unconditionally,
   so a TRC-finalized trade posts the same embed a `rosters`-entered one
   would. Since 2026-09-29 it is also posted, numbered, to the public
   #transactions channel, which the #roster-log relay copies
   (`docs/discord-integrations.md` § TRC alerts).

10. **Inbox notifications, added 2026-09-21** (the initial build shipped with
    none; this closed that gap): `POST /api/trade-requests` notifies every
    party team via `inbox.notify_team`, **the proposer's own included**.
    (Until 2026-09-29 it skipped the proposer's side, on the `offer_sheet`
    precedent of notifying the other side, not the actor. That was wrong
    here: decision 7 needs the proposer's owner to consent too, and the
    first request sat with nobody on the proposing side told.) The proposer's team gets
    a different text saying its own consent is still needed. The consent endpoint notifies both `trc`
    and `trc_head` (`inbox.notify_role`, called for both roles separately —
    `notify_role` checks a member's literal roles list, not `ROLE_IMPLIES`,
    so a `trc_head`-only member would otherwise never hear about it) the
    moment every party has consented and the request is ready for a vote.
    Discord is separate: since 2026-09-29 the same two moments, ready for a
    vote and ready to finalize, also post to the private `trc-alerts` channel
    (`docs/discord-integrations.md` § TRC alerts). Since 2026-10-21 the
    parties also hear every later step (`_tell_parties`): every team has
    consented, the TRC approved it, finalized (with its trade number),
    rejected (with the reason), and withdrawn (by whom, and why). Before that
    they heard nothing after the first notice, and found out from Discord.
    A single ballot still sends nothing.

    The team page shows the same requests while they're open, as a "Trade
    with … submitted, awaiting approval" card above the roster
    (`renderTradeRequestBanner` in `teams/team.js`). Only the team's own front
    office sees it.

11. **Illegal-trade override, added 2026-09-20.** Two gaps closed together:
    `transaction-sim`'s "Submit to TRC" used to POST with no client-side
    legality gate at all — it now shows a confirm dialog naming the failed
    checks before submitting an illegal trade (submission itself was never
    blocked; `create_trade_request` only ever checked shape). And
    `finalize_trade_request` used to hard-422 on any stale/illegal trade with
    no way through — `trc_head` can now finalize anyway by passing
    `force: true` + a required `override_reason`, recorded in the request's
    `history` and stamped as `_forced_checks` on the ledger entry via
    `apply_trade`'s own `force` param (unchanged signature — only the caller
    changed). **Ownership problems are never forceable, regardless of
    `force`** — `apply_trade` has no ownership check of its own (decision 6),
    so forcing past one would execute a trade against an asset it no longer
    actually controls, corrupting the picks conveyance tree rather than just
    waiving a league rule. That gate stays an unconditional 422.

12. **Releases on the trade, added 2026-09-29.** A trade can carry
    `releases: {team: [slug]}` — players a team releases as part of the
    trade. As first built, a team could cut anyone it had once the trade was
    done (the first ask: UTA taking Jaxson Hayes and cutting him). On
    2026-12-18 Killer ruled on TRC trade #9 that the release comes first:
    CHA had tried (#8) to take Dru Smith and cut him with no room to take
    him in. Since 2026-12-20 both kinds are allowed (`_trade_release_plan`):
    a player the team has and keeps out of the deal is released just before
    the trade, and one it receives is released right after, but only if the
    team has room for him first (its roster after the trade and its own
    releases, before these, within 15 in-season or 20 offseason). It lives
    on `TradeIn` itself, not on the request, so every trade path gets it:
    `_trade_release_checks` judges each release inside `_validate_trade`,
    and `apply_trade` applies each one as its own ordinary release
    (`apply_release`, which the office's release now goes through too: own
    ledger entry, dead cap on the normal payment schedule, the waiver wire).
    The trade's roster-size and Empty Roster Charge checks count the releases
    (`_valid_trade_releases`), so a trade that takes a team to 16 and cuts
    back to 15 reads as 15. The cap figures don't move: a release on the
    original payment schedule leaves the same money on the books as dead cap.
    A release that can't happen is **not forceable** — `apply_trade` refuses
    it with `can_force: False`, `_live_check` reports it as `release_problems`,
    and the builder won't submit it — because there is nothing to apply for a
    player who won't be there or has no contract. Stretch is deliberately not
    offered. The releasing team's owner already consents to the whole trade,
    so there is no separate consent. The #transactions post adds a
    "UTA releases: …" line.

13. **Voting from Discord, added 2026-09-29.** The trc-alerts ready-for-a-vote
    post has 👍 / 👎 buttons. Buttons, not reactions: a click reaches the API
    at once and names the clicker, where reactions would need polling, can't
    carry a note, and a casual 👍 would count. One click is the whole vote;
    the site still requires a note, so a Discord vote carries "Voted from
    Discord". The role check is the site's (`trc`, no admin bypass). Details in
    `docs/discord-integrations.md` § TRC alerts.

14. **Trades that depend on an extension, added 2026-12-25 (§ 6.2).** A request
    can carry `extension_proposal_id`. After consent it waits in
    `awaiting_extension` until the PO-EXT committee finalizes that proposal as
    agreed, then goes to ballots. Finalizing writes the trade and the extension
    together. Changed extension terms clear every consent, and a failed
    extension check can't be forced past. Steps, statuses and what happens when
    one half dies: `nbn-api/docs/extend-and-trade.md`.

## Roles

Added to `VALID_ROLES` / `ROLE_IMPLIES` (`nbn-api/routers/constants.py`):
`trc`, `trc_head`, with `"trc_head": {"trc"}`. Also added to
`members/index.html`'s `NAMED_ROLES` — an admin can't grant a role that page
doesn't list.

## Backend

`nbn-api/routers/transactions.py`:

- `_trade_leg_ownership_problems(...)` (now in `txn/picks.py`) — extracted from
  `_apply_trade`, see decision 6 above.
- `apply_trade(details, txn_date, info, *, description="", force=False,
  relay_to_roster_log=False) -> dict` — extracted from `create_transaction`'s
  trade branch: validate, apply, ledger-append, announce. `create_transaction`
  now dispatches `body.type == "trade"` straight to this helper before its
  generic per-type block. TRC's finalize endpoint calls this helper directly
  (not `create_transaction`, and not a re-entrant HTTP call) — `info` is
  whoever's actually executing the trade (the committee member who clicked
  Finalize), which correctly attributes the resulting ledger entry.

`nbn-api/routers/trade_requests.py` — new router, new store
`trade-requests.json` (`{"seq": 0, "items": [...]}`, the same
`_load_json`/`_save_json`/`threading.Lock()`/`secrets.token_hex(8)` pattern
as `suggestions.py`). One item per request:

```jsonc
{
  "id": "…", "number": 7, "status": "awaiting_consent",
  // `number` is internal submission order and is never shown; members only
  // see the league's trade number, `finalized.trade_number`
  // (docs/discord-integrations.md § TRC alerts).
  // -> balloting -> ready_to_finalize -> finalized | rejected | withdrawn
  "created_by": "...", "created_at": "...", "updated_at": "...",
  "trade": { /* exactly transaction-sim's tradeBody / TradeValidateInput shape */ },
  "parties": ["BOS", "PHX"],   // every team named in `trade.transfers`, derived once
  "consents": { "PHX": {"consented": false, "by": null, "at": null}, "BOS": {...} },
  "ballots": { "member": {"decision": "approve", "note": "...", "at": "..."} },
  "rejected": null, "withdrawn": null, "finalized": null,   // or {at, by, ...}
  "history": [ {at, by, action} ]
}
```

`status`, `consents`, `ballots`, `rejected`/`withdrawn`/`finalized` are the
only stored lifecycle fields. Legality/ownership is never stored — see
decision 5.

Endpoints — all under `/api/trade-requests`:

| Verb/path | Gate | Effect |
|---|---|---|
| `GET` `[/{id}]` | signed in; returns only requests the member is a party to (team role or owner), or all of them for `trc`/`trc_head`/`admin`. Public until 2026-10-21 | list/single, with a live `validation` block merged in. Finished requests aren't checked (`legal: null`, empty lists), and `?checks=false` leaves the block out of the list altogether, which is what the sidebar badge asks for |
| `POST` | holds a role for a party team | creates, `status: awaiting_consent`. 422 if a team doesn't have what it sends, a pick's terms can't be recorded, or a release can't happen: finalize could never pass those, so nobody is asked to agree to them (added 2026-12-24; before that only finalize checked) |
| `POST /{id}/consent` | holds a role for a party team | consents that team; flips to `balloting` once every party has. Same ownership check |
| `POST /{id}/withdraw` | holds a role for a party team, or `trc_head` | `status: withdrawn` |
| `PUT /{id}/ballot` | `has_role("trc")` — **not** `require_role`, no admin bypass | `{decision, note}`; flips to `ready_to_finalize` at 3 approvals, and back to `balloting` if a changed vote leaves fewer. An approve runs the ownership check; a reject doesn't |
| `POST /{id}/reject` | `require_role("trc_head")` | `status: rejected` |
| `POST /{id}/finalize` | `trc_head`, or `trc` when `head_approved` (without `force`) | re-checks live legality/ownership; ownership problems always 422, illegal-but-not-stale can be pushed through with `{force: true, override_reason}` (decision 11), then `apply_trade` |

## Site

- **A trade tied to an extension** shows on five pages: the builder's "Only if
  X agrees to this extension" checkbox (`renderExt` in `trade-builder.js`), the
  request's Extension step (`renderExtension` in `trades/trade-request.js`),
  the trade step on `/extensions` (`tradeStep`), the proposal on
  `/committees/pdc`, and the team page's trade banner.
- **The builder itself now lives in `trade-builder.js`** (repo root), extracted
  2026-09-21 so it isn't duplicated. `transaction-sim/index.html` (trade mode)
  mounts it. `tradeblock/index.html` mounted it too, in a modal, until
  2026-10-21; its "Propose a trade" button is now a link to
  `/transaction-sim/?teams=<your team>` instead. `loadMe()`, `renderResults()`'s party-gated "Submit to TRC" button,
  and `submitToTRC(tradeBody)`'s token-prompt/POST are unchanged — just moved
  out of the page-inline script into the shared file. This is the first real
  step toward decision 1's stated "one place to mock and submit any
  transaction type" direction: trade now has two, not one.

  The extraction left the simulator's own inline copy behind, so until
  2026-10-02 `/transaction-sim` still ran it rather than mounting the module.
  It had already drifted: it never got "Release after the trade". The sim now
  mounts `trade-builder.js`, and its inline trade code is
  gone. Don't reintroduce a page-local copy.

  2026-12-11: the builder moved to its own page, `/trade` (`trade/index.html`),
  and the simulator dropped its Trade tab (old `?teams=` links forward).
  Submit to TRC is still the same `submitToTRC(tradeBody)` on the last
  checked body; it is now hidden, not just absent, for non-parties.
  `docs/pages.md` § Trade builder.
- `trades/view/index.html` (2026-11-13) — **one request per page**,
  `/trades/view/?id=<id>`. Every inbox notice and both #trc-alerts posts link
  here (`trc_notify.trade_path`), and so does each team page's pending-trade
  banner, so a GM opens the trade itself rather than finding it in the
  dashboard. Visibility is unchanged and **stays private by decision**: the
  page reads `GET /api/trade-requests/{id}`, which 404s anyone but the parties
  and the committee, and the page shows that the same as a wrong id. Making
  agreed trades public while under review was considered and turned down.
  The card itself (team panels, checks, votes, buttons) is
  `trades/trade-request.js` + `trade-request.css`, shared with the dashboard,
  which is now just the queue: each card links to its trade's page. Don't
  copy the card into a third page; load the module.
- `committees/trc/index.html` — new dashboard, gated to `trc`/`trc_head`/
  `admin`, structural template `committees/stream/index.html`. Queue (open
  requests, sorted `ready_to_finalize` first) and History (terminal). Row
  detail: trade legs, live legality/ownership panel, consent chips, ballots,
  and role-gated actions (ballot form for `trc`; reject for `trc_head`; finalize for `trc_head`, or `trc` when `head_approved`; withdraw for a party or `trc_head`).
  **Since 2026-09-29 the page also admits team members**, because it is the
  only place consent can be given and the inbox notice links here. Before
  that, a party owner with no `trc` role hit the gate and could not consent
  anywhere. A member with no committee role sees only requests naming a team
  they hold a role for. Consent and Withdraw show for any team role,
  matching the server (owner-only until 2026-10-29).
  **Rebuilt 2026-09-30 as one panel per team**, so a trade with more teams is
  more panels rather than a longer list. Each panel shows what the team
  receives and sends (name, OVR, age, this season's salary, contract
  shorthand), its salary, cap tier and roster count before and after, and its
  own checks. A check sits by what its id names at the end: a player slug, a
  pick's `{year}_{orig}`, or a team. Anything left over goes under "Whole
  trade". The money comes from `validation.fact_sheet`, which
  `_live_check` now returns: `_trade_fact_sheet`, the same one the simulator
  shows. The page does no cap math; the cap tier label is
  `CapHealth.standing()` reading those figures. A terminal request shows the
  deal only, since live checks against today's rosters say nothing about a
  finished trade.
- `nav.js` `ROLE_PAGES`, `committees/index.html`'s `COMMITTEES` array, and
  `build/og_tags.py`'s `PAGES` all got a TRC entry.
