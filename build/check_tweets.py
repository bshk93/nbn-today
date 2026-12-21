#!/usr/bin/env python3
"""Check a day's NBN Twitter batch against the box scores before it posts.

The tweets are fiction; the numbers in them must not be. This is the check
for that, so the writer only writes (the same split as validate_boxscore.py):

  * every `teams` pair is a game played that day, [away, home];
  * every "<n> <stat>" in a tweet ("41 points", "12 reb", "6 threes") is
    exactly that stat for one of the tweet's players in that game. The players
    are `slug` (the player's own account) plus `about`, a list of slugs that
    exists only for this check and is stripped before posting;
  * every final score written as "122-104" is that game's score;
  * a tweet with a stat claim names at least one player, and a game;
  * no tweet reuses a phrase from the last 100 posted, or from another tweet
    in the batch: any shared run of four words (numbers aside), or any stock
    line in STOCK_LINES. One account's own catchphrase (CATCHPHRASES) is
    exempt for that account only. Fan accounts all saying "book the parade"
    is what this is for.

Three accounts quote numbers that are not in a box score, and those are
checked against where they come from:

  * fantasy points ("48.25 fantasy points", "31 FP") are the Pick'em score of
    one of the tweet's players in that game, scored with the table
    `GET /api/pickem/{date}` serves;
  * draft slots ("#3 pick", "3rd overall", "second-rounder", "2024 draft",
    "undrafted") match one of the tweet's players' bios;
  * share prices ("PHX ▼3.1%", "PHX NB¥222.60") are that team's market price
    (`market`, else `price`) on the batch's date and its move from the last earlier day, as the homepage's
    Market Movers figures it. In an @NBNTicker tweet every "%" and "NB¥" must
    be one of these, so nothing it says goes unchecked. It may quote at most
    MAX_TICKER_MOVES moves: a list of the day's six movers is the one post it
    wrote every night, and the cap makes it pick a story instead.

A tweet's picture (`card` or `media`, drawn or copied by the API when it
posts) is checked for what the API would refuse the whole batch over: at most
MAX_PICTURES, a stat line card's player in the tweet's game, a box score
picture's team one of the game's two, a ticker card's team priced that day.
A `chart` card is resolved by the API itself (`POST /api/tweets/charts/check`,
the same code the post runs, without drawing), so a series that can't be made
or a shape it can't take is reported here rather than refusing the batch.

@NBNLadder and @NBNMilestones quote award-race moves, league leaders and
career marks. Each of their tweets cites `fact`, ids from
`node build/tweet_facts.js <date>`, and every number in it is either a box
score claim checked above or appears in one of the cited facts.

The cast rests. `--cast <date>` rolls, from the date alone, which regular
accounts post tonight (CAST_ODDS), Gary's mode (GARY_MODES), the ticker's
angle (TICKER_ANGLES), and which one
account may run a thread. It prints that with each one's last few posts, the
fan accounts already used by tonight's teams, and recent tweet numbers to
reply to, so the writer never reads the whole feed. The check then fails a
regular who was rolled out, a second post from anyone but the thread account
(and the two fact accounts), a Gary post outside his mode, a ticker post led
by a team one of its last few led with, and a batch of
four or more with no reply or quote tweet in it.

A tweet can reply to or quote another (`reply_to`, `quote_of`): a posted
tweet's number, or "t<n>" for an earlier tweet in the batch. A `note` (a
Community Note) is checked like the tweet's own text: every "<n> <stat>" in
it must be real. At most MAX_NOTES a batch.

Other accounts' season and career numbers ("31.2 ppg", "10,000 career points")
are not checked here; the skill says where they must come from.

    python3 build/check_tweets.py tweets.json [--out post.json] [--api URL]
    python3 build/check_tweets.py --cast 2026-12-09 [--api URL]

Exit 0 and write the POST body to --out when everything checks; exit 1 and
list every problem otherwise.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path
from datetime import date as Date, timedelta

STAT_WORDS = {
    "pts": "pts", "points": "pts", "point": "pts",
    "reb": "reb", "rebs": "reb", "rebounds": "reb", "rebound": "reb", "boards": "reb", "board": "reb",
    "ast": "ast", "asts": "ast", "assists": "ast", "assist": "ast", "dimes": "ast", "dime": "ast",
    "stl": "stl", "steals": "stl", "steal": "stl",
    "blk": "blk", "blocks": "blk", "block": "blk", "swats": "blk",
    "threes": "tpm", "three": "tpm", "3s": "tpm", "3pm": "tpm", "triples": "tpm", "treys": "tpm",
    "tov": "tov", "turnovers": "tov", "turnover": "tov",
    "min": "min", "minutes": "min",
}
# "41 points", "41-point", "12 reb". Season rates ("31.2 ppg") have a decimal
# point or "pg", so they fall outside this.
STAT_RE = re.compile(r"(?<![\d.,])(\d{1,3})[\s-]+(" + "|".join(sorted(STAT_WORDS, key=len, reverse=True)) + r")\b",
                     re.IGNORECASE)
SCORE_RE = re.compile(r"(?<![\d.])(\d{2,3})\s*[-–]\s*(\d{2,3})(?![\d.])")

# The one line an account is meant to repeat. Anything else it says twice in
# two weeks is a rut, catchphrase or not.
CATCHPHRASES = {"TripPenimore": ["built the right way"], "PurpleReceipts": ["receipt"]}
# Reports what happened in the ledger; "converted to a two-way" twice is news.
NO_REPEAT_CHECK = {"NBNInsider"}
# Short stock lines a four-word match misses. Each may appear once in the
# window, then it is spent until it scrolls out.
STOCK_LINES = [
    "book the parade", "book it", "parade route", "fire everyone", "blow it up",
    "so back", "not taking questions", "winning the title", "title odds",
    "i don't care", "i'm not kidding", "in my day", "that's basketball",
    "write that down", "defense still wins", "everybody wants to talk",
    "meanwhile houston", "logging off", "lie down", "we locked in",
]
WORD_RE = re.compile(r"[a-z']+|\d+")
RECENT = 100
# A quoted line (an owner's old promise, a lore callback) lands once. The
# hundred-tweet window is about two weeks, and @GMWatchNBN ran Rodney McDoom's
# "championship window through 2027" four times in six weeks, each one just
# after the last had scrolled out. A quote's words stay spent for QUOTE_DAYS,
# quoted again or paraphrased, and SPENT_LINES are retired for good.
QUOTE_DAYS = 60
QUOTE_RE = re.compile(r'["\u201c]([^"\u201d]{12,})["\u201d]')
SPENT_LINES = ["window through 2027", "open through 2027", "championship window"]

# Pick'em's scoring keys (as `GET /api/pickem/{date}` serves them) -> box score keys.
FP_KEYS = {"P": "pts", "3PM": "tpm", "R": "reb", "A": "ast", "S": "stl", "B": "blk", "TO": "tov"}
FP_TENS = ("pts", "reb", "ast", "stl", "blk")
FP_RE = re.compile(r"(?<![\d.])(\d{1,3}(?:\.\d{1,2})?)\s*(?:fantasy points|fantasy pts|fpts|fp)\b", re.IGNORECASE)

PICK_RE = re.compile(r"(?:#|\bno\.\s?)(\d{1,2})\s+(?:overall\s+)?pick\b"
                     r"|\b(\d{1,2})(?:st|nd|rd|th)[\s-]+(?:overall|pick)\b", re.IGNORECASE)
ROUND_RE = re.compile(r"\b(1st|2nd|first|second)[\s-]+round(?:er)?\b", re.IGNORECASE)
DRAFT_YEAR_RE = re.compile(r"\b(20\d\d)\s+(?:nbn\s+)?draft\b", re.IGNORECASE)
UNDRAFTED_RE = re.compile(r"\bundrafted\b", re.IGNORECASE)
ROUNDS = {"1st": 1, "first": 1, "2nd": 2, "second": 2}

PRICE = r"NB¥\s?(\d[\d,]*(?:\.\d{1,2})?)"
MOVE_RE = re.compile(r"\b([A-Z]{2,3})\s+(?:" + PRICE + r"\s+)?([▲▼+\-−])\s?(\d{1,3}(?:\.\d{1,2})?)%")
PRICE_RE = re.compile(r"\b([A-Z]{2,3})\s+(?:(?:at|to|now)\s+)?" + PRICE)
# Every "%" and "NB¥" in these accounts' tweets must be a checked price or move.
TICKER_HANDLES = {"NBNTicker"}
MAX_TICKER_MOVES = 2
MAX_PICTURES = 4   # the API's MAX_BATCH_IMAGES
# Accounts that may only say what build/tweet_facts.js printed for the day.
FACT_HANDLES = {"NBNLadder", "NBNMilestones"}
NUM_RE = re.compile(r"\d[\d,]*(?:\.\d+)?")
# Each regular's chance of posting on a given night. A real account skips
# nights; every regular every night reads like a set of columns. @NBNInsider
# isn't rolled: it posts when the ledger moved. Fans and players are free.
CAST_ODDS = {
    "NBNStatMuse": 0.75, "GaryOnTheBeat": 0.5, "TripPenimore": 0.6, "GMWatchNBN": 0.45,
    "NBNTicker": 0.5, "PickemSharp": 0.35, "NBNDraftScout": 0.35, "PurpleReceipts": 0.6,
    "NBNLadder": 0.6, "NBNMilestones": 0.6,
}
# Gary told every story as a stranger from the upper Midwest for a month
# (uncle Hal, a bowling alley owner, a lighthouse keeper, a milkman). The mode
# is rolled so the shape changes with the night; "anecdote" is one of six.
GARY_MODES = {
    "mailbag": "answers one made-up reader's question, named and from a real town",
    "grumble": "one line, under 100 characters",
    "film": "nitpicks one specific possession type or stat from tonight, no story",
    "praise": "grudging praise he clearly hates giving",
    "reply": "a reply (`reply_to`) to another tweet, tonight's or a recent one",
    "anecdote": "a memory, but not a stranger from the Midwest and not a trade or job",
}
# The ticker left the movers list for one story a night, then told the same
# story every night: "priced below its record", SAC twice in four days. The
# angle is rolled like Gary's mode, and a post can't lead with a team one of
# its last TICKER_LEAD_GAP posts led with.
TICKER_ANGLES = {
    "against": "a team that won and still fell, or lost and still rose, and why (`mood_parts`)",
    "idle": "a team that moved on a night it didn't play, and why (`mood_parts`: news, form, glow)",
    "run": "a run of closes in one direction: read `since=<date - 10 days>` and find the longest current streak",
    "board": "the top or bottom of the price board: a change in the order, the gap between the ends, a round number crossed",
    "record": "price against record (`vs_league`, `w`/`l`, `proj_w`): a team priced far from how it plays",
    "injury": "the injury discount: the widest gap between `strength` and `strength_injured`, and what it costs the price",
    "payroll": "payroll against price (`payroll`): the most or least price per dollar spent",
    "title": "title odds (`title`), in words: the market's favourite, a long shot, odds that swung since last week",
}
TICKER_LEAD_GAP = 3
# SAC rose 20.9% the day it traded Trae Young (2026-12-18) and the ticker was
# rolled off that night, so the night's biggest market story went untold. A
# move this big (about one day in five has one) puts the ticker on, makes the
# mover the story, and lifts the lead gap for it.
BIG_MOVE = 10.0
TICKER_ANGLES_BIG = ("big: tonight's biggest move, {movers}. Lead with it and say why: "
                     "a trade or signing in today's `GET /api/transactions`, an injury, "
                     "or `mood_parts` (news, form, streak, glow)")
THREAD_ODDS = 0.3     # one regular may run a 2-3 post thread, chained by reply_to
MAX_POSTS = {"NBNLadder": 2, "NBNMilestones": 2}
MAX_NOTES = 1
GRUMBLE_MAX = 100
REF_RE = re.compile(r"^t(\d{1,2})$")

# Keys the checker reads and strips before posting.
CHECK_ONLY = {"about", "fact"}


def words(text: str) -> list[str]:
    return WORD_RE.findall(text.lower().replace("\u2019", "'"))


def grams(text: str, handle: str, n: int = 4) -> set[str]:
    # The account's catchphrase splits the text, so no run reaches into it.
    spans = [words(text)]
    for c in CATCHPHRASES.get(handle, []):
        cw = words(c)
        spans = [part for span in spans for part in _split(span, cw)]
    return {" ".join(w[i:i + n]) for w in spans for i in range(len(w) - n + 1)
            if not any(x.isdigit() for x in w[i:i + n])}


def _split(w: list[str], cw: list[str]) -> list[list[str]]:
    for i in range(len(w) - len(cw) + 1):
        if w[i:i + len(cw)] == cw:
            return [w[:i], *_split(w[i + len(cw):], cw)]
    return [w]


def stock(text: str, handle: str) -> set[str]:
    padded = " " + " ".join(words(text)) + " "
    own = {" ".join(words(c)) for c in CATCHPHRASES.get(handle, [])}
    return {s for s in STOCK_LINES if f" {s} " in padded and s not in own}


def load_recent(api: str) -> list[dict]:
    with urllib.request.urlopen(f"{api}/api/tweets?limit={RECENT}", timeout=30) as r:
        return json.load(r)


def check_repeats(batch: dict, recent: list[dict]) -> list[str]:
    problems = []
    texts = {t.get("text") for t in batch["tweets"]}
    seen_g, seen_s = {}, {}
    for t in recent:
        if t.get("text") in texts or t["handle"] in NO_REPEAT_CHECK:
            continue  # the same batch, already posted once
        who = f"@{t['handle']} on {t['date']}"
        for g in grams(t["text"], t["handle"]):
            seen_g.setdefault(g, who)
        for s in stock(t["text"], t["handle"]):
            seen_s.setdefault(s, who)
    for i, t in enumerate(batch["tweets"], 1):
        where = f"tweet {i} (@{t.get('handle', '?')})"
        text, handle = t.get("text", ""), t.get("handle", "")
        if handle in NO_REPEAT_CHECK:
            continue
        hits = sorted({f'"{g}" ({seen_g[g]})' for g in grams(text, handle) if g in seen_g}
                      | {f'"{s}" ({seen_s[s]})' for s in stock(text, handle) if s in seen_s})
        if hits:
            problems.append(f"{where}: reuses {', '.join(hits)}")
        who = f"tweet {i} in this batch"
        for g in grams(text, handle):
            seen_g.setdefault(g, who)
        for s in stock(text, handle):
            seen_s.setdefault(s, who)
    return problems


def quote_grams(text: str, n: int = 4) -> set[str]:
    # Digits stay in: "championship window through 2027" is the part that repeats.
    w = words(text)
    return {" ".join(w[i:i + n]) for i in range(len(w) - n + 1)}


def load_quotes(api: str, date: str) -> dict[str, str]:
    """{4-gram: who} from every quoted line posted in the QUOTE_DAYS before `date`."""
    cutoff = (Date.fromisoformat(date) - timedelta(days=QUOTE_DAYS)).isoformat()
    seen, before = {}, None
    while True:
        page = load_json(f"{api}/api/tweets?limit={RECENT}" + (f"&before={before}" if before else ""))
        for t in page:
            if t["date"] < cutoff or t["handle"] in NO_REPEAT_CHECK:
                continue
            for q in QUOTE_RE.findall(t["text"]):
                for g in quote_grams(q):
                    seen.setdefault(g, f"@{t['handle']} on {t['date']}")
        if len(page) < RECENT or page[-1]["date"] < cutoff:
            return seen
        before = page[-1]["id"]


def check_quotes(batch: dict, quotes: dict[str, str]) -> list[str]:
    problems, texts = [], {t.get("text") for t in batch["tweets"]}
    for i, t in enumerate(batch["tweets"], 1):
        where, text = f"tweet {i} (@{t.get('handle', '?')})", t.get("text", "")
        if t.get("handle") in NO_REPEAT_CHECK:
            continue
        padded = " " + " ".join(words(text)) + " "
        spent = [s for s in SPENT_LINES if f" {s} " in padded]
        if spent:
            problems.append(f"{where}: uses {', '.join(f'\"{x}\"' for x in spent)}, a retired line; "
                            "find another callback")
        hits = sorted({f'"{g}" ({quotes[g]})' for g in quote_grams(text) if g in quotes})
        if hits:
            problems.append(f"{where}: repeats a quote from the last {QUOTE_DAYS} days: {', '.join(hits[:3])}")
    return problems


def fantasy_points(line: dict, scoring: dict) -> float:
    pts = sum(scoring[k] * (line.get(b) or 0) for k, b in FP_KEYS.items())
    tens = sum(1 for k in FP_TENS if (line.get(k) or 0) >= 10)
    if tens >= 2:
        pts += scoring["DD"]
    if tens >= 3:
        pts += scoring["TD"]
    return round(pts, 2)


def load_facts(api: str, date: str) -> tuple[dict, str | None]:
    """{id: fact} from build/tweet_facts.js, or ({}, why) when it can't run."""
    script = Path(__file__).with_name("tweet_facts.js")
    r = subprocess.run(["node", str(script), date, "--api", api], capture_output=True, text=True, timeout=120)
    if r.returncode:
        return {}, (r.stderr.strip() or f"tweet_facts.js exited {r.returncode}")
    return {f["id"]: f for f in json.loads(r.stdout)["facts"]}, None


