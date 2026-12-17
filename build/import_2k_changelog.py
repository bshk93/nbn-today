#!/usr/bin/env python3
"""
Apply a published "NBA 2K27 Official Ratings Update" change log (a Google Doc)
to player-attributes.json and ovr-history.json, ahead of nba2kapi.

Why: nba2kapi (build/scrape_2k_attributes.py, hourly) mirrors 2kratings, which
lags 2K's own patch by days. A third party publishes each patch as a Google Doc
of per-player diffs the day it lands. That doc is a new URL every time and we
have no say in its format, so this is run by hand with the link:

  python3 build/import_2k_changelog.py <doc url or id>           # dry run
  python3 build/import_2k_changelog.py <doc url or id> --apply

The doc is fetched through its public export (/export?format=md); no Google
login is needed as long as the doc is link-shared. A local .md file also works.

What the doc carries, per NBA team section, per player: name, 2K positions,
OVR (old -> new, or "no change"), and only the things that changed:
attributes "Close Shot | 85 -> 96", a POSITION row "SG/SF -> SF/SG", BADGES
rows "DeadeyeSilver -> Bronze" (tier glued to the name; "Unequipped" means
none), and a TEAM row "Moved from Denver Nuggets".

Since it only lists changes, a new snapshot is the player's last snapshot with
the doc's changes laid over it. Every changed value comes with its old value,
and a player is applied only when ALL of those old values (OVR, attributes,
positions, badge tiers) equal what we have stored. That one check confirms
the name match, and that the doc was built on the same ratings we hold. A
player who fails it is listed and skipped, never half-applied.

Matching a doc name to an NBN slug, first hit wins:
  1. A last snapshot whose 2k_name is the doc name (what nba2kapi matched).
  2. A last snapshot whose source_slug is the doc name as a page slug.
  3. A bio whose name gives that page slug (scrape_2k_attributes' rules).
Several candidates are narrowed by the old-value check; still ambiguous is
skipped. A player with no snapshot yet can't be built from a diff and is
left for nba2kapi.

The parser refuses the whole doc (nothing written) if any row with an arrow
goes unread, any label is unknown, or a team's player count doesn't match its
header: the authors can change the layout at any time, and guessing would
write wrong ratings.

Snapshots it writes carry "source": "changelog" and the doc's date. When
nba2kapi catches up, the hourly sync compares against this snapshot: the same
values append nothing; anything different appends nba2kapi's version as a
new change, so it always gets the last word.
"""
import argparse
import json
import os
import re
import sys
import unicodedata
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from scrape_2k_attributes import (  # noqa: E402
    BIOS_FILE, NBA_TEAM_ABBR, OUT_FILE, OVR_HISTORY_FILE, POSITION_ORDER, SCRATCH_DIR,
    TIER_LABELS, UA, badge_set, candidate_slugs, clean_slug, load_roster_team_map,
)

# Doc label -> snapshot attribute key. Anything else is an unknown label and
# stops the run.
ATTR_LABELS = {
    "Agility": "agility", "Ball Handle": "ball_handle", "Block": "block",
    "Close Shot": "close_shot", "Defensive Consistency": "defensive_consistency",
    "Defensive Rebound": "defensive_rebound", "Draw Foul": "draw_foul",
    "Driving Dunk": "driving_dunk", "Driving Layup": "layup", "Free Throw": "free_throw",
    "Hands": "hands", "Help Defense IQ": "help_defense_iq", "Hustle": "hustle",
    "Intangibles": "intangibles", "Interior Defense": "interior_defense",
    "Mid-Range Shot": "mid_range_shot", "Offensive Consistency": "offensive_consistency",
    "Offensive Rebound": "offensive_rebound", "Overall Durability": "overall_durability",
    "Durability": "overall_durability", "Pass Accuracy": "pass_accuracy", "Pass IQ": "pass_iq",
    "Pass Perception": "pass_perception", "Pass Vision": "pass_vision",
    "Perimeter Defense": "perimeter_defense", "Post Control": "post_control",
    "Post Fade": "post_fade", "Post Hook": "post_hook", "Potential": "potential",
    "Shot IQ": "shot_iq", "Speed": "speed", "Speed with Ball": "speed_with_ball",
    "Speed With Ball": "speed_with_ball", "Stamina": "stamina",
    "Standing Dunk": "standing_dunk", "Steal": "steal", "Strength": "strength",
    "Three-Point Shot": "three_point_shot", "Vertical": "vertical",
}
DOC_TIERS = ("Hall of Fame", "Legendary", "Legend", "Bronze", "Silver", "Gold", "HOF", "Unequipped")

