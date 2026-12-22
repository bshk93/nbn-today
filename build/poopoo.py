#!/usr/bin/env python3
"""
Writes the rosters committee's worklist: the picks it has open tasks on, and
the player bios with missing fields. With --sheet it also diffs nbn.today's
live cap/roster data against the league's published Google Sheet.

**The sheet comparison is off by default since 2026-12-22.** The sheet stopped
being updated around August 14, so the diff had come to report the site's own
moves as disagreements. The timer runs without the flag and never fetches the
sheet; `--sheet` brings the whole comparison back for one run (the next timer
run drops it again). Everything below about the sheet applies to --sheet.

Sheet is fetched via its "Publish to the web" xlsx export, which
auto-updates a few minutes after any edit -- not a frozen snapshot.

Compares, per team, for the site's current league year (from
/api/league-year, expected to match the sheet's "current" column):
  - Aggregate cap figures (guaranteed salary, hard-cap flag) -- sheet
    rows 39-49, sourced the same way cap-summary/ computes them.
  - MLE type/amount/remaining -- sheet G75:J77.
  - BAE year-used -- sheet's "Bi-Annual Exception -> Year Used" cell.
  - TPE remaining -- sheet's "Traded Player Exception -> Exception
    Amount Remaining" cell vs /api/trade-exceptions.
  - Player-level: every named row in the sheet's "Players" section is
    matched by name (same team first, then fuzzy, then league-wide) to
    a site roster entry, and the two are compared for real-salary
    amount, cap-hold amount, and "hold vs signed" status. Cell fill
    color is read to tell a cap hold apart from a real contract (see
    LEGEND_COLORS) -- reading raw values without this produces false
    conclusions, since the sheet lists holds in the same table as real
    contracts and only distinguishes them by row color. This is
    checked for every season column the sheet carries (currently
    the current year plus five more, read off the Players table's own
    header row rather than assumed), not just the current one -- a
    disagreement over what a player is owed in 28-29 is just as real
    as one over what they're owed right now, and used to be invisible
    until that season actually arrived. Per-player, per-season
    disagreements are collapsed into one "player_future_years" row
    (all differing out-years for that player, semicolon-joined) rather
    than one row per season, so a single stale extension doesn't
    balloon a team's diff table.

Separately, build_picks_report() does a full reconciliation of every
future draft pick (every year beyond the current draft class, both
rounds, all 30 teams) against the sheet's "Original Draft Picks" table --
reading not just the plain owner cell but the Details column (F) and any
cell Note attached to it, which is the only place split/swap/protection
language actually lives. Disagreements are cross-checked against the
site's own trade-transaction log (/api/transactions) before being
flagged, so a sheet that's merely lagging a real, already-logged trade
reads differently from a genuine open question.

Also, independent of the sheet entirely, build_completeness_report() audits
every player in player-bios.json (the site's whole player database, not
just current rosters -- see its own docstring) for missing fields (draft
year, height/weight/wingspan, dob, college, country, position, OVR) --
these are gaps in the site's own data, not disagreements with the sheet,
so they're reported under a separate "completeness" key rather than mixed
into a team's sheet-diff list.

Writes a single JSON snapshot to $NBS_DATA_DIR/poopoo.json for the
/committees/rosters page to render (cap/roster diffs under "teams", the picks
reconciliation under "picks", the bio audit under "completeness"). Run on
a timer (see poopoo.timer) aligned to the clock (:00/:10/:20/...) so
refreshes are predictable.

Env:
  NBN_API_BASE   override the API base URL (default http://127.0.0.1:8001)
  NBS_DATA_DIR   override the data dir (default /var/lib/nothing-but-stats)
  POOPOO_SHEET_URL  override the published-sheet xlsx URL
"""
import csv
import difflib
import functools
import io
import json
import os
import re
import sys
import unicodedata
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import openpyxl
import requests

DATA_DIR = Path(os.environ.get("NBS_DATA_DIR", "/var/lib/nothing-but-stats"))
API_BASE = os.environ.get("NBN_API_BASE", "http://127.0.0.1:8001")
OUT_FILE = DATA_DIR / "poopoo.json"
# Hand-written notes from whoever triaged a pick, pinned to its card on the
# Picks tab until the committee resolves it. Keyed "YEAR|ROUND|ORIG".
PICK_NOTES_FILE = DATA_DIR / "pick-committee-notes.json"
SHEET_URL = os.environ.get(
    "POOPOO_SHEET_URL",
    "https://docs.google.com/spreadsheets/d/e/2PACX-1vTqyqqC0O1U9O-2uwmMk6UIhSO58ukTa5HpXaU_IOQa3SEW8bLK5Wpjh_KA4YWePDgT2BIdhPO6Mieu/pub?output=xlsx",
)

TEAMS = [
    "ATL", "BKN", "BOS", "CHA", "CHI", "CLE", "DAL", "DEN", "DET", "GSW",
    "HOU", "IND", "LAC", "LAL", "MEM", "MIA", "MIL", "MIN", "NOP", "NYK",
    "OKC", "ORL", "PHI", "PHX", "POR", "SAC", "SAS", "TOR", "UTA", "WAS",
]

DOLLAR_TOLERANCE = 1000  # ignore diffs smaller than this (rounding noise)
FUZZY_NAME_THRESHOLD = 0.84  # difflib ratio for typo-tolerant same-team matching

# Known naming mismatches between the two sources that no generic normalizer
# fixes -- either a nickname (site uses the legal/roster name, sheet uses a
# common nickname) or a family-name-first convention the "last token is the
# surname" heuristic gets backwards. Keyed by sheet display name -> the
# normalized key it should resolve to (see normalize_name).
NAME_ALIASES = {
    "BUB CARRINGTON": "CARRINGTON CARLTON",
    "YANG HANSEN": "YANG HANSEN",  # family name first; skip the last-token-as-surname flip
    "CAMERON THOMAS": "THOMAS CAM",
    "BONES HYLAND": "HYLAND NAHSHON",
    "OLIVIER-MAXENCE PROSPER": "PROSPER OMAX",
    "YANIC KONAN NIEDERHAUSER": "KONAN NIEDERHAUSER YANIC",
    "MO GUEYE": "GUEYE MOUHAMED",
    "CAM BOOZER": "BOOZER CAMERON",
}

# Lowercase name particles that stay glued to the following word as part of a
# compound surname (e.g. "Tristan da Silva" -> surname "da Silva", not "Silva"
# alone) -- checked against the original-case token before upper-casing.
SURNAME_PARTICLES = {"da", "de", "van", "der", "von", "la", "le", "di", "dos", "del"}


def http_json(path):
    with urllib.request.urlopen(f"{API_BASE}{path}", timeout=30) as r:
        return json.loads(r.read().decode())


def parse_csv(text):
    return list(csv.DictReader(io.StringIO(text)))


def parse_salary(s):
    if not s:
        return 0
    try:
        return int(str(s).replace("$", "").replace(",", "").strip())
    except ValueError:
        return 0


# ── Name normalization ──────────────────────────────────────────────────

SUFFIXES = {"JR", "SR", "II", "III", "IV", "V"}


def normalize_name(name):
    """Maps both 'LAST, FIRST' (site) and 'First Last[ Jr.]' (sheet) to a
    common 'LAST FIRST' key, stripping accents/punctuation/suffixes so the
    two sources can be matched by name."""
    if not name:
        return ""
    alias = NAME_ALIASES.get(name.strip().upper())
    if alias:
        return alias
    name = "".join(c for c in unicodedata.normalize("NFKD", name) if not unicodedata.combining(c))
    clean = name.upper().replace(".", "").replace("'", "").replace("’", "")
    if "," in clean:
        last, first = clean.split(",", 1)
        return f"{last.strip()} {first.strip()}"
    raw_toks = name.replace(".", "").replace("'", "").replace("’", "").split()
    toks = clean.split()
    while toks and toks[-1] in SUFFIXES:
        toks.pop()
        raw_toks.pop()
    if len(toks) < 2:
        return " ".join(toks)
    surname_start = len(toks) - 1
    while surname_start > 0 and raw_toks[surname_start - 1].lower() in SURNAME_PARTICLES:
        surname_start -= 1
    surname = " ".join(toks[surname_start:])
    first = " ".join(toks[:surname_start])
    return f"{surname} {first}"


# ── Sheet-side extraction ───────────────────────────────────────────────

def classify(bio, season):
    """Mirrors cap-summary/index.html's classify() -- must stay in sync."""
    g = (bio.get("guaranteed") or {}).get(season)
    if g in ("0", 0):
        return "nongtd"
    hold = (bio.get("cap_holds") or {}).get(season)
    if hold == "PLAYER_OPT":
        return "player_opt"
    if hold == "TEAM_OPT":
        return "team_opt"
    if hold == "RFA":
        return "rfa"
    if hold == "UFA":
        return "ufa"
    return "guaranteed"


def sheet_aggregate(ws, col=6):
    """Normally rows 39-49, column F (=season col 1, index 6) -- but the
    whole "Roster Cap Figures" block is anchored dynamically off the
    "Guaranteed Salary" row label rather than a hardcoded row number,
    since a single team's tab can drift by a row versus the rest of the
    workbook -- e.g. PHI, found 2026-07-21, had its whole Roster Cap
    Figures block (including the hard-cap text row) shifted down by one
    row, landing "Second Apron"'s number in the cell the old hardcoded
    row 47 expected to be the "FIRST/SECOND APRON HARD CAP" text, which
    silently produced hard_cap=None for a team the site correctly shows
    as hard-capped. Same class of bug as the MLE block below."""
    def cell(r):
        v = ws.cell(row=r, column=col).value
        return v if isinstance(v, (int, float)) else 0

    anchor = None
    for r in range(1, ws.max_row + 1):
        label = ws.cell(row=r, column=1).value
        if isinstance(label, str) and label.strip().lower() == "guaranteed salary":
            anchor = r
            break
    if anchor is None:
        anchor = 39  # fallback to the standard template row

    hard_cap_text = ws.cell(row=anchor + 8, column=col).value
    hard_cap = None
    if hard_cap_text:
        t = str(hard_cap_text).upper()
        if "SECOND" in t:
            hard_cap = "second_apron"
        elif "FIRST" in t:
            hard_cap = "first_apron"

    return {
        "guaranteed_salary": cell(anchor),
        "cap_holds": cell(anchor + 1),
        "cap_space": cell(anchor + 2),
        "salary_cap": cell(anchor + 3),
        "first_apron_space": cell(anchor + 4),
        "first_apron": cell(anchor + 5),
        "second_apron_space": cell(anchor + 6),
        "second_apron": cell(anchor + 7),
        "hard_cap": hard_cap,
        "nbn_hard_cap_space": cell(anchor + 9),
        "nbn_hard_cap": cell(anchor + 10),
    }