def nums(text: str) -> list[str]:
    return [n.replace(",", "") for n in NUM_RE.findall(text)]


def check_facts(batch: dict, facts: dict, why: str | None) -> list[str]:
    """@NBNLadder / @NBNMilestones: see the module docstring."""
    problems = []
    for i, t in enumerate(batch["tweets"], 1):
        if t.get("handle") not in FACT_HANDLES:
            continue
        where = f"tweet {i} (@{t['handle']})"
        if why:
            problems.append(f"{where}: no facts to check against: {why}")
            continue
        ids = t.get("fact") or []
        ids = [ids] if isinstance(ids, str) else ids
        if not ids:
            problems.append(f"{where}: cites no `fact`")
            continue
        unknown = [x for x in ids if x not in facts]
        if unknown:
            problems.append(f"{where}: no fact {', '.join(unknown)} for {batch['date']}")
            continue
        text = t.get("text", "")
        # Box score claims and final scores are checked by check(); take them out.
        rest = SCORE_RE.sub(" ", STAT_RE.sub(" ", text))
        have = {n for x in ids for n in nums(facts[x]["text"])}
        stray = [n for n in nums(rest) if n not in have]
        if stray:
            problems.append(f"{where}: {', '.join(stray)} not in the cited facts "
                            f"({'; '.join(facts[x]['text'] for x in ids)})")
    return problems


