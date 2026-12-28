#!/usr/bin/env python3
"""Write nbntv-classics/faces.js (and faces/): slug -> transparent headshot, for NBNTV Classics.

    python3 -m pip install --no-deps nba_api pillow   # nba_api: a list of NBA player ids
    python3 build/make_classics_faces.py

The bios' photo_url is mostly a 120px photo on white, too small for that page's
posters. This maps each player to a cut-out instead: 'e<id>' is ESPN's, from the
ids behind the IRL tab; 'n<id>' is the NBA's, for players on no roster now
(matched by name), saved in nbntv-classics/faces/ because the NBA's server
hangs on image requests from a browser. An id with no photo is left out
and the page shows no face. Entries already in the file are kept, since a
player who leaves the league drops out of the IRL ids. Reads the live site;
writes only those two.
"""
import collections
import csv
import io
import json
import pathlib
import re
import unicodedata
import urllib.error
import urllib.request

from PIL import Image
from nba_api.stats.library.data import players as NBA_PLAYERS

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'nbntv-classics' / 'faces.js'
SAVED = ROOT / 'nbntv-classics' / 'faces'
LIVE = 'https://nbn.today'
URLS = {'e': 'https://a.espncdn.com/i/headshots/nba/players/full/{}.png',
        'n': 'https://cdn.nba.com/headshots/nba/latest/1040x760/{}.png'}
PLACEHOLDER = 20_000   # the NBA answers 200 with a 12 KB grey silhouette
# Names the NBA spells differently, or that two players share.
BY_HAND = {'davis-johnny': 1631098, 'hernangomez-juan': 1627823, 'mykhailiuk-sviatoslav': 1629004,
           'robinson-glenn': 203922, 'toscano-juan': 1629308}


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def name_key(name):
    s = unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode().lower()
    words = re.sub(r'[^a-z ]', '', s.replace('-', ' ')).split()
    return ' '.join(w for w in words if w not in ('jr', 'sr', 'ii', 'iii', 'iv'))


def save(png, pid):
    im = Image.open(io.BytesIO(png)).convert('RGBA')
    SAVED.mkdir(exist_ok=True)
    im.resize((600, 438), Image.LANCZOS).save(SAVED / f'{pid}.webp', quality=82)


def has_photo(face):
    """Is there a real photo? An NBA one is saved here as well."""
    try:
        if face[0] == 'n':
            png = get(URLS['n'].format(face[1:]))
            if len(png) <= PLACEHOLDER:
                return False
            save(png, face[1:])
            return True
        req = urllib.request.Request(URLS[face[0]].format(face[1:]), method='HEAD', headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req, timeout=30) as r:
            return int(r.headers['Content-Length']) > PLACEHOLDER
    except urllib.error.HTTPError as e:
        if e.code in (403, 404):
            return False
        raise


def main():
    old = {}
    if OUT.exists():
        old = json.loads(re.search(r'\{.*\}', OUT.read_text(), re.S).group())

    espn = {}
    for team in sorted(json.loads((ROOT / 'build' / 'team-colors.json').read_text())):
        if re.fullmatch('[A-Z]{3}', team):
            for p in json.loads(get(f'{LIVE}/api/irl/nba/{team}'))['players']:
                espn[p['slug']] = p['espn_id']
    if len(espn) < 300:
        raise SystemExit(f'only {len(espn)} ESPN ids: is build/team-colors.json keyed by team?')

    nba = collections.defaultdict(list)
    for pid, _last, _first, full, _active in NBA_PLAYERS:
        nba[name_key(full)].append(pid)

    names = {}
    for r in csv.DictReader(io.StringIO(get(f'{LIVE}/players/player_seasons_playoffs.csv').decode())):
        last, _, first = r['PLAYER'].partition(',')
        names[r['SLUG']] = f'{first} {last}'

    faces, none = {}, []
    for slug in sorted(set(espn) | set(names) | set(old)):
        options = [old[slug]] if slug in old else []
        if slug in espn:
            options.append(f'e{espn[slug]}')
        ids = [BY_HAND[slug]] if slug in BY_HAND else nba.get(name_key(names.get(slug, '')), [])
        if len(ids) == 1:
            options.append(f'n{ids[0]}')
        face = next((f for f in options if f in old.values() or has_photo(f)), None)
        if face:
            faces[slug] = face
        else:
            none.append(slug)

    OUT.write_text('// Written by build/make_classics_faces.py. e = ESPN id, n = NBA id.\nconst FACES = '
                   + json.dumps(faces, indent=0, separators=(',', ':')) + ';\n')
    print(f'{len(faces)} faces; none for {", ".join(none) or "nobody"}')


if __name__ == '__main__':
    main()