def sheet_mle(ws):
    """MLE type/amount/remaining. Searched dynamically for the 'Exception Type'
    header row (normally G75, data on the next two rows) rather than hardcoded,
    since a single team's tab can drift by a row versus the rest of the workbook
    -- e.g. PHI, found 2026-07-20, had its whole MLE block shifted down by one
    row, landing the literal header text "Amount" in the cell the old hardcoded
    row expected to be a number, which crashed the diff for all 30 teams."""
    def num(v):
        return v if isinstance(v, (int, float)) else 0

    for r in range(70, 82):
        if ws.cell(row=r, column=7).value == "Exception Type":
            return {
                "type": ws.cell(row=r + 1, column=7).value,
                "amount": num(ws.cell(row=r + 1, column=9).value),
                "remaining": num(ws.cell(row=r + 2, column=9).value),
            }
    return {"type": None, "amount": 0, "remaining": 0}


def sheet_bae(ws):
    for r in range(78, 96):
        if ws.cell(row=r, column=7).value == "Year Used":
            return ws.cell(row=r, column=9).value
    return None


def sheet_tpe(ws):
    """Traded Player Exception amount remaining -- single slot, one row below
    the 'Exception Amount Remaining' label (col G/I), found dynamically since
    it shifts a row depending on how many draft-pick rows precede it."""
    for r in range(90, 100):
        if ws.cell(row=r, column=7).value == "Exception Amount Remaining":
            return ws.cell(row=r, column=9).value or 0
    return 0


def sheet_original_picks(ws):
    """Original Draft Picks table: col A=Year, B=Round, D=Current Owner,
    F=Details (plus any cell Note attached to F -- the hover-note feature,
    which carries the actual swap/protection language for split picks).
    Year is merged/blank on the 2nd-round row beneath each 1st-round row.
    Stops at the "Acquired Draft Picks" table, which reuses the same columns
    with different semantics (col D = the *origin* team of a pick this team
    acquired) -- a secondary cross-reference view of the same underlying
    picks, not a second source of truth, so it isn't parsed here."""
    rows = []
    last_year = None
    for r in range(76, 160):
        label = ws.cell(row=r, column=1).value
        if isinstance(label, str) and "acquired" in label.lower():
            break
        year_cell = ws.cell(row=r, column=1).value
        round_cell = ws.cell(row=r, column=2).value
        owner_cell = ws.cell(row=r, column=4).value
        details_cell = ws.cell(row=r, column=6)
        if round_cell not in ("1st", "2nd"):
            continue
        if year_cell:
            last_year = year_cell
        if last_year is None:
            continue
        rows.append({
            "year": int(float(last_year)),
            "round": 1 if round_cell == "1st" else 2,
            "owner_raw": str(owner_cell).strip() if owner_cell else None,
            "details": str(details_cell.value).strip() if details_cell.value else None,
            "note": details_cell.comment.text.strip() if details_cell.comment else None,
        })
    return rows


def sheet_acquired_picks(ws):
    """The "Acquired Draft Picks" table under the original picks: one row per
    pick this team holds a share of, col D = the pick's origin team (or
    "SAS/OKC" for a swap), F = Details with its cell note. It isn't a second
    source of truth, but it is where the sheet says who *holds* a pick, so
    it is the first place two tabs contradict each other."""
    rows = []
    started = False
    last_year = None
    for r in range(76, 220):
        label = ws.cell(row=r, column=1).value
        if isinstance(label, str) and "acquired" in label.lower():
            started = True
            continue
        if not started:
            continue
        round_cell = ws.cell(row=r, column=2).value
        if round_cell not in ("1st", "2nd"):
            continue
        year_cell = ws.cell(row=r, column=1).value
        if year_cell:
            try:
                last_year = int(float(year_cell))
            except (TypeError, ValueError):
                continue
        if last_year is None:
            continue
        from_cell = ws.cell(row=r, column=4).value
        details_cell = ws.cell(row=r, column=6)
        rows.append({
            "year": last_year,
            "round": 1 if round_cell == "1st" else 2,
            "from_raw": str(from_cell).strip() if from_cell else None,
            "details": str(details_cell.value).strip() if details_cell.value else None,
            "note": details_cell.comment.text.strip() if details_cell.comment else None,
        })
    return rows


def build_legend(ws):
    """Reads the Legend row (row 3, cols 6-9) to map fill color -> hold type,
    rather than hardcoding RGB values -- self-adjusts if the sheet's palette
    ever changes. Only UFA/RFA are treated as true cap holds for comparison
    purposes; Player Option/Team Option cells carry real conditional salary
    (still counted in Guaranteed Salary on both sides) so they're compared
    as ordinary contracts, not holds."""
    legend = {}
    for c in range(6, 10):
        label = ws.cell(row=3, column=c).value
        fill = ws.cell(row=3, column=c).fill
        if not label or fill.fill_type != "solid":
            continue
        rgb = fill.fgColor.rgb if fill.fgColor else None
        if not rgb:
            continue
        label_u = str(label).upper()
        if "UFA" in label_u:
            legend[rgb] = "UFA"
        elif "RFA" in label_u:
            legend[rgb] = "RFA"
    return legend


def sheet_season_headers(ws, row=4, start_col=6):
    """Reads the Players table's own header row for its season columns
    (normally F:K, "2026-27".."2031-32") instead of assuming a fixed count --
    read dynamically so a sheet that adds or drops a future year doesn't
    silently truncate/misalign the comparison. Returns an ordered list of
    (column_index, season_key) with season_key normalized to the site's
    "YY-YY" convention ("2026-27" -> "26-27"); stops at the first column
    that isn't a bare "YYYY-YY" label."""
    cols = []
    c = start_col
    while True:
        v = ws.cell(row=row, column=c).value
        if not v or not re.match(r"^\d{4}-\d{2}$", str(v).strip()):
            break
        cols.append((c, str(v).strip()[2:]))
        c += 1
    return cols


def sheet_players(ws, legend, season_cols):
    """Parses the main 'Players' section (row 5 through 'Two-Way Contracts').
    Returns a list of {name, salary, hold, pick_num, years} dicts. `hold` is
    'UFA', 'RFA', or None (real/conditional-real contract, see build_legend);
    `salary`/`hold` reflect the first (current) season column only, kept for
    every caller that only ever cared about the current year. `years` carries
    the same {salary, hold} shape for every column in season_cols, keyed by
    season -- fill color is read per-cell, not just for column F, since a
    trailing UFA/RFA hold color can land on any out-year column.
    'Pick#N' placeholder rows (an unsigned pick's rookie-scale cap hold, no
    real name yet) and 'Empty Roster Charge' rows (a roster-spot hold, not a
    player at all) are surfaced separately from named players -- pick_num is
    set for the former, both are skipped for name-matching purposes."""
    rows = []
    for r in range(5, 37):
        label = ws.cell(row=r, column=1).value
        if isinstance(label, str) and ("two-way" in label.lower() or "dead cap" in label.lower()):
            break
        if not label:
            continue
        name = str(label).strip()
        years = {}
        for col_idx, season_key in season_cols:
            cell = ws.cell(row=r, column=col_idx)
            cell_salary = cell.value if isinstance(cell.value, (int, float)) else 0
            fill = cell.fill
            rgb = fill.fgColor.rgb if fill.fill_type == "solid" and fill.fgColor else None
            years[season_key] = {"salary": cell_salary, "hold": legend.get(rgb)}
        cur_key = season_cols[0][1] if season_cols else None
        cur = years.get(cur_key, {"salary": 0, "hold": None})
        salary, hold = cur["salary"], cur["hold"]
        pick_match = re.match(r"pick\s*#\s*(\d+)", name, re.IGNORECASE)
        if pick_match:
            rows.append({"name": name, "salary": salary, "hold": hold, "pick_num": int(pick_match.group(1)), "years": years})
        elif name.lower() == "empty roster charge":
            continue
        else:
            rows.append({"name": name, "salary": salary, "hold": hold, "pick_num": None, "years": years})
    return rows


def sheet_dead_cap(ws):
    """Parses the 'Dead Cap Figures' section (right below Two-Way Contracts,
    same row shape as sheet_players but without hold-color semantics --
    dead cap is never a hold, always a flat charge). Returns {name: salary}.
    Not matched against site players during normal name-matching (see
    sheet_players/diff_players) -- used separately so a site player the
    sheet books as dead cap but the site still carries as an active
    RFA/UFA hold reports as a precise 'player_dead_cap_mismatch' instead of
    the vaguer generic 'player_extra' (site has no counterpart anywhere)."""
    rows = {}
    in_section = False
    for r in range(5, 40):
        label = ws.cell(row=r, column=1).value
        if isinstance(label, str) and "dead cap" in label.lower():
            in_section = True
            continue
        if not in_section:
            continue
        if not label:
            break  # first blank row after the section header ends the block
        salary = ws.cell(row=r, column=6).value
        rows[str(label).strip()] = salary if isinstance(salary, (int, float)) else 0
    return rows