def load_json(url: str):
    with urllib.request.urlopen(url, timeout=30) as r:
        return json.load(r)


def load_price_rows(api: str, date: str, first: str | None = None) -> tuple[dict | None, dict]:
    """The fair-value row for `date` (None if there is none yet) and the
    teams of the last row before `first` (default `date`): a batch covering
    two nights quotes the move across both."""
    first = first or date
    since = (Date.fromisoformat(first) - timedelta(days=21)).isoformat()
    days = load_json(f"{api}/api/fair-value/history?since={since}").get("days") or []
    today = next((d for d in days if d["date"] == date), None)
    earlier = [d for d in days if d["date"] < first]
    return today, (earlier[-1]["teams"] if earlier else {})


def load_prices(api: str, date: str, first: str | None = None) -> dict:
    """{team: (price, pct move or None)} for `date`, or {} with no row yet."""
    today, prev = load_price_rows(api, date, first)
    if not today:
        return {}
    # The quoted price is `market` (fair value with the mood on it), the number
    # every page shows; bare `price` read SAC +13.7% on a day the site showed +20.9%.
    px = lambda x: (x or {}).get("market") or (x or {}).get("price")
    out = {}
    for t, v in today["teams"].items():
        a, b = px(prev.get(t)), px(v)
        out[t] = (b, (b / a - 1) * 100 if a and b else None)
    return out