# Not in nba2kapi's feed, so ours are carried forward and often stale (see
# CARRIED_ATTRS in scrape_2k_attributes.py). They never block a player:
# intangibles is applied only when the doc's old value is ours (a real change
# today, not a stale value catching up), and potential is never written,
# since ours is a letter grade ("B+") and the doc's is a number.
SOFT_ATTRS = ("intangibles",)
SKIP_ATTRS = ("potential",)

ARROW = "→"
TEAM_RE = re.compile(r"^\|\s*([A-Za-z0-9 .]+?)\s*\|\s*(\d+) players\s*\|")
PLAYER_RE = re.compile(
    r"^\|\s*([^|]+?)\s*\|[^|]*\|[^|]*\|\s*([A-Z]{1,2}(?:\s*/\s*[A-Z]{1,2})*)\s*\|\s*OVR\s+(\d+)\s+"
    r"(?:no change|(\d+)\s*" + ARROW + r"\s*(\d+)\s*\S*)\s*\|")
ATTR_CELL_RE = re.compile(r"^(.+?)\s*\|\s*(\d+)\s*" + ARROW + r"\s*(\d+)\s*[+−-]\d+$")
DATE_RE = re.compile(r"Change Log\s*\S\s*(\d{1,2})\.(\d{1,2})\.(\d{4})")


def unmd(s):
    return s.replace("\\", "").replace("**", "").strip()


def fetch_doc(ref):
    if os.path.exists(ref):
        return Path(ref).read_text()
    m = re.search(r"/document/d/([A-Za-z0-9_-]+)", ref)
    doc_id = m.group(1) if m else ref.strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{20,}", doc_id):
        raise SystemExit(f"Not a Google Doc link or id: {ref}")
    url = f"https://docs.google.com/document/d/{doc_id}/export?format=md"
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as resp:
        if "markdown" not in resp.headers.get("Content-Type", ""):
            raise SystemExit("The doc didn't come back as markdown. Is it shared as 'anyone with the link'?")
        return resp.read().decode()


def split_badge(cell):
    """'Float GameBronze' -> ('Float Game', 'Bronze')."""
    cell = cell.strip()
    for tier in DOC_TIERS:
        if cell.endswith(tier):
            return cell[: -len(tier)].strip(), TIER_LABELS.get(tier, tier)
    return None, None