def load_sheet():
    import tempfile
    fd, tmp_path = tempfile.mkstemp(suffix=".xlsx", prefix="poopoo-sheet-")
    os.close(fd)
    tmp = Path(tmp_path)
    resp = requests.get(SHEET_URL, timeout=60)
    resp.raise_for_status()
    tmp.write_bytes(resp.content)
    # read_only=False: need real (non-cached-value-only) cell formatting to
    # read fill colors for cap-hold detection -- costs ~15-20s over read_only
    # for the full 30-team workbook, fine for a 10-minute timer.
    wb = openpyxl.load_workbook(tmp, read_only=False, data_only=True)
    result = {}
    legend = None
    season_cols = None
    for team in TEAMS:
        if team not in wb.sheetnames:
            continue
        ws = wb[team]
        if legend is None:
            legend = build_legend(ws)
        if season_cols is None:
            # Read once off the first team's tab, same as the legend --
            # every tab shares the same template layout for this header.
            season_cols = sheet_season_headers(ws)
        result[team] = {
            "aggregate": sheet_aggregate(ws),
            "mle": sheet_mle(ws),
            "bae_year_used": sheet_bae(ws),
            "tpe_remaining": sheet_tpe(ws),
            "picks": sheet_original_picks(ws),
            "acquired": sheet_acquired_picks(ws),
            "players": sheet_players(ws, legend or {}, season_cols or []),
            "dead_cap": sheet_dead_cap(ws),
        }
    tmp.unlink(missing_ok=True)
    return result, (season_cols or [])


# ── Site-side extraction ────────────────────────────────────────────────

# Each season's 2-year veteran minimum, keyed by season. The sheet writes a
# hold for a player coming off a minimum deal as "$1"; the site prices it
# (§ 3.10: the minimum, capped at the 2-year vet minimum, since 2026-09-24).
# Both mean the same hold, so a site figure at or under this cap against a
# sheet "$1" is not a disagreement. Filled by load_site.
MIN_HOLD_CAP = {}


def is_min_hold_shorthand(sheet_sal, site_sal, season):
    cap = MIN_HOLD_CAP.get(season)
    return bool(cap) and sheet_sal <= 1 and 1 < site_sal <= cap


def load_site(season, players, season_keys):
    cap_levels = http_json("/api/cap-levels")
    for skey, lv in cap_levels.items():
        two_yr = ((lv or {}).get("min_salary_scale") or {}).get("2")
        if two_yr:
            MIN_HOLD_CAP[skey] = two_yr
    team_state = http_json("/api/team-state")
    all_picks = http_json("/api/picks")
    trade_exceptions = http_json("/api/trade-exceptions")
    levels = cap_levels.get(season, {})

    result = {}
    for team in TEAMS:
        # Via the API, not a file path. This used to read
        # the repo's own `data/{team}-roster.csv`, which stopped existing 2026-08-19
        # when the data moved out of the repo — and because the failure was
        # swallowed below, every team silently read as an empty roster and the
        # report claimed all ~430 rostered players were missing from the site.
        # The API is the same source nginx serves and cannot be moved out from
        # under this script.
        roster_rows = [r for r in http_json(f"/api/roster/{team}")["rows"]
                       if r.get("SLUG")]
        try:
            dead_rows = http_json(f"/api/deadcap/{team}")
        except Exception:
            dead_rows = []

        cats = {k: 0 for k in ("guaranteed", "dead", "nongtd", "team_opt", "player_opt", "rfa", "ufa")}
        team_players = []
        for r in roster_rows:
            bio = players.get(r["SLUG"])
            if not bio:
                continue
            is_dead = bio.get("type") == "dead" or r.get("TYPE") == "dead"
            salary = parse_salary((bio.get("salaries") or {}).get(season))
            if is_dead or bio.get("type") == "two-way":
                # Two-way players live in the sheet's separate "Two-Way Contracts"
                # table (not parsed for comparison here -- salaries are $0/nominal
                # on both sides, not cap-relevant) so they'd only ever show up as
                # false player_extra noise against the main Players section.
                continue
            if bio.get("type") == "draft-rights":
                team_players.append({
                    "slug": r["SLUG"], "name": bio.get("name", ""), "salary": 0,
                    "hold": None, "cat": "draft-rights",
                    "draft_pick": bio.get("draft_pick"), "draft_year": bio.get("draft_year"),
                })
                continue
            if not salary:
                continue
            cat = classify(bio, season)
            cats[cat] += salary
            # Same {salary, hold, cat} shape as the current season, but for
            # every season the sheet's Players table carries a column for --
            # cheap to build (bio is already loaded whole) and is what lets
            # diff_players compare out-year salaries/holds, not just this one.
            years = {}
            for skey in season_keys:
                s_sal = parse_salary((bio.get("salaries") or {}).get(skey))
                s_cat = classify(bio, skey)
                years[skey] = {
                    "salary": s_sal,
                    "hold": "UFA" if s_cat == "ufa" else ("RFA" if s_cat == "rfa" else None),
                    "cat": s_cat,
                }
            team_players.append({
                "slug": r["SLUG"], "name": bio.get("name", ""), "salary": salary,
                "hold": "UFA" if cat == "ufa" else ("RFA" if cat == "rfa" else None),
                "cat": cat, "draft_pick": bio.get("draft_pick"), "draft_year": bio.get("draft_year"),
                "years": years,
            })
        for r in dead_rows:
            cats["dead"] += parse_salary(r.get(season))

        guaranteed_salary = cats["guaranteed"] + cats["dead"] + cats["nongtd"] + cats["team_opt"] + cats["player_opt"]
        cap_holds = cats["rfa"] + cats["ufa"]
        total = guaranteed_salary + cap_holds

        ts_cur = (team_state.get(team) or {}).get("current", {})

        result[team] = {
            "aggregate": {
                "guaranteed_salary": guaranteed_salary,
                "cap_holds": cap_holds,
                "cap_space": (levels.get("cap") or 0) - total,
                "salary_cap": levels.get("cap") or 0,
                "first_apron_space": (levels.get("apron1") or 0) - total,
                "first_apron": levels.get("apron1") or 0,
                "second_apron_space": (levels.get("apron2") or 0) - total,
                "second_apron": levels.get("apron2") or 0,
                "hard_cap": ts_cur.get("hard_cap"),
                "nbn_hard_cap_space": (levels.get("hard_cap") or 0) - total,
                "nbn_hard_cap": levels.get("hard_cap") or 0,
            },
            "mle": {
                "type": ts_cur.get("mle_type"),
                "used": ts_cur.get("mle_used", 0),
            },
            "bae_available": (team_state.get(team) or {}).get("bae_available"),
            # An expired TPE is still listed (flagged `expired`) but can't be
            # spent -- the trade validator refuses it -- so it isn't room.
            "tpe_remaining": sum(e.get("remaining", 0) for e in trade_exceptions.get(team, [])
                                 if not e.get("expired")),
            "players": team_players,
        }

    picks_by_orig = {}
    for p in all_picks:
        picks_by_orig.setdefault(p["orig"], []).append(p)
    return result, picks_by_orig


# ── Diffing ──────────────────────────────────────────────────────────────

AGGREGATE_FIELDS = [
    ("guaranteed_salary", "Guaranteed Salary"),
    ("hard_cap", "Hard Cap"),
]
# Cap Holds / Cap Space / First & Second Apron Space are deliberately excluded:
# cap-summary's own site-side total doesn't yet track roster-spot holds or
# unsigned-draft-pick holds (see its CATEGORIES comment), so those fields
# mismatch for ~29/30 teams every single run regardless of anything actually
# being wrong -- pure noise until that's tracked as real site-side data.
# The player-level checks below (name-matched) sidestep this gap entirely,
# since roster-spot/unsigned-pick holds never appear as named rows anyway.


def money_diff(a, b):
    return abs((a or 0) - (b or 0)) > DOLLAR_TOLERANCE


def fmt_money(n):
    return f"${n:,.0f}"


def describe_player(p):
    """'UFA $2,450,000' / 'RFA $19,269,273' / 'TEAM_OPT $2,150,917' /
    'signed $16,200,000' -- used wherever only one side has a name-matched
    entry, so a player_missing/player_extra diff shows what status the side
    that DOES have them gave them, not just a bare dollar figure. Site-side
    dicts carry `cat` (team_opt/player_opt, distinct from a plain guaranteed
    year); sheet-side dicts don't, since the sheet only colors true UFA/RFA
    holds -- a Team/Player Option year reads as ordinary contract color on
    the sheet, so there's nothing to key off there. Without this, a real
    team option reads as an indistinguishable "signed" contract."""
    if p["hold"]:
        return f"{p['hold']} {fmt_money(p['salary'])}"
    cat = p.get("cat")
    if cat in ("team_opt", "player_opt"):
        return f"{cat.upper()} {fmt_money(p['salary'])}"
    return f"signed {fmt_money(p['salary'])}"


def compare_season_cell(sp_year, wp_year, season=None):
    """One out-year's {salary, hold[, cat]} cell, sheet vs site. Returns
    None if they agree (or neither side has anything on file for that
    season -- most out-years past a contract's real length are just blank,
    not a claim of $0). Otherwise returns a dict:
      {"kind": "uncalculated", "sheet": label} -- both sides agree it's a
        hold, but the site has never priced it (a $0/$1 placeholder, same
        systemic gap diff_players already reports for the current season
        as player_hold_uncalculated -- the caller folds this into that
        same grouped category rather than a fresh per-player dispute).
      {"kind": "mismatch", "sheet": label, "site": label, "mag": dollars-or-None}
        -- a real disagreement. mag is the dollar magnitude when both sides
        gave a comparable number, else None (status/presence disagreement,
        nothing to subtract).
    Mirrors the current-season status -> hold -> signed-amount comparison
    in diff_players, collapsed to one verdict per season since mismatches
    get joined into one row per player rather than exploding the table by
    season."""
    s_sal, s_hold = sp_year.get("salary", 0) or 0, sp_year.get("hold")
    w_sal, w_hold, w_cat = wp_year.get("salary", 0) or 0, wp_year.get("hold"), wp_year.get("cat")

    s_has = bool(s_hold) or s_sal > 0
    w_has = bool(w_hold) or w_sal > 0
    if not s_has and not w_has:
        return None

    def sheet_label():
        if s_hold:
            return f"{s_hold} {fmt_money(s_sal)}"
        return fmt_money(s_sal) if s_sal else "no data"

    def site_label():
        if w_hold:
            return f"{w_hold} {fmt_money(w_sal)}"
        if w_cat in ("team_opt", "player_opt") and w_sal:
            return f"{w_cat.upper()} {fmt_money(w_sal)}"
        return fmt_money(w_sal) if w_sal else "no data"

    if s_hold and w_hold and w_sal <= 1:
        if s_sal <= 1:
            return None  # neither side has a real figure -- nothing to flag either way
        return {"kind": "uncalculated", "sheet": sheet_label()}
    if s_hold and s_hold == w_hold and is_min_hold_shorthand(s_sal, w_sal, season):
        return None  # the sheet's "$1" for a minimum hold, priced on the site

    if not s_has or not w_has:
        return {"kind": "mismatch", "sheet": sheet_label(), "site": site_label(), "mag": None}
    if bool(s_hold) != bool(w_hold):
        return {"kind": "mismatch", "sheet": sheet_label(), "site": site_label(), "mag": None}
    if s_hold and w_hold and s_hold != w_hold:
        return {"kind": "mismatch", "sheet": sheet_label(), "site": site_label(), "mag": None}
    if money_diff(s_sal, w_sal):
        return {"kind": "mismatch", "sheet": sheet_label(), "site": site_label(), "mag": abs(s_sal - w_sal)}
    return None