def _num(s: str) -> float:
    return float(s.replace(",", ""))


def check_extras(batch: dict, games: dict, bios: dict, prices: dict, scoring: dict) -> list[str]:
    """Fantasy points, draft slots and share prices: see the module docstring."""
    problems = []
    n_pics = sum(1 for t in batch["tweets"] if t.get("card") or t.get("media"))
    if n_pics > MAX_PICTURES:
        problems.append(f"{n_pics} pictures in the batch; at most {MAX_PICTURES}")
    for i, t in enumerate(batch["tweets"], 1):
        where = f"tweet {i} (@{t.get('handle', '?')})"
        text = t.get("text", "")
        slugs = [s for s in [t.get("slug"), *(t.get("about") or [])] if s]

        fps = FP_RE.findall(text)
        game = games.get(tuple(t.get("teams") or ()))
        if fps and not (game and slugs):
            problems.append(f"{where}: quotes fantasy points but names no game and player")
        elif fps:
            lines = {p["slug"]: p for side in ("away_players", "home_players") for p in game.get(side) or []}
            have = {s: fantasy_points(lines[s], scoring) for s in slugs if s in lines}
            for n in fps:
                if not any(abs(v - float(n)) < 0.01 for v in have.values()):
                    got = ", ".join(f"{s} {v:g}" for s, v in have.items())
                    problems.append(f'{where}: "{n} fantasy points" matches nobody ({got})')

        draft = [("pick", int(a or b)) for a, b in PICK_RE.findall(text)]
        draft += [("round", ROUNDS[r.lower()]) for r in ROUND_RE.findall(text)]
        draft += [("year", int(y)) for y in DRAFT_YEAR_RE.findall(text)]
        draft += [("undrafted", None)] * len(UNDRAFTED_RE.findall(text))
        if draft and not slugs:
            problems.append(f"{where}: quotes a draft slot but names no player in `slug`/`about`")
        for kind, n in draft if slugs else []:
            field = {"pick": "draft_pick", "round": "draft_round", "year": "draft_year"}.get(kind)
            ok = [s for s in slugs
                  if (not any((bios.get(s) or {}).get(f) for f in ("draft_year", "draft_pick"))
                       if kind == "undrafted"
                      else (bios.get(s) or {}).get(field) == n)]
            if not ok:
                real = ", ".join(f"{s} {(bios.get(s) or {}).get('draft_year')} "
                                 f"R{(bios.get(s) or {}).get('draft_round')} "
                                 f"#{(bios.get(s) or {}).get('draft_pick')}" for s in slugs)
                problems.append(f"{where}: draft {kind}{'' if n is None else f' {n}'} matches nobody ({real})")

        card, media = t.get("card"), t.get("media")
        if card and media:
            problems.append(f"{where}: one picture per tweet, `card` or `media`")
        pic = card or media or {}
        kind, teams = pic.get("kind"), list(t.get("teams") or [])
        if kind == "ticker" and (pic.get("team") or "").upper() not in prices:
            problems.append(f"{where}: ticker card for {pic.get('team')!r}, which has no price on {batch['date']}")
        elif kind == "statline":
            slug = pic.get("slug") or t.get("slug")
            lines = {p["slug"] for side in ("away_players", "home_players") for p in (game or {}).get(side) or []}
            if slug not in lines:
                problems.append(f"{where}: stat line card for {slug!r}, who has no line in the tweet's game")
        elif kind == "boxscore" and (pic.get("team") or "").upper() not in teams:
            problems.append(f"{where}: box score picture's team must be one of the tweet's `teams`")
        elif kind == "headshot" and not (pic.get("slug") or t.get("slug")):
            problems.append(f"{where}: a headshot needs `slug`")
        elif pic and kind not in ("ticker", "statline", "chart", "boxscore", "headshot"):
            problems.append(f"{where}: unknown picture kind {kind!r}")

        rest = text
        moves = MOVE_RE.findall(text)
        if t.get("handle") in TICKER_HANDLES and len(moves) > MAX_TICKER_MOVES:
            problems.append(f"{where}: {len(moves)} moves quoted; a movers list again. "
                            f"Pick one story and quote at most {MAX_TICKER_MOVES}")
        for m in MOVE_RE.finditer(text):
            team, price, sign, pct = m.group(1), m.group(2), m.group(3), float(m.group(4))
            real = prices.get(team)
            if not real or real[1] is None:
                problems.append(f"{where}: no fair-value move for {team} on {batch['date']}")
                continue
            claimed = -pct if sign in "▼-−" else pct
            if abs(claimed - real[1]) > 0.051:
                problems.append(f"{where}: {team} {sign}{pct}% is not its move ({real[1]:+.1f}%)")
            if price and abs(_num(price) - real[0]) > 0.0051:
                problems.append(f"{where}: {team} NB¥{price} is not its price (NB¥{real[0]:.2f})")
            rest = rest.replace(m.group(0), " ", 1)
        for m in PRICE_RE.finditer(rest):
            team, price = m.group(1), m.group(2)
            real = prices.get(team)
            if not real:
                problems.append(f"{where}: no fair value for {team} on {batch['date']}")
            elif abs(_num(price) - real[0]) > (0.0051 if "." in price else 0.5):
                problems.append(f"{where}: {team} NB¥{price} is not its price (NB¥{real[0]:.2f})")
            rest = rest.replace(m.group(0), " ", 1)
        if t.get("handle") in TICKER_HANDLES and ("%" in rest or "NB¥" in rest):
            problems.append(f'{where}: a "%" or "NB¥" that isn\'t "<TEAM> ▲1.2%" or "<TEAM> NB¥123.45"')
    return problems