def parse_doc(text):
    """(date 'YYYY-MM-DD', [player dict]). Raises SystemExit on anything unread."""
    m = DATE_RE.search(text)
    if not m:
        raise SystemExit("No 'Change Log  •  MM.DD.YYYY' line found; the doc layout has changed.")
    date = f"{m.group(3)}-{int(m.group(1)):02d}-{int(m.group(2)):02d}"

    players, problems = [], []
    team, expected, section = None, {}, None
    counts = {}
    for n, raw in enumerate(text.splitlines(), 1):
        line = unmd(raw)
        if not line.startswith("|") or re.fullmatch(r"[|:\- ]+", line):
            continue
        tm = TEAM_RE.match(line)
        if tm and tm.group(1) in NBA_TEAM_ABBR:
            team = NBA_TEAM_ABBR[tm.group(1)]
            expected[team] = int(tm.group(2))
            counts.setdefault(team, 0)
            continue
        pm = PLAYER_RE.match(line)
        if pm:
            if not team:
                problems.append(f"line {n}: player before any team header")
                continue
            ovr = int(pm.group(3))
            old_ovr = int(pm.group(4)) if pm.group(4) else ovr
            if pm.group(5) and int(pm.group(5)) != ovr:
                problems.append(f"line {n}: OVR {ovr} disagrees with its own change {pm.group(4)}->{pm.group(5)}")
            players.append({
                "name": pm.group(1), "team": team, "line": n,
                "pos": [p.strip() for p in pm.group(2).split("/")],
                "ovr": (old_ovr, ovr), "attrs": {}, "badges": {}, "pos_change": None, "moved_from": None,
            })
            counts[team] += 1
            section = None
            continue
        cells = [c.strip() for c in line.strip("|").split("|")]
        head = cells[0]
        if head in ("ATTRIBUTES", "BADGES"):
            section = head
            continue
        if head == "POSITION" and players:
            pc = re.fullmatch(r"([A-Z/ ]+?)\s*" + ARROW + r"\s*([A-Z/ ]+)", cells[1])
            if not pc:
                problems.append(f"line {n}: unread position row: {line}")
                continue
            players[-1]["pos_change"] = tuple([p.strip() for p in s.split("/")] for s in pc.groups())
            continue
        if head == "TEAM" and players:
            mf = re.fullmatch(r"Moved from (.+)", cells[1])
            if not mf or mf.group(1) not in NBA_TEAM_ABBR:
                problems.append(f"line {n}: unread team row: {line}")
                continue
            players[-1]["moved_from"] = NBA_TEAM_ABBR[mf.group(1)]
            continue
        if ARROW not in line:
            continue
        if not players or section is None:
            problems.append(f"line {n}: change row outside a player block: {line}")
            continue
        p = players[-1]
        if section == "ATTRIBUTES":
            # Cells come in (label, "old -> new **delta**") pairs, three to a row.
            for label, val in zip(cells[0::2], cells[1::2]):
                if not label:
                    continue
                am = ATTR_CELL_RE.match(f"{label} | {val}")
                key = ATTR_LABELS.get(label)
                if not am or not key:
                    problems.append(f"line {n}: unread attribute {label!r} = {val!r}")
                    continue
                p["attrs"][key] = (int(am.group(2)), int(am.group(3)))
        else:
            for cell in cells:
                if not cell:
                    continue
                bm = re.fullmatch(r"(.+?)\s*" + ARROW + r"\s*(.+)", cell)
                name, old = split_badge(bm.group(1)) if bm else (None, None)
                new = TIER_LABELS.get(bm.group(2).strip(), bm.group(2).strip()) if bm else None
                if not name or new not in {TIER_LABELS.get(t, t) for t in DOC_TIERS}:
                    problems.append(f"line {n}: unread badge cell {cell!r}")
                    continue
                p["badges"][name] = (old, new)

    for t, want in expected.items():
        if counts.get(t) != want:
            problems.append(f"{t}: header says {want} players, parsed {counts.get(t)}")
    if not players:
        problems.append("no players parsed at all")
    if problems:
        print("Refusing this doc; nothing written. Unread parts:")
        for p in problems[:40]:
            print(f"  {p}")
        raise SystemExit(1)
    return date, players


def bkey(name):
    """Badge name for comparing: 'Set And Fire' is our 'Set and Fire', 'Pogostick' our 'Pogo Stick'."""
    return re.sub(r"\s+", "", name).lower()


def fold(s):
    """'Luka Dončić' -> 'luka doncic': our stored 2K names have no accents."""
    return unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower().strip()