def build_site_name_index(site_data):
    """slug/team lookup by normalized name, across the whole league, for
    cross-team conflict detection (a player the sheet and site disagree
    about which team holds)."""
    index = {}
    for team, data in site_data.items():
        for p in data["players"]:
            if p["cat"] == "draft-rights":
                continue
            index.setdefault(normalize_name(p["name"]), []).append((team, p))
    return index


def build_sheet_name_index(sheet_data):
    index = {}
    for team, data in sheet_data.items():
        for p in data["players"]:
            if p["pick_num"] is not None:
                continue
            index.setdefault(normalize_name(p["name"]), []).append((team, p))
    return index


def find_fuzzy(name_key, candidates_by_key):
    """Best fuzzy match among a dict's keys, for typo-tolerant matching
    (e.g. sheet 'Read' vs site 'Reed'). Returns the matched key or None."""
    best, best_ratio = None, FUZZY_NAME_THRESHOLD
    for key in candidates_by_key:
        ratio = difflib.SequenceMatcher(None, name_key, key).ratio()
        if ratio > best_ratio:
            best, best_ratio = key, ratio
    return best


def diff_players(team, sheet_players_list, site_players_list, site_name_index, sheet_name_index, sheet_dead_cap, season_keys, current_season):
    diffs = []
    dead_cap_by_key = {normalize_name(name): salary for name, salary in sheet_dead_cap.items()}
    site_by_key = {}
    for p in site_players_list:
        if p["cat"] == "draft-rights":
            continue
        site_by_key.setdefault(normalize_name(p["name"]), []).append(p)

    matched_site_keys = set()

    for sp in sheet_players_list:
        if sp["pick_num"] is not None:
            continue  # handled by diff_picks_signed
        key = normalize_name(sp["name"])
        site_matches = site_by_key.get(key)
        matched_key = key
        if not site_matches:
            fuzzy_key = find_fuzzy(key, site_by_key)
            if fuzzy_key:
                site_matches = site_by_key.get(fuzzy_key)
                matched_key = fuzzy_key

        if site_matches:
            matched_site_keys.add(matched_key)
            wp = site_matches[0]
            sheet_is_hold = sp["hold"] is not None
            site_is_hold = wp["hold"] is not None
            if sheet_is_hold != site_is_hold:
                # Fall back through cat (team_opt/player_opt) before "signed" --
                # the sheet has no cat (only UFA/RFA fill colors), so it always
                # falls straight to "signed" when not a hold.
                sheet_label = (f"{sp['hold']} hold {fmt_money(sp['salary'])}" if sheet_is_hold
                               else f"signed {fmt_money(sp['salary'])}")
                wp_cat = wp.get("cat")
                if site_is_hold:
                    site_label = f"{wp['hold']} hold {fmt_money(wp['salary'])}"
                elif wp_cat in ("team_opt", "player_opt"):
                    site_label = f"{wp_cat.upper()} {fmt_money(wp['salary'])}"
                else:
                    site_label = f"signed {fmt_money(wp['salary'])}"
                diffs.append({
                    "category": "player_status", "field": sp["name"],
                    "sheet": sheet_label,
                    "site": site_label,
                })
            elif sheet_is_hold and site_is_hold:
                if wp["salary"] <= 1 and sp["salary"] <= 1:
                    pass  # neither side has a real figure -- nothing to flag either way
                elif sp["hold"] == wp["hold"] and is_min_hold_shorthand(sp["salary"], wp["salary"], current_season):
                    pass  # the sheet's "$1" for a minimum hold, priced on the site
                elif wp["salary"] <= 1:
                    # Site has never computed a real hold value for this player at
                    # all (a literal "$1" placeholder, not a competing formula) --
                    # a systemic gap, not a per-player dispute. Distinct category
                    # so it doesn't read as dozens of individual financial disagreements.
                    diffs.append({
                        "category": "player_hold_uncalculated", "field": sp["name"],
                        "sheet": f"{sp['hold']} {fmt_money(sp['salary'])}",
                        "site": "not yet calculated",
                    })
                elif sp["hold"] != wp["hold"] or money_diff(sp["salary"], wp["salary"]):
                    diffs.append({
                        "category": "player_hold", "field": sp["name"],
                        "sheet": f"{sp['hold']} {fmt_money(sp['salary'])}",
                        "site": f"{wp['hold']} {fmt_money(wp['salary'])}",
                    })
            else:
                if money_diff(sp["salary"], wp["salary"]):
                    diffs.append({
                        "category": "player_salary", "field": sp["name"],
                        "sheet": fmt_money(sp["salary"]), "site": fmt_money(wp["salary"]),
                    })

            # Out-years: every season beyond the current one, collapsed into
            # one row for this player rather than one row per season (see
            # compare_season_cell docstring). Uncalculated future holds fold
            # into the existing player_hold_uncalculated grouped category
            # instead of padding out this player's own combined row.
            future_hits = []
            for skey in season_keys:
                if skey == current_season:
                    continue
                cmp = compare_season_cell(sp.get("years", {}).get(skey, {}), wp.get("years", {}).get(skey, {}), skey)
                if not cmp:
                    continue
                if cmp["kind"] == "uncalculated":
                    diffs.append({
                        "category": "player_hold_uncalculated", "field": f"{sp['name']} ({skey})",
                        "sheet": cmp["sheet"], "site": "not yet calculated",
                    })
                else:
                    future_hits.append((skey, cmp))
            if future_hits:
                mags = [c["mag"] for _, c in future_hits if c["mag"] is not None]
                diffs.append({
                    "category": "player_future_years", "field": sp["name"],
                    "sheet": [f"{skey}: {c['sheet']}" for skey, c in future_hits],
                    "site": [f"{skey}: {c['site']}" for skey, c in future_hits],
                    "mag": sum(mags) if mags else None,
                })
            continue

        # Not on this team's site roster at all -- check league-wide.
        elsewhere = site_name_index.get(key) or site_name_index.get(find_fuzzy(key, site_name_index) or "")
        elsewhere = [(t, p) for t, p in (elsewhere or []) if t != team]
        if elsewhere:
            other_team, _ = elsewhere[0]
            diffs.append({
                "category": "player_team_conflict", "field": sp["name"],
                "sheet": team, "site": other_team,
            })
        else:
            diffs.append({
                "category": "player_missing", "field": sp["name"],
                "sheet": describe_player(sp), "site": "not found",
            })

    # Site players never matched above: either league-wide-sheet-elsewhere
    # (already reported from the other team's perspective, skip) or truly
    # absent from the sheet everywhere (report as extra).
    for wp in site_players_list:
        if wp["cat"] == "draft-rights":
            continue
        key = normalize_name(wp["name"])
        if key in matched_site_keys:
            continue
        in_sheet_anywhere = sheet_name_index.get(key) or sheet_name_index.get(find_fuzzy(key, sheet_name_index) or "")
        if in_sheet_anywhere:
            continue  # cross-team conflict already surfaced from the sheet-side pass
        if key in dead_cap_by_key or find_fuzzy(key, dead_cap_by_key):
            # Sheet books this player as a flat Dead Cap charge; site still
            # carries them as an active roster entry with a real hold/salary
            # -- a precise classification disagreement, not "player not on
            # the sheet at all" (see sheet_dead_cap docstring).
            fuzzy_dc_key = key if key in dead_cap_by_key else find_fuzzy(key, dead_cap_by_key)
            diffs.append({
                "category": "player_dead_cap_mismatch", "field": wp["name"],
                "sheet": f"Dead Cap {fmt_money(dead_cap_by_key[fuzzy_dc_key])}",
                "site": f"{team} {describe_player(wp)}",
            })
            continue
        if wp["salary"] <= 1:
            continue  # a placeholder hold with no real dollar value isn't worth flagging as "extra"
        diffs.append({
            "category": "player_extra", "field": wp["name"],
            "sheet": "not found", "site": f"{team} {describe_player(wp)}",
        })

    return diffs


def diff_picks_signed(team, sheet_players_list, site_players_list, current_draft_year):
    """Catches a recurrence of the 2026 FRP auto-sign mistake: a sheet
    'Pick#N' placeholder (still unsigned) whose site-side counterpart has
    already been fully signed to a contract. Filtered to the current draft
    class only -- draft_pick numbers repeat across years (e.g. every
    draft has a #1 overall), so matching on pick number alone conflates
    this year's still-unsigned pick with an unrelated past #1 overall
    already on the roster (found via WAS's Pick#1 colliding with Alex
    Sarr, the real 2024 #1 overall, before this filter was added)."""
    diffs = []
    by_pick = {
        p["draft_pick"]: p for p in site_players_list
        if p.get("draft_pick") is not None and p.get("draft_year") == current_draft_year
    }
    for sp in sheet_players_list:
        if sp["pick_num"] is None:
            continue
        wp = by_pick.get(sp["pick_num"])
        if wp and wp["cat"] not in ("draft-rights",):
            diffs.append({
                "category": "pick_signed", "field": f"Pick#{sp['pick_num']}",
                "sheet": "unsigned (draft rights)",
                "site": f"{wp['name']} signed {fmt_money(wp['salary'])}",
            })
    return diffs


# ── Picks tab: full 2027+ ledger reconciliation ─────────────────────────
# A separate, richer pass over every future draft pick (not just this
# season's), independent of the per-team cap-status diffs above. Rather than
# reducing every sheet/site disagreement to a single "mismatch", this reads
# the sheet's Details column (F) and its attached cell notes -- the only
# place split/swap/protection language actually lives -- and cross-checks
# disagreements against the site's own trade-transaction log before flagging
# anything, so a sheet that's merely lagging a real trade doesn't read the
# same as a genuine open question.