def load_games(api: str, date: str, first: str | None = None) -> dict:
    """Games on `date`, or on every day from `first` through `date` when one
    batch covers more than one night (`"since"` in the batch)."""
    day, end, games = Date.fromisoformat(first or date), Date.fromisoformat(date), []
    while day <= end:
        with urllib.request.urlopen(f"{api}/api/boxscores?date={day.isoformat()}", timeout=30) as r:
            games += json.load(r)
        day += timedelta(days=1)
    return {(g["away_team"], g["home_team"]): g for g in games}


def check(batch: dict, games: dict) -> list[str]:
    problems = []
    for i, t in enumerate(batch["tweets"], 1):
        where = f"tweet {i} (@{t.get('handle', '?')})"
        text = t.get("text", "")
        if len(text) > 280:
            problems.append(f"{where}: {len(text)} characters, over 280")
        text += "\n" + (t.get("note") or "")   # a Community Note's numbers are checked too
        teams = tuple(t.get("teams") or ())
        game = games.get(teams) if teams else None
        if teams and not game:
            problems.append(f"{where}: no game {teams[0]} @ {teams[1]} on {batch['date']}")
        slugs = [s for s in [t.get("slug"), *(t.get("about") or [])] if s]
        lines = {}
        if game:
            for side in ("away_players", "home_players"):
                for p in game.get(side) or []:
                    lines[p["slug"]] = p
        missing = [s for s in slugs if game and s not in lines]
        if missing:
            problems.append(f"{where}: {', '.join(missing)} did not play in that game")
        claims = STAT_RE.findall(text)
        if claims and not game:
            problems.append(f"{where}: quotes a stat line but names no game in `teams`")
        if claims and not slugs:
            problems.append(f"{where}: quotes a stat line but names no player in `slug`/`about`")
        for n, word in claims:
            key = STAT_WORDS[word.lower()]
            if lines and slugs and not any(lines.get(s, {}).get(key) == int(n) for s in slugs):
                have = ", ".join(f"{s} {lines[s].get(key)}" for s in slugs if s in lines)
                problems.append(f"{where}: \"{n} {word}\" matches nobody ({key}: {have})")
        for a, b in SCORE_RE.findall(text):
            a, b = int(a), int(b)
            if min(a, b) < 60:
                continue  # a shooting line, "9-17", not a score
            if not game or {a, b} != {game["away_score"], game["home_score"]}:
                real = f"{game['away_score']}-{game['home_score']}" if game else "no game"
                problems.append(f"{where}: score {a}-{b} is not the final ({real})")
    return problems