def candidates_for(name, existing, bios):
    by_name = [s for s, snaps in existing.items() if snaps and fold(snaps[-1].get("2k_name")) == fold(name)]
    if by_name:
        return by_name, "2k-name"
    page = clean_slug(fold(name))
    by_page = [s for s, snaps in existing.items() if snaps and snaps[-1].get("source_slug") == page]
    if by_page:
        return by_page, "source-slug"
    by_bio = [s for s, b in bios.items() if b.get("name") and page in candidate_slugs(b["name"])[0]]
    return by_bio, "bio-name"


def mismatches(p, last):
    """Every doc 'old' value that disagrees with our last snapshot."""
    out = []
    if last.get("2k_ovr") != p["ovr"][0]:
        out.append(f"OVR {p['ovr'][0]} vs ours {last.get('2k_ovr')}")
    old_pos = p["pos_change"][0] if p["pos_change"] else p["pos"]
    if (last.get("2k_pos") or []) != old_pos:
        out.append(f"positions {'/'.join(old_pos)} vs ours {'/'.join(last.get('2k_pos') or [])}")
    attrs = last.get("attributes", {})
    for k, (old, _) in p["attrs"].items():
        if k in SOFT_ATTRS + SKIP_ATTRS:
            continue
        if attrs.get(k) != old:
            out.append(f"{k} {old} vs ours {attrs.get(k)}")
    tiers = {bkey(b["name"]): b["tier"] for b in last.get("badges", [])}
    for name, (old, _) in p["badges"].items():
        ours = tiers.get(bkey(name), "Unequipped")
        if ours != old:
            out.append(f"badge {name} {old} vs ours {ours}")
    return out


def build_snapshot(p, last, date, team_map, slug, categories, url):
    snap = {k: v for k, v in last.items() if k not in ("ovr_stub", "source", "changelog")}
    snap["date"] = date
    snap["2k_ovr"] = p["ovr"][1]
    snap["2k_pos"] = p["pos_change"][1] if p["pos_change"] else list(last.get("2k_pos") or [])
    attrs = dict(last.get("attributes", {}))
    for k, (old, new) in p["attrs"].items():
        if k in SKIP_ATTRS or (k in SOFT_ATTRS and attrs.get(k) != old):
            continue
        attrs[k] = new
    snap["attributes"] = attrs
    badges = [dict(b) for b in last.get("badges", [])]
    for name, (_, new) in p["badges"].items():
        badges = [b for b in badges if bkey(b["name"]) != bkey(name) or new != "Unequipped"]
        hit = next((b for b in badges if bkey(b["name"]) == bkey(name)), None)
        if hit:
            hit["tier"] = new
        elif new != "Unequipped":
            known = categories.get(bkey(name), (name, ""))
            badges.append({"name": known[0], "tier": new, "category": known[1]})
    snap["badges"] = badges
    snap["team"] = team_map.get(slug)
    snap["nba_team"] = p["team"]
    snap["ovr_stub"] = False
    snap["source"] = "changelog"
    snap["changelog"] = url
    return snap