def pick_events_index(transactions):
    """(year, round, orig) -> chronological list of trade movements, built
    from every trade transaction's structured pick assets. Used as evidence
    that a sheet/site owner disagreement is just the sheet lagging a real,
    already-logged trade rather than a fresh dispute."""
    events = {}
    for t in transactions:
        if t.get("type") != "trade":
            continue
        for transfer in t.get("details", {}).get("transfers", []):
            for asset in transfer.get("assets", []):
                if asset.get("type") != "pick":
                    continue
                year, rnd, orig = asset.get("year"), asset.get("round"), asset.get("orig")
                if year is None or rnd is None or orig is None:
                    continue
                events.setdefault((year, rnd, orig), []).append({
                    "date": t["date"], "from": transfer["from_team"], "to": transfer["to_team"],
                    "description": t.get("description", ""),
                })
    for key in events:
        events[key].sort(key=lambda e: e["date"])
    return events


def norm_pick_owner(raw, team):
    if not raw:
        return team
    v = raw.strip().rstrip("*").strip()
    return team if v.lower() == "own" else v.upper()


# How the sheet's Details column and cell notes name a team: by city, by
# nickname, or by abbreviation. "Los Angeles" and "LA" alone are left out
# because they name two teams.
TEAM_WORDS = {
    "ATL": ["Atlanta", "Hawks"], "BKN": ["Brooklyn", "Nets"], "BOS": ["Boston", "Celtics"],
    "CHA": ["Charlotte", "Hornets"], "CHI": ["Chicago", "Bulls"], "CLE": ["Cleveland", "Cavaliers", "Cavs"],
    "DAL": ["Dallas", "Mavericks", "Mavs"], "DEN": ["Denver", "Nuggets"], "DET": ["Detroit", "Pistons"],
    "GSW": ["Golden State", "Warriors"], "HOU": ["Houston", "Rockets"], "IND": ["Indiana", "Pacers"],
    "LAC": ["Clippers"], "LAL": ["Lakers"], "MEM": ["Memphis", "Grizzlies"],
    "MIA": ["Miami", "Heat"], "MIL": ["Milwaukee", "Bucks"], "MIN": ["Minnesota", "Timberwolves", "Wolves"],
    "NOP": ["New Orleans", "Pelicans"], "NYK": ["New York", "Knicks"], "OKC": ["Oklahoma City", "Thunder"],
    "ORL": ["Orlando", "Magic"], "PHI": ["Philadelphia", "Philly", "76ers", "Sixers"], "PHX": ["Phoenix", "Suns"],
    "POR": ["Portland", "Blazers"], "SAC": ["Sacramento", "Kings"], "SAS": ["San Antonio", "Spurs"],
    "TOR": ["Toronto", "Raptors"], "UTA": ["Utah", "Jazz"], "WAS": ["Washington", "Wizards"],
}
_TEAM_WORD_RES = {
    abbr: re.compile(r"\b(?:" + "|".join(re.escape(w) for w in words) + r")\b", re.IGNORECASE)
    for abbr, words in TEAM_WORDS.items()
}
_ABBR_RE = re.compile(r"\b(" + "|".join(TEAMS) + r")\b")


def teams_named(text):
    """Every team the sheet's free text names, as abbreviations. Abbreviations
    are matched in upper case only, so "min" in "minimum" is not Minnesota."""
    if not text:
        return set()
    found = set(_ABBR_RE.findall(text))
    found.update(abbr for abbr, rx in _TEAM_WORD_RES.items() if rx.search(text))
    return found


def sheet_row_mentions(row, team):
    """Every team one sheet row names: its owner cell and its free text."""
    owner = norm_pick_owner(row["owner_raw"], team)
    parts = {norm_pick_owner(p, team) for p in re.split(r"[/|]", owner) if p.strip()}
    return parts | teams_named(row["details"]) | teams_named(row["note"])


def site_pick_parties(site_pick, team):
    """Every team with a live claim on the pick, as /api/picks serves it: the
    owner (pipe-joined when contingent) plus every team in `leaves`."""
    owner = site_pick.get("owner") or team
    parties = {t for t in owner.split("|") if t and t != "?"}
    parties |= {leaf["team"] for leaf in site_pick.get("leaves") or [] if leaf.get("team")}
    return parties


def classify_pick(team, row, site_pick, events, group_mentions=frozenset(), claims=()):
    """Buckets one (team, year, round) sheet row against its site
    counterpart. Categories, roughly in order of urgency:
      needs_investigation        -- no overlap and no logged trade explains
                                     it, or the site's own ledger disagrees
                                     with its own transaction log
      parties_differ             -- both sides split the pick, but they name
                                     different teams: the site has a party
                                     the sheet never mentions, or the reverse
      committee_lag              -- disagreement fully explained by a real,
                                     already-logged trade the sheet hasn't
                                     caught up to yet
      same_owner_diff_representation -- sheet lists a compound/conditional
                                     owner, site models the same split with
                                     the same teams, just stored differently
      richness_gap                -- owners agree, but the sheet's swap/
                                     protection detail isn't in the site's
                                     structured fields (a model-limit backlog,
                                     not a dispute)
      clean_match / clean_match_frozen -- full agreement
      site_missing_pick           -- site has no entry at all for this pick

    `group_mentions` is every team the sheet names on any row of the same
    swap group: the sheet often spells a group out once ("See '27 Detroit
    1st") and the site serves the whole group's parties on every row.

    `claims` is every sheet tab whose Acquired table lists the pick. Each
    of those teams is one the sheet says holds a share, even when the
    pick's own row names only one owner: the 2027 DEN 2nd's own row said
    MEM, and only the GSW and MEM tabs carried the 56-60 slice to GSW.
    """
    out = {
        "team": team, "year": row["year"], "round": row["round"],
        "sheet_owner": row["owner_raw"], "sheet_details": row["details"], "sheet_note": row["note"],
    }
    if site_pick is None:
        out["category"] = "site_missing_pick"
        return out

    sheet_owner = norm_pick_owner(row["owner_raw"], team)
    site_owner = site_pick["owner"] or team
    out.update({
        "site_owner": site_owner, "site_protected": site_pick.get("protected"),
        "site_swap_owner": site_pick.get("swap_owner"), "site_notes": site_pick.get("notes"),
        "site_leaves": [
            {"team": leaf.get("team"), "description": leaf.get("description")}
            for leaf in site_pick.get("leaves") or []
        ],
    })

    if (row["details"] or "").upper() == "FROZEN" and site_pick.get("frozen"):
        out["category"] = "clean_match_frozen"
        return out

    sheet_parts = {norm_pick_owner(p, team) for p in re.split(r"[/|]", sheet_owner) if p.strip()} or {team}
    claim_tabs = {c["tab"] for c in claims}
    claim_text = set().union(*(teams_named(c.get("note")) | teams_named(c.get("details")) for c in claims)) if claims else set()
    if claim_tabs - sheet_parts:
        out["sheet_claim_parties"] = sorted(claim_tabs - sheet_parts)
    sheet_parts |= claim_tabs
    site_parts = set(site_owner.split("|"))
    site_parties = site_pick_parties(site_pick, team)

    # A pick can carry real structure (protected bands, a swap group, a
    # ladder, a binary chain) without the old flat PROTECTED/SWAP_OWNER
    # scalar columns ever being set -- most structure written since the
    # conveyance model shipped never touches those two columns at all.
    # Checking only them understated how much was actually modeled,
    # flagging plenty of already-structured picks as a still-open gap.
    site_has_structure = (
        bool(site_pick.get("leaves")) or bool(site_pick.get("ladder"))
        or bool(site_pick.get("group_id")) or bool(site_pick.get("ladder_fallback_of"))
    )
    site_has_notes = bool((site_pick.get("notes") or "").strip())

    # The two sides agree on who the parties are when every team the sheet's
    # owner cell names has a claim on the site, and every team with a claim on
    # the site is named somewhere on the sheet (owner cell, Details or note).
    # Until 2026-10-29 any single team in common was enough, which filed
    # picks like the 2027 IND 2nd (sheet CHA/NYK, site NYK/MIA) as needing
    # no action.
    sheet_mentions = sheet_parts | sheet_row_mentions(row, team) | set(group_mentions) | claim_text
    site_only = sorted(site_parties - sheet_mentions)
    sheet_only = sorted(sheet_parts - site_parties)
    if site_only:
        out["site_only_parties"] = site_only
    if sheet_only:
        out["sheet_only_parties"] = sheet_only

    has_terms = bool(row["details"] or row["note"] or any(c.get("details") or c.get("note") for c in claims))
    if not site_only and not sheet_only:
        if not has_terms:
            out["category"] = "clean_match"
        elif sheet_parts == site_parts and site_has_structure:
            out["category"] = "clean_match"
        elif site_has_structure or (site_has_notes and sheet_parts != site_parts):
            out["category"] = "same_owner_diff_representation"
        else:
            out["category"] = "richness_gap"
        return out

    # The sheet carries a protection or split and the site models none of it,
    # not even in notes. A logged trade can explain who owns the pick now and
    # still say nothing about the band someone else kept, so this can't be
    # filed as the sheet lagging: five picks sat under "Sheet is behind" with
    # a party missing from the site until 2026-09-24.
    lost_terms = (
        has_terms
        and (row["details"] or "").upper() != "FROZEN"
        and not site_has_structure
        and not site_has_notes
    )
    lost_terms_note = (
        "The sheet records protection or split terms on this pick and the site "
        "models none of them. A logged trade may explain the owner, but not a "
        "band another team kept."
    )
    overlap = bool(sheet_parts & site_parties)

    hist = events.get((row["year"], row["round"], team))
    # A pick inside a swap, chain or ladder is served with a pipe-joined owner
    # (`BOS|NOP|HOU`), so the log's last recipient is checked against every
    # served party, not only the owner string.
    if hist and hist[-1]["to"] in site_parties:
        out["evidence"] = hist
        if lost_terms:
            out["category"] = "needs_investigation"
            out["investigation_note"] = lost_terms_note
        elif overlap and site_has_structure and not _sheet_names_old_holders(sheet_only, site_only, hist):
            out["category"] = "parties_differ"
        else:
            out["category"] = "committee_lag"
        return out
    if hist:
        # A real trade moved this pick, but /api/picks's current owner
        # doesn't match where that trade left it -- the site disagrees with
        # its own log, not just with the sheet.
        out["category"] = "needs_investigation"
        out["evidence"] = hist
        out["investigation_note"] = (
            f"Site's own transaction log shows this pick moving to {hist[-1]['to']} "
            f"({hist[-1]['date']}), but /api/picks currently lists the owner as "
            f"{site_owner} -- a later untracked move, or a manual correction not "
            "reflected in the trade log."
        )
        return out
    if overlap and (site_has_structure or site_has_notes):
        out["category"] = "parties_differ"
        return out
    out["category"] = "needs_investigation"
    if lost_terms:
        out["investigation_note"] = lost_terms_note
    return out