def _roll(date: str, what: str) -> float:
    """A number in [0, 1) fixed by the date: the same cast every run of a night."""
    return int(hashlib.sha256(f"{date}:{what}".encode()).hexdigest()[:8], 16) / 0x100000000


def big_moves(prices: dict) -> list[tuple[str, float]]:
    """The day's moves of BIG_MOVE% or more, biggest first, at most two."""
    big = [(t, m) for t, (_, m) in prices.items() if m is not None and abs(m) >= BIG_MOVE]
    return sorted(big, key=lambda x: -abs(x[1]))[:MAX_TICKER_MOVES]


def cast(date: str, prices: dict | None = None) -> dict:
    on = [h for h, p in CAST_ODDS.items() if _roll(date, h) < p]
    big = big_moves(prices or {})
    if big and "NBNTicker" not in on:
        on.append("NBNTicker")
    modes = list(GARY_MODES)
    thread = on[int(_roll(date, "thread-who") * len(on))] if on and _roll(date, "thread") < THREAD_ODDS else None
    angles = list(TICKER_ANGLES)
    return {"on": on, "off": [h for h in CAST_ODDS if h not in on],
            "gary": modes[int(_roll(date, "gary") * len(modes))], "thread": thread,
            "ticker": "big" if big else angles[int(_roll(date, "ticker") * len(angles))],
            "big": big}


def movers_text(big: list[tuple[str, float]]) -> str:
    return " and ".join(f"{t} {'▲' if m > 0 else '▼'}{abs(m):.1f}%" for t, m in big)