def write_json(path, data):
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, indent=2))
    os.replace(tmp, path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("doc", help="Google Doc link or id (or a local .md export)")
    ap.add_argument("--apply", action="store_true", help="write the data files (default: dry run)")
    args = ap.parse_args()

    date, players = parse_doc(fetch_doc(args.doc))
    print(f"Change log dated {date}: {len(players)} players in {len({p['team'] for p in players})} teams")

    bios = json.loads(BIOS_FILE.read_text())
    existing = json.loads(OUT_FILE.read_text())
    team_map = load_roster_team_map()
    # bkey(doc badge name) -> (our spelling, category): "Set And Fire" is our "Set and Fire".
    categories = {bkey(b["name"]): (b["name"], b.get("category", "")) for snaps in existing.values()
                  for s in snaps for b in s.get("badges", []) if b.get("category")}
    new_badges = {n for p in players for n, (_, t) in p["badges"].items()
                  if t != "Unequipped" and bkey(n) not in categories}
    for name in sorted(new_badges):
        print(f"  note: badge {name!r} is new to us; stored with no category")

    results, skipped, unknown, team_only, already = {}, [], [], [], []
    for p in players:
        if not (p["attrs"] or p["badges"] or p["pos_change"] or p["ovr"][0] != p["ovr"][1]):
            team_only.append(p["name"])
            continue
        cands, via = candidates_for(p["name"], existing, bios)
        cands = [s for s in cands if existing.get(s)]
        if not cands:
            unknown.append(f"{p['name']} ({p['team']})")
            continue
        fits = [s for s in cands if not mismatches(p, existing[s][-1])]
        if len(fits) != 1:
            if not fits:
                # Already applied (a rerun, or nba2kapi caught up first)?
                done = [s for s in cands if existing[s][-1].get("date") == date
                        and existing[s][-1].get("2k_ovr") == p["ovr"][1]
                        and all(existing[s][-1]["attributes"].get(k) == new for k, (_, new) in p["attrs"].items()
                                if k not in SOFT_ATTRS + SKIP_ATTRS)]
                if done:
                    already.append(done[0])
                    continue
            why = "; ".join(mismatches(p, existing[cands[0]][-1])[:4]) if not fits else f"several fit: {fits}"
            skipped.append(f"{p['name']} -> {', '.join(cands)} ({via}): {why}")
            continue
        slug = fits[0]
        last = existing[slug][-1]
        snap = build_snapshot(p, last, date, team_map, slug, categories, args.doc)
        if snap["2k_ovr"] == last["2k_ovr"] and snap["attributes"] == last["attributes"] \
                and snap["2k_pos"] == last.get("2k_pos") and badge_set(snap["badges"]) == badge_set(last.get("badges")):
            already.append(slug)
            continue
        results[slug] = snap

    print(f"\n{len(results)} to apply, {len(already)} already applied, "
          f"{len(team_only)} team move only (nothing to store), {len(unknown)} not ours, {len(skipped)} skipped")
    if unknown:
        print("\nNo snapshot to build on (not an NBN player, or not rated yet):\n  " + "\n  ".join(unknown))
    if skipped:
        print("\nSkipped, old values don't match ours:\n  " + "\n  ".join(skipped))
    ovr_moves = [(s, existing[s][-1]["2k_ovr"], r["2k_ovr"]) for s, r in results.items()
                 if r["2k_ovr"] != existing[s][-1]["2k_ovr"]]
    print(f"\n{len(ovr_moves)} OVR change(s):")
    for s, a, b in sorted(ovr_moves, key=lambda x: x[2] - x[1]):
        print(f"  {s}: {a} -> {b}")

    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    preview = SCRATCH_DIR / "changelog-preview.json"
    preview.write_text(json.dumps(results, indent=2))
    print(f"\nPreview written to {preview}")
    if not args.apply:
        print("Dry run only -- rerun with --apply to write player-attributes.json and ovr-history.json")
        return 0

    # Reread just before writing: the hourly sync writes the same file.
    current = json.loads(OUT_FILE.read_text())
    for slug, snap in results.items():
        if current[slug][-1] != existing[slug][-1]:
            print(f"  {slug} changed under us since the dry read; skipped")
            continue
        current[slug].append(snap)
    write_json(OUT_FILE, current)
    ovr_history = json.loads(OVR_HISTORY_FILE.read_text())
    synced = 0
    for slug, snap in results.items():
        entries = ovr_history.setdefault(slug, [])
        if entries and entries[-1]["ovr"] == snap["2k_ovr"]:
            continue
        entries.append({"date": date, "ovr": snap["2k_ovr"]})
        entries.sort(key=lambda e: e["date"])
        synced += 1
    write_json(OVR_HISTORY_FILE, ovr_history)
    print(f"Wrote {len(results)} snapshot(s) to {OUT_FILE} and {synced} OVR change(s) to {OVR_HISTORY_FILE}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