# ── Provenance: every trade that names a pick, prose included ──────────
# pick_events_index above reads only structured pick assets, which 51 of the
# ledger's 492 trades carry (2026-10-29). The rest of the history is prose:
# the Discord announcements, copied verbatim into the ledger's descriptions.
# These read that prose too, plus the raw Discord export, so a card can show
# how a pick got where it is and flag a trade the ledger never received.

DISCORD_RAW_DIR = DATA_DIR / "discord-transactions-raw"
_TEAM_NAME_ABBR = {w.lower(): abbr for abbr, words in TEAM_WORDS.items() for w in words}
_RECV_RE = re.compile(
    r"\b([A-Z]{2,3}|" + "|".join(re.escape(w) for w in sorted(_TEAM_NAME_ABBR, key=len, reverse=True)) + r")"
    r"\s*\**\s*(?:receives?|recieves?|gets?)\b\s*:?", re.IGNORECASE)
_LINE_TEAM_RE = re.compile(r"^\s*\**\s*([A-Z]{2,3})\s*\**\s*:")
_TRADE_NO_RE = re.compile(r"\btrade\s*#?\s*(\d+)", re.IGNORECASE)


def _team_or_none(t):
    if t and t.lower() in _TEAM_NAME_ABBR and len(t) > 3:
        return _TEAM_NAME_ABBR[t.lower()]
    t = (t or "").upper()
    return {"BRK": "BKN", "PHO": "PHX", "NOR": "NOP", "SA": "SAS", "GS": "GSW", "NY": "NYK"}.get(t, t) if t else None


@functools.lru_cache(maxsize=None)
def _pick_matchers(year, rnd, orig):
    yy = str(year)[2:]
    # '27, ’27 and ‘27 all appear; so does a backtick.
    # Also a bare "28 LAC 2nd": two digits, then a space and a word, never
    # part of a band ("31-55") or a pick number ("#31").
    yr = re.compile(rf"(?:\b{year}\b|['\u2018\u2019`\u00b4]{yy}\b|(?<![\d$#./\-]){yy}(?=\s+[A-Za-z]))")
    # "FRP"/"SRP" (first/second round pick) is how a few announcements write it.
    rd = re.compile(r"\b(?:1st|first|FRP)\b" if rnd == 1 else r"\b(?:2nd|second|SRP)\b", re.IGNORECASE)
    words = TEAM_WORDS[orig] + (["LA Clippers", "L.A. Clippers"] if orig == "LAC" else [])
    tm = re.compile(r"\b(?:" + "|".join(re.escape(w) for w in words) + r")\b|\b" + orig + r"\b", re.IGNORECASE)
    return yr, rd, tm


@functools.lru_cache(maxsize=None)
def _write_up_clauses(text):
    """Every clause of a trade write-up with the team receiving it, parsed
    once: the same 1,500 write-ups are read for each of ~500 picks."""
    out = []
    block_recv = None
    for line in text.split("\n"):
        m = _LINE_TEAM_RE.match(line)
        if m and _team_or_none(m.group(1)) in TEAMS:
            block_recv = _team_or_none(m.group(1))
        pos = 0
        for clause in re.split(r"[,;]|\band\b|\.\s", line):
            start = line.find(clause, pos)
            pos = max(pos, start + len(clause))
            recvs = [_team_or_none(x) for x in _RECV_RE.findall(line[:start])]
            recvs = [x for x in recvs if x in TEAMS]
            # The receiver can sit inside the clause too ("Trade 35: NYK
            # receives: PHI 2030 2nd"): the last one before the pick counts.
            owns = [m for m in _RECV_RE.finditer(clause) if _team_or_none(m.group(1)) in TEAMS]
            own = owns[-1] if owns else None
            body = clause[own.end():] if own else clause
            if own:
                recvs.append(_team_or_none(own.group(1)))
            out.append((recvs[-1] if recvs else block_recv, body))
        # A receiver's list can wrap onto the next line, so it carries over.
        line_recvs = [_team_or_none(x) for x in _RECV_RE.findall(line)]
        line_recvs = [x for x in line_recvs if x in TEAMS]
        if line_recvs:
            block_recv = line_recvs[-1]
    return tuple(out)


def pick_mentions(text, year, rnd, orig):
    """[(receiver, clause)] for each clause of `text` naming this pick. The
    receiver is the nearest "XXX receives" (or a bare "XXX:" line) before the
    clause, or None when the text never says."""
    if not text or str(year)[2:] not in text:
        return []
    yr, rd, tm = _pick_matchers(year, rnd, orig)
    return [
        (recv, body.strip()) for recv, body in _write_up_clauses(text)
        if yr.search(body) and rd.search(body) and tm.search(body) and not _names_other_pick(body, year, orig)
    ]


def _own_pick_mentions(text, year, rnd, orig, teams):
    """A two-team trade often writes the sender's own pick with no team at
    all: "DET Receives: Dwight Powell, 2027 1st Round Pick" is DAL's 2027
    1st. Counted only when the other team receives it and the clause names
    no team whatever."""
    yr, rd, _ = _pick_matchers(year, rnd, orig)
    other = next(iter(teams - {orig}))
    return [
        (recv, body.strip()) for recv, body in _write_up_clauses(text)
        if recv == other and yr.search(body) and rd.search(body)
        and not teams_named(body) and "swap" not in body.lower()
    ]


def _names_other_pick(clause, year, orig):
    """True when the clause spells out another team's pick in the usual
    "2029 SAS 1st" form and never this one's: "The 2029 SAS 1st is TOR's
    laddered interest" is about SAS's pick, though it names TOR."""
    yy = str(year)[2:]
    y = rf"(?:\b{year}|['\u2018\u2019`\u00b4]{yy})"
    named = re.findall(rf"{y}\s+([A-Z]{{3}})\s+(?:1st|2nd|FRP|SRP)", clause)
    # ...or the team first: "Philly 2027 1st (with TOR swap rights)".
    named += [_team_or_none(w) for w in re.findall(rf"([A-Za-z.]+)\s+{y}\s+(?:1st|2nd|FRP|SRP)", clause)]
    named = [t for t in named if t in TEAMS]
    return bool(named) and orig not in named


def _norm(text):
    return re.sub(r"\W+", "", (text or "").lower())


def load_discord_raw():
    msgs = []
    for f in sorted(DISCORD_RAW_DIR.glob("*.json")) if DISCORD_RAW_DIR.exists() else []:
        try:
            msgs.extend(json.loads(f.read_text()))
        except (OSError, ValueError) as exc:
            print(f"poopoo: ignoring {f}: {exc}")
    return msgs


_MULTI_TEAM_RE = re.compile(r"\b([A-Z]{3}(?:/[A-Z]{3})+)\b")
# A clause like "(protected 31-55)" or "swap rights" moves only part of the
# pick: the sender keeps a share, so it stays a holder.
_PARTIAL_RE = re.compile(r"protect|\bprot\b|\d+\s*-\s*\d+|swap|favou?r|least|most|better|worse|conveys?\b", re.IGNORECASE)


_SWAP_RE = re.compile(r"swap|favou?rable|\bbetter\b|\bworse\b|\bleast\b|\bmost\b", re.IGNORECASE)


def trade_teams(text, transfers=()):
    """Every team taking part in a trade: each "XXX receives" (or a bare
    "XXX:" line) in the write-up, a "CHA/MIA/HOU/NOP" header, and both ends
    of every structured transfer."""
    teams = {_team_or_none(x) for x in _RECV_RE.findall(text or "")}
    for line in (text or "").split("\n"):
        m = _LINE_TEAM_RE.match(line)
        if m:
            teams.add(_team_or_none(m.group(1)))
    for m in _MULTI_TEAM_RE.findall((text or "").split("\n")[0]):
        teams.update(m.split("/"))
    for tf in transfers:
        teams.update({tf.get("from_team"), tf.get("to_team")})
    return {t for t in teams if t in TEAMS}


def infer_senders(key, history):
    """Fill in who sent the pick in each trade, walking the chain from its
    original team. Only the structured entries record a sender; the prose
    says who received. The sender is the one current holder that is a
    party to the trade, or, in a two-team trade, simply the other team.

    Walking the chain also finds the holes in it: a trade none of whose
    teams held the pick yet means an earlier trade is missing from every
    record. That entry gets `gap_before`."""
    holders = [key[2]]
    for e in history:
        teams = set(e.pop("teams", ()) or ())
        to = e.get("to")
        sender = e.get("from") if e.get("from") != to else None
        if sender:
            e["from_basis"] = "ledger"
        else:
            cands = [h for h in holders if h in teams and h != to]
            others = teams - {to} if to else set()
            if len(cands) == 1:
                sender, e["from_basis"] = cands[0], "chain"
            elif not cands and to and len(teams) == 2 and len(others) == 1:
                sender, e["from_basis"] = next(iter(others)), "two_team"
            if sender:
                e["from"] = sender
        clause = e.get("clause") or ""
        # "2027 PHI 1st (with TOR swap rights)" moves the pick and a right with it.
        swap = e.get("swap") or (
            bool(_SWAP_RE.search(clause)) and not re.search(r"\bwith\b[^)]*swap", clause, re.IGNORECASE))
        # A swap right moves a claim on a pick, and the write-up rarely says
        # whose pick it is, so it never flags a gap; its receiver still
        # becomes a holder, since a later trade can pass that claim on.
        if swap:
            pass
        elif to and teams and not (set(holders) & (teams - {to})) and to not in holders:
            # Nobody in this trade held the pick yet.
            e["gap_before"] = sorted(teams - {to}) if sender is None else [sender]
        elif sender and sender not in holders:
            e["gap_before"] = [sender]
        if sender and sender not in holders:
            # It did hold the pick, by a trade no record has. Counting it from
            # here stops its next move from flagging the same gap again.
            holders.append(sender)
        if not to or to == sender:
            continue
        partial = swap or bool(_PARTIAL_RE.search(clause))
        if sender and not partial and sender in holders:
            holders.remove(sender)
        elif not sender and not partial and len(holders) == 1:
            holders = []
        if to not in holders:
            holders.append(to)
    return history