def ticker_lead(text: str) -> str | None:
    """The first team a ticker post prices or moves: the team it is about."""
    hits = [(m.start(), m.group(1)) for r in (MOVE_RE, PRICE_RE) for m in r.finditer(text)]
    return min(hits)[1] if hits else None


def recent_ticker_leads(recent: list[dict]) -> list[str]:
    posts = [t for t in recent if t.get("handle") in TICKER_HANDLES][:TICKER_LEAD_GAP]
    return [x for x in (ticker_lead(t.get("text", "")) for t in posts) if x]


def check_cast(batch: dict, recent: list[dict], prices: dict) -> list[str]:
    c, tweets = cast(batch["date"], prices), batch["tweets"]
    big_teams = {t for t, _ in c["big"]}
    problems, counts = [], {}
    known = {t["id"] for t in recent}
    for i, t in enumerate(tweets, 1):
        h = t.get("handle", "")
        where = f"tweet {i} (@{h})"
        counts[h] = counts.get(h, 0) + 1
        if h in c["off"]:
            problems.append(f"{where}: @{h} rests tonight (--cast {batch['date']})")
        for k in ("reply_to", "quote_of"):
            v = t.get(k)
            m = REF_RE.match(v) if isinstance(v, str) else None
            if isinstance(v, str) and not (m and 1 <= int(m.group(1)) < i):
                problems.append(f'{where}: {k} "{v}" is not an earlier tweet in this batch')
            elif isinstance(v, int) and v not in known:
                problems.append(f"{where}: {k} #{v} is not one of the last {RECENT} tweets")
        if h == "GaryOnTheBeat":
            if c["gary"] == "reply" and not t.get("reply_to"):
                problems.append(f"{where}: Gary's mode tonight is reply; set reply_to")
            if c["gary"] == "grumble" and len(t.get("text", "")) > GRUMBLE_MAX:
                problems.append(f"{where}: Gary's mode tonight is grumble, under {GRUMBLE_MAX} characters")
        if h in TICKER_HANDLES:
            lead = ticker_lead(t.get("text", ""))
            if big_teams and counts[h] == 1 and lead not in big_teams:
                problems.append(f"{where}: tonight's story is {movers_text(c['big'])}; lead with it")
            elif lead and lead not in big_teams and lead in recent_ticker_leads(recent):
                problems.append(f"{where}: leads with {lead}, the team one of the last "
                                f"{TICKER_LEAD_GAP} ticker posts led with; find another story")
        if len(t.get("note") or "") > 280:
            problems.append(f"{where}: the note is over 280 characters")
    for h, n in counts.items():
        cap = 3 if h == c["thread"] else MAX_POSTS.get(h, 1)
        if h in CAST_ODDS and n > cap:
            problems.append(f"@{h} posted {n} times; at most {cap} tonight")
    if big_teams and not any(counts.get(h) for h in TICKER_HANDLES):
        problems.append(f"no @NBNTicker post; tonight's market story is {movers_text(c['big'])}")
    if sum(1 for t in tweets if t.get("note")) > MAX_NOTES:
        problems.append(f"more than {MAX_NOTES} Community Note in the batch")
    if len(tweets) >= 4 and not any(t.get("reply_to") or t.get("quote_of") for t in tweets):
        problems.append("no reply or quote tweet in the batch; answer at least one tweet")
    return problems


def stale_price_teams(today: dict | None, prev: dict, games: dict) -> list[str] | None:
    """Teams that played on the day but whose price row hasn't counted the
    game yet (same W+L as the day before). None when there is no row at all.
    The API reprices right after a clean build and about a minute after an
    injury commit, so this is usually a short wait, not a job to start."""
    if not today:
        return None
    gp = lambda x: (x or {}).get("w", 0) + (x or {}).get("l", 0)
    playing = sorted({t for pair in games for t in pair})
    return [t for t in playing if t in today["teams"] and gp(today["teams"][t]) <= gp(prev.get(t))]


def txn_line(t: dict) -> str:
    """One transaction in a line: type, teams, players. Enough for @NBNInsider
    and the ticker's "why"; read the full entry for anything more."""
    d = t.get("details") or {}
    teams, players = [], []
    for x in d.get("transfers") or []:
        teams += [x.get("from_team"), x.get("to_team")]
        players += [f"{a['slug']} {x.get('from_team')}→{x.get('to_team')}"
                    for a in x.get("assets") or [] if a.get("type") == "player"]
    teams += [d.get("team")] if d.get("team") else []
    players += [d["player"]] if isinstance(d.get("player"), str) else []
    teams = sorted({x for x in teams if x})
    return f"{t.get('type')} {'/'.join(teams)}: {', '.join(players) or t.get('description', '')}"[:200]