def pick_history(key, transactions, discord_msgs):
    """Every trade naming the pick, oldest first: date, label, from/to where
    known, the clause that names it, and whether the ledger has the trade."""
    year, rnd, orig = key
    out = []
    ledger_text = []
    for t in transactions:
        if t.get("type") != "trade":
            continue
        desc = t.get("description") or ""
        struct_assets = [
            (tf.get("from_team"), tf.get("to_team"), a)
            for tf in t.get("details", {}).get("transfers", [])
            for a in tf.get("assets", [])
            if a.get("type") == "pick" and (a.get("year"), a.get("round"), a.get("orig")) == key
        ]
        struct = [(f, to) for f, to, _ in struct_assets]
        ms = pick_mentions(desc, year, rnd, orig)
        teams = trade_teams(desc, t.get("details", {}).get("transfers", []))
        if not (struct or ms) and orig in teams and len(teams) == 2:
            ms = _own_pick_mentions(desc, year, rnd, orig, teams)
        if not (struct or ms):
            continue
        ledger_text.append((t["date"], _norm(desc)))
        no = _TRADE_NO_RE.search(desc)
        entry = {
            "date": t["date"], "source": "ledger", "txn_id": t.get("id"),
            "label": f"Trade {no.group(1)}" if no else None,
            "clause": ms[0][1] if ms else None,
            "teams": teams,
        }
        if struct:
            entry["from"], entry["to"] = struct[-1]
            if struct_assets[-1][2].get("swap_with") or entry["from"] == entry["to"]:
                entry["swap"] = True
        elif ms and ms[0][0]:
            entry["to"] = ms[0][0]
        out.append(entry)
    for m in discord_msgs:
        content = m.get("content") or ""
        ms = pick_mentions(content, year, rnd, orig)
        if not ms:
            continue
        date = (m.get("timestamp") or "")[:10]
        n = _norm(content)[:120]
        if any(n and n[:60] in lt for _, lt in ledger_text):
            continue
        no = _TRADE_NO_RE.search(content)
        out.append({
            "date": date, "source": "discord_only", "channel": m.get("channel"),
            "label": f"Trade {no.group(1)}" if no else None,
            "to": ms[0][0], "clause": ms[0][1], "teams": trade_teams(content),
        })
    out.sort(key=lambda e: e["date"])
    return infer_senders(key, out)


def sheet_claims(key, sheet_acquired_by_team):
    """Every sheet tab whose Acquired table lists this pick."""
    year, rnd, orig = key
    claims = []
    for team, rows in sheet_acquired_by_team.items():
        for r in rows:
            if (r["year"], r["round"]) != (year, rnd):
                continue
            origs = {norm_pick_owner(p, team) for p in re.split(r"[/|]", r["from_raw"] or "") if p.strip()}
            if orig in origs:
                claims.append({"tab": team, "from": r["from_raw"], "details": r["details"], "note": r["note"]})
    return claims


def _sheet_names_old_holders(sheet_only, site_only, hist):
    """True when the sheet's extra teams are ones the logged trades show
    passing their share on, and the site's extra teams are the ones that
    received it: the sheet still names the old holder (2027 LAL 2nd: sheet
    NOP, but Trade 51 sent NOP's share to NYK). That is the sheet lagging,
    not the two sides disagreeing about who the parties are."""
    senders = {e.get("from") for e in hist}
    receivers = {e.get("to") for e in hist}
    return bool(sheet_only) and set(sheet_only) <= senders and set(site_only) <= receivers


def load_pick_notes():
    """`pick-committee-notes.json`, or {} when absent or unreadable. A bad
    notes file must never take down the whole report."""
    try:
        return json.loads(PICK_NOTES_FILE.read_text())
    except FileNotFoundError:
        return {}
    except (OSError, json.JSONDecodeError) as exc:
        print(f"poopoo: ignoring {PICK_NOTES_FILE}: {exc}")
        return {}


def task_rows(site_by_key, current_draft_year):
    """One row per noted future pick, for a run with no sheet to compare. The
    committee's tasks are ours, not the sheet's, so they outlive it."""
    rows = []
    for key in load_pick_notes():
        try:
            year, rnd, orig = key.split("|")
            year, rnd = int(year), int(rnd)
        except ValueError:
            print(f"poopoo: ignoring pick note with a bad key: {key!r}")
            continue
        if year <= current_draft_year:
            continue
        p = site_by_key.get((year, rnd, orig)) or {}
        rows.append({
            "team": orig, "year": year, "round": rnd, "category": "not_compared",
            "site_owner": p.get("owner") or orig, "site_notes": p.get("notes"),
            "site_leaves": [{"team": l.get("team"), "description": l.get("description")} for l in p.get("leaves") or []],
        })
    return rows


def build_picks_report(sheet_picks_by_team, picks_by_orig, transactions, current_draft_year,
                       sheet_acquired_by_team=None, discord_msgs=()):
    events = pick_events_index(transactions)
    site_by_key = {
        (p["year"], p["round"], p["orig"]): p
        for team_picks in picks_by_orig.values() for p in team_picks
    }

    future = [
        (team, row) for team in TEAMS for row in sheet_picks_by_team.get(team, [])
        # this year's picks are live-draft territory, tracked elsewhere
        if row["year"] > current_draft_year
    ]
    group_mentions = {}
    for team, row in future:
        site_pick = site_by_key.get((row["year"], row["round"], team))
        if site_pick and site_pick.get("group_id"):
            gm = group_mentions.setdefault(site_pick["group_id"], set())
            gm.update(sheet_row_mentions(row, team))
            for c in sheet_claims((row["year"], row["round"], team), sheet_acquired_by_team or {}):
                gm.add(c["tab"])
                gm.update(teams_named(c.get("note")))

    # Structured events cover 51 of 492 trades; the prose history covers the
    # rest. A pick whose history ends with the site's owner reads as the sheet
    # lagging whether that last trade was entered structured or as prose.
    def events_for(key):
        if events.get(key):
            return events
        moves = [
            {"date": e["date"], "from": e.get("from") or "?", "to": e["to"],
             "description": e.get("clause") or ""}
            for e in pick_history(key, transactions, discord_msgs) if e.get("to")
        ]
        return {key: moves} if moves else events

    rows = []
    for team, row in future:
        key = (row["year"], row["round"], team)
        site_pick = site_by_key.get(key)
        mentions = group_mentions.get(site_pick.get("group_id"), set()) if site_pick else set()
        claims = sheet_claims(key, sheet_acquired_by_team or {})
        rows.append(classify_pick(team, row, site_pick, events_for(key), mentions, claims))

    # The other direction: a pick the site serves that the sheet has no row
    # for. WAS's sheet still started at 2026 on 2026-10-29, so its 2033 picks
    # were never compared at all, and nothing said so.
    sheet_keys = {(r["year"], r["round"], r["team"]) for r in rows}
    sheet_years = {r["year"] for r in rows}
    for key, p in sorted(site_by_key.items()):
        year, rnd, orig = key
        if year <= current_draft_year or year not in sheet_years or key in sheet_keys:
            continue
        rows.append({
            "team": orig, "year": year, "round": rnd, "category": "not_on_sheet",
            "sheet_owner": None, "sheet_details": None, "sheet_note": None,
            "site_owner": p.get("owner") or orig, "site_notes": p.get("notes"),
            "site_leaves": [{"team": l.get("team"), "description": l.get("description")} for l in p.get("leaves") or []],
        })

    if not sheet_picks_by_team:
        rows = task_rows(site_by_key, current_draft_year)

    notes = load_pick_notes()
    for r in rows:
        note = notes.get(f"{r['year']}|{r['round']}|{r['team']}")
        if note:
            r["committee_note"] = note

    counts = {}
    for r in rows:
        counts[r["category"]] = counts.get(r["category"], 0) + 1

    # A noted pick stays listed even once it reads clean: the note is a task
    # someone has to close by deleting it, not something that should vanish.
    itemized = [r for r in rows
                if r["category"] not in ("clean_match", "clean_match_frozen") or r.get("committee_note")]
    # A swap group is one claim served on every member row, and a trade can
    # name any member ("2027 OKC 2nd" moving the SAS/OKC worse half), so the
    # history and the sheet claims are read across the whole group.
    group_keys = {}
    for k, p in site_by_key.items():
        if p.get("group_id"):
            group_keys.setdefault(p["group_id"], []).append(k)
    for r in itemized:
        key = (r["year"], r["round"], r["team"])
        site_pick = site_by_key.get(key) or {}
        keys = sorted(group_keys.get(site_pick.get("group_id"), [key]))
        history, claims = [], []
        for k in keys:
            label = f"{k[0]} {k[2]} {'1st' if k[1] == 1 else '2nd'}"
            for e in pick_history(k, transactions, discord_msgs):
                history.append({**e, "pick": label} if len(keys) > 1 else e)
            for c in sheet_claims(k, sheet_acquired_by_team or {}):
                if c not in claims:
                    claims.append(c)
        # One trade naming two group members is one event, not two.
        seen = set()
        r["history"] = []
        for e in sorted(history, key=lambda e: e["date"]):
            ident = (e["date"], e.get("txn_id") or e.get("label"), e.get("to"), e.get("clause"))
            if ident not in seen:
                seen.add(ident)
                r["history"].append(e)
        r["sheet_claims"] = claims
    itemized.sort(key=lambda r: (r["category"], r["year"], r["round"], r["team"]))
    years = sorted(sheet_years)
    return {
        "counts": counts, "rows": itemized, "checked": len(rows),
        "years": [years[0], years[-1]] if years else None,
    }


def diff_team(team, sheet, site, site_name_index, sheet_name_index, current_draft_year, season_keys, current_season):
    diffs = []

    s_agg, w_agg = sheet["aggregate"], site["aggregate"]
    for key, label in AGGREGATE_FIELDS:
        sv, wv = s_agg.get(key), w_agg.get(key)
        if key == "hard_cap":
            if sv != wv:
                diffs.append({"category": "aggregate", "field": label, "sheet": sv, "site": wv})
        elif money_diff(sv, wv):
            diffs.append({"category": "aggregate", "field": label, "sheet": sv, "site": wv})

    # MLE: only flag if usage differs meaningfully (types are recomputed live
    # site-side once used=0, so an unused/unused pair is never a mismatch).
    s_mle_used = (s_mle := sheet["mle"])["amount"] - s_mle["remaining"]
    w_mle_used = site["mle"]["used"] or 0
    if money_diff(s_mle_used, w_mle_used):
        diffs.append({"category": "mle", "field": "MLE Used", "sheet": s_mle_used, "site": w_mle_used})

    # BAE: sheet's Year Used implies unavailable the following year.
    s_bae_recent = bool(sheet["bae_year_used"])
    w_bae_avail = site["bae_available"]
    if s_bae_recent and w_bae_avail:
        diffs.append({"category": "bae", "field": "BAE Availability", "sheet": f"used {sheet['bae_year_used']}", "site": "available"})

    # TPE: sheet only has room for a single exception slot per team, so this
    # compares the sheet's one value against the sum of the site's (possibly
    # multiple) trade-exception entries for that team.
    if money_diff(sheet["tpe_remaining"], site["tpe_remaining"]):
        diffs.append({
            "category": "tpe", "field": "TPE Remaining",
            "sheet": sheet["tpe_remaining"], "site": site["tpe_remaining"],
        })

    # Draft picks live in their own dedicated Picks tab (see build_picks_report)
    # -- richer than a same-team diff row, so not duplicated into this list.

    diffs.extend(diff_players(team, sheet["players"], site["players"], site_name_index, sheet_name_index, sheet["dead_cap"], season_keys, current_season))
    diffs.extend(diff_picks_signed(team, sheet["players"], site["players"], current_draft_year))

    return diffs


# ── Data-quality tab: bio-field audit, independent of the sheet ─────────
# Not a sheet comparison at all -- a self-check of the site's own
# player-bios.json against a currently-rostered player's own name. Reported
# separately (poopoo.json's "completeness" key) rather than folded into a
# team's sheet-diff list, since these aren't disagreements with anything.

COMPLETENESS_FIELDS = [
    ("draft_year", "Draft Year"),
    ("pos", "Position"),
    ("ovr", "OVR"),
    ("height", "Height"),
    ("weight", "Weight"),
    ("wingspan", "Wingspan"),
    ("dob", "DOB"),
    ("college", "College"),
    ("country", "Country"),
]


def load_rosters():
    return {team: [r["SLUG"] for r in http_json(f"/api/roster/{team}")["rows"] if r.get("SLUG")] for team in TEAMS}


def build_completeness_report(players, ovr_current, rosters):
    """For every player in the site's whole database (player-bios.json --
    current rosters, free agents, and the far larger set of past/retired
    players who aren't on any roster today), which of COMPLETENESS_FIELDS
    is empty on their bio. Only "dead" entries are excluded -- those are
    cap-charge placeholders, not real profiles anyone browses on /players.
    `rosters` is used only to label a row with its *current* team when it
    has one (most of the database doesn't -- historical players are the
    majority, see the module docstring's real counts). Reported as raw
    missing counts, not filtered for "this one's legitimately blank" (e.g.
    an undrafted player has no real draft_year) -- the page already frames
    these as gaps worth a look, not confirmed errors, and a judgment call
    baked into the query would just hide real gaps behind the same excuse."""
    slug_team = {slug: team for team, slugs in rosters.items() for slug in slugs}
    counts = {key: 0 for key, _ in COMPLETENESS_FIELDS}
    rows = []
    checked = 0
    for slug, bio in players.items():
        if bio.get("type") == "dead":
            continue
        checked += 1
        missing = []
        for key, _ in COMPLETENESS_FIELDS:
            has = (slug in ovr_current) if key == "ovr" else bool(bio.get(key))
            if not has:
                missing.append(key)
                counts[key] += 1
        if missing:
            rows.append({"team": slug_team.get(slug), "slug": slug, "name": bio.get("name", slug), "missing": missing})
    rows.sort(key=lambda r: (r["team"] is None, r["team"] or "", r["name"]))
    return {"checked_total": checked, "counts": counts, "rows": rows}


# A dollar figure inside a diff value, whichever shape that value came in:
# a bare number (aggregate/mle/tpe), a formatted string ("$51,975,000" for
# player_salary) or a compound one with a status prefix ("UFA $2,450,000").
# Mirrors parseMoneyLike in poopoo/index.html deliberately -- that page has
# always derived magnitudes client-side, and this is the same rule moved to
# where the diff is produced so every consumer reads one number instead of
# writing a third copy of the parser.
_MONEY_RE = re.compile(r"-?\$[\d,]+(?:\.\d+)?")


def _money_like(v):
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    if not isinstance(v, str):
        return None
    m = _MONEY_RE.search(v)
    return float(m.group(0).replace("$", "").replace(",", "")) if m else None


def fill_magnitudes(diffs):
    """Stamp `mag` -- how many dollars apart the two sides are -- on every diff.

    Only player_future_years carried one before, because it is the one category
    whose value is a list and so cannot be parsed by looking for a single "$"
    (it has one per season, and reading only the first misreports the rest).
    Every other category was left to the reader. That was fine while the report
    was the only reader; it stops being fine the moment a second surface wants
    to say "$19.2M apart" without re-implementing the parse.

    Categories with no dollar figure on either side (hard cap status, a
    team conflict, missing/extra) get `mag: None` -- absent, not zero, since
    zero would read as "the two sides agree on the amount".
    """
    for d in diffs:
        if d.get("mag") is not None:
            continue
        sheet, site = _money_like(d.get("sheet")), _money_like(d.get("site"))
        d["mag"] = abs(sheet - site) if sheet is not None and site is not None else None
    return diffs


def _payload(raw):
    """The report minus its timestamp, normalised so two runs can be compared."""
    try:
        doc = json.loads(raw)
    except ValueError:
        return None                     # unreadable: treat as changed, rewrite it
    doc.pop("generated_at", None)
    return json.dumps(doc, sort_keys=True)


def write_report(out):
    """Write the report only when something other than the clock moved.

    The timer runs every 10 minutes, and on most of them nothing has changed —
    so rewriting unconditionally moved `generated_at` alone 144 times a day, and
    the data-dir backup dutifully committed each one (558 of its first 646
    commits were exactly that, one line, no content). That history is what you
    read to spot logical corruption, so filling it with churn defeats the
    backup's main purpose.

    The mtime is bumped either way, so `Last-Modified` still tells the page when
    the job last *ran* while `generated_at` says when the answer last *changed*.
    """
    text = json.dumps(out, indent=2)
    if OUT_FILE.exists() and _payload(OUT_FILE.read_text()) == _payload(text):
        os.utime(OUT_FILE)
        return False
    OUT_FILE.write_text(text)
    return True


def compare_sheet(season, players, current_draft_year):
    """The sheet-vs-site half of the report: (teams, picks by original team,
    acquired picks by team, the site's own picks)."""
    sheet_data, season_cols = load_sheet()
    season_keys = [key for _, key in season_cols]
    site_data, picks_by_orig = load_site(season, players, season_keys)

    site_name_index = build_site_name_index(site_data)
    sheet_name_index = build_sheet_name_index(sheet_data)

    teams_out = []
    for team in TEAMS:
        if team not in sheet_data or team not in site_data:
            continue
        diffs = fill_magnitudes(diff_team(
            team, sheet_data[team], site_data[team], site_name_index,
            sheet_name_index, current_draft_year, season_keys, season))
        teams_out.append({
            "team": team,
            "diff_count": len(diffs),
            "diffs": diffs,
            "sheet": sheet_data[team],
            "site": site_data[team],
        })
    return (teams_out, {team: d["picks"] for team, d in sheet_data.items()},
            {team: d.get("acquired", []) for team, d in sheet_data.items()}, picks_by_orig)


def main(argv=None):
    with_sheet = "--sheet" in (sys.argv[1:] if argv is None else argv)
    season = http_json("/api/league-year")["current_season"]
    players = http_json("/api/players")
    current_draft_year = 2000 + int(season.split("-")[0])

    teams_out, sheet_picks_by_team, sheet_acquired_by_team = None, {}, {}
    if with_sheet:
        teams_out, sheet_picks_by_team, sheet_acquired_by_team, picks_by_orig = compare_sheet(
            season, players, current_draft_year)
    else:
        picks_by_orig = {}
        for p in http_json("/api/picks"):
            picks_by_orig.setdefault(p["orig"], []).append(p)

    transactions = http_json("/api/transactions?limit=5000")["transactions"]
    picks_report = build_picks_report(sheet_picks_by_team, picks_by_orig, transactions, current_draft_year,
                                      sheet_acquired_by_team, load_discord_raw())

    rosters = load_rosters()
    ovr_current = http_json("/api/ovr/current")
    completeness_report = build_completeness_report(players, ovr_current, rosters)

    out = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "season": season,
        "picks": picks_report,
        "completeness": completeness_report,
    }
    # Absent, not empty: an empty list would read as "every team matches".
    if teams_out is not None:
        out["teams"] = teams_out
    changed = write_report(out)
    sheet_part = (f"{sum(t['diff_count'] for t in teams_out)} cap diffs across {len(teams_out)} teams, "
                  if teams_out is not None else "sheet comparison off, ")
    print(
        f"poopoo: {'wrote' if changed else 'unchanged'} {OUT_FILE} ({sheet_part}"
        f"{len(picks_report['rows'])} listed picks, "
        f"{len(completeness_report['rows'])}/{completeness_report['checked_total']} players with a bio gap)"
    )


if __name__ == "__main__":
    main()