def print_cast(date: str, api: str):
    """Tonight's cast and just enough of the feed to write it."""
    today_row, prev_row = load_price_rows(api, date)
    games = load_games(api, date)
    c, recent = cast(date, load_prices(api, date)), load_recent(api)
    clip = lambda s, n=110: (s.replace("\n", " / ")[:n] + "…") if len(s) > n else s.replace("\n", " / ")
    stale = stale_price_teams(today_row, prev_row, games)
    if stale is None:
        print(f"PRICES: no fair-value row for {date} yet; run --cast again in a minute")
    elif stale:
        print(f"PRICES STALE: {', '.join(stale)} played but the price hasn't counted it. The API reprices "
              "right after a clean build and ~1 min after an injury commit: run --cast again in a minute")
    else:
        print("PRICES: current")
    txns = [t for t in load_json(f"{api}/api/transactions?limit=50").get("transactions") or []
            if t.get("date") == date]
    if txns:
        print("TRANSACTIONS today (@NBNInsider; the ticker's why):")
        for t in txns:
            print(f"  {txn_line(t)}")
    print(f"MAY POST: {', '.join(c['on'])}  (+ @NBNInsider if the ledger moved; fans and players free)")
    print(f"RESTING: {', '.join(c['off'])}")
    print(f"GARY MODE: {c['gary']}: {GARY_MODES[c['gary']]}")
    if "NBNTicker" in c["on"]:
        leads = recent_ticker_leads(recent)
        if c["big"]:
            print(f"TICKER ANGLE (must post): {TICKER_ANGLES_BIG.format(movers=movers_text(c['big']))}")
            for t, _ in c["big"]:
                mp = (today_row or {}).get("teams", {}).get(t, {}).get("mood_parts") or {}
                print(f"  {t} mood_parts: " + ", ".join(f"{k} {v:+.3f}" for k, v in mp.items()))
        else:
            print(f"TICKER ANGLE: {c['ticker']}: {TICKER_ANGLES[c['ticker']]}"
                  + (f" (not led by {', '.join(leads)})" if leads else ""))
    print(f"THREAD: {'@' + c['thread'] + ' may post 2-3 tweets chained by reply_to' if c['thread'] else 'none'}")
    for h in c["on"]:
        mine = [t for t in recent if t["handle"] == h][:3]
        if mine:
            print(f"\n@{h}, last posts (change the shape):")
            for t in mine:
                print(f"  {t['date']}: {clip(t['text'])}")
    playing = {x for pair in games for x in pair}
    fans = {}
    for t in recent:
        if t.get("team") in playing and t.get("source") != "member" and not t.get("slug") \
                and t["handle"] not in CAST_ODDS and t["handle"] not in fans:
            fans[t["handle"]] = t
    if fans:
        print("\nFAN ACCOUNTS for tonight's teams (keep each one's voice):")
        for h, t in fans.items():
            print(f"  {t['team']} @{h} \"{t['name']}\": {clip(t['text'], 90)}")
    if recent:
        print("\nREPLY TARGETS (reply_to / quote_of by number):")
        for t in recent[:12]:
            print(f"  #{t['id']} @{t['handle']}: {clip(t['text'], 70)}")


def check_charts(batch: dict, api: str) -> list[str]:
    """Every `chart` card, resolved by the API without drawing it."""
    tweets = [{k: v for k, v in t.items() if k not in CHECK_ONLY} for t in batch["tweets"]]
    if not any((t.get("card") or {}).get("kind") == "chart" for t in tweets):
        return []
    req = urllib.request.Request(f"{api}/api/tweets/charts/check", method="POST",
                                 data=json.dumps({"date": batch["date"], "tweets": tweets}).encode(),
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            res = json.load(r)
    except urllib.error.HTTPError as exc:
        return [f"chart check refused the batch: {exc.read().decode()[:400]}"]
    return [f"tweet {c['tweet']}: chart: {c['error']}" for c in res["charts"] if not c["ok"]]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("file", nargs="?")
    ap.add_argument("--out")
    ap.add_argument("--api", default="http://localhost:8001")
    ap.add_argument("--cast", metavar="DATE")
    args = ap.parse_args()
    if args.cast:
        return print_cast(args.cast, args.api)
    batch = json.load(open(args.file))
    games = load_games(args.api, batch["date"], batch.get("since"))
    problems = check(batch, games)
    prices = load_prices(args.api, batch["date"], batch.get("since"))
    problems += check_extras(batch, games, load_json(f"{args.api}/api/players"),
                             prices,
                             load_json(f"{args.api}/api/pickem/{batch['date']}")["scoring"])
    recent = load_recent(args.api)
    problems += check_repeats(batch, recent)
    problems += check_quotes(batch, load_quotes(args.api, batch["date"]))
    problems += check_cast(batch, recent, prices)
    problems += check_charts(batch, args.api)
    if any(t.get("handle") in FACT_HANDLES for t in batch["tweets"]):
        problems += check_facts(batch, *load_facts(args.api, batch["date"]))
    if problems:
        print("\n".join(problems))
        sys.exit(1)
    body = {"date": batch["date"],
            "tweets": [{k: v for k, v in t.items() if k not in CHECK_ONLY} for t in batch["tweets"]]}
    # `since` is for the checker only; the batch posts under its last date.
    if args.out:
        json.dump(body, open(args.out, "w"), indent=1)
    print(f"ok: {len(body['tweets'])} tweets for {batch['date']}")


if __name__ == "__main__":
    main()
