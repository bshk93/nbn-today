Write the story for the NBNTV Classics entry at rank $ARGUMENTS.

A Classics story is read years later by people who have forgotten the season. Its job is to put them back in it: what this team was, what its playoff run looked like, and where this one night sat inside that run. Think of a column in The Atlantic looking back, not a recap and not a stat sheet.

## Gather

All files are under `/var/lib/nothing-but-stats/`. Read them with `csv.DictReader` (player names contain commas, so `cut`/`awk` misparse them).

1. `derived/nbntv-classics/playoff-classics.csv`: the row where RANK = $ARGUMENTS. SEASON, DATE, PLAYER, TEAM, OPP, ROUND, GAME and the stat line.
2. `allstats-playoffs-{yy}.csv` (`yy` = last two digits of the season, "25-26 Playoffs" → `26`):
   - the night's full box score for both teams (rows with that DATE);
   - **the team's whole playoff run**, one line per game: date, round, game, opponent, score, W/L, and the featured player's points. This is the spine of the story. Look for the shape of it: an early loss, a streak, a series that turned, home/road patterns, other huge nights by the same player.
3. `derived/players/player_seasons_playoffs.csv`: the player's totals for the run (divide by `G`), and how that compares with every other run (min 8 games). Records are worth checking, not assuming.
4. `derived/standings/playoff-brackets.csv`: every series the team played that season, seeds and results, and who they met.
5. `derived/standings/standings-history.csv`: the team's record, seed and ratings that season and the few before it (the setting), and the same for each opponent (a former champion? a 64-win favourite?).
6. `derived/data/league-history.csv` (the `derived/` copy, not the root one): champion, runner-up, MVP, leaders, best offense/defense.
7. `derived/players/player_seasons.csv`: the player's teams that season (was he traded in mid-year?), and his age from the DOB column.
8. `owners.csv`: who ran the team then, only if it helps the setting.

## Write

- **Shape: about 20% setting, 80% the run.** One short opening paragraph on where the franchise stood (last few seasons, how it was built this year). Then follow the playoff run in order, with the night itself placed where it happened, and end on what the run added up to and what this night was within it.
- **Outsider voice.** A historian, not a member of the league. No #leaguetalk quotes or Discord drama. Owner names are fine as plain fact.
- **Story first, numbers second.** Pick the few numbers that carry weight (the line itself, a record, a series score) and let everything else be told in words. Never list a stat line category by category.
- **3 to 4 paragraphs, about 250 to 330 words.** Separate paragraphs with `\n\n` inside the string. The page renders each as its own paragraph.
- Plain, clean sentences. Restraint over adjectives. No clichés ("put the team on his back", "coronation").

**Never:**
- describe plays, shots, sequences, moments in a game, quarters, crowd or broadcast: the data has none of it;
- invent quotes or motives;
- state anything you have not checked in the files above. "Only X has scored more" and "best ever" claims get checked against the full data, not just the Classics list. If a fact is fuzzy (a trade date you only know roughly), word it loosely.

## Ship

The key is `{DATE}_{slug}` (`"Curry, Stephen"` → `curry-stephen`). Put the story in `BLURBS` in `nbntv-classics/index.html` in the **dev** checkout (`/home/skim/projects/nbn-today-dev`), escaping `'` as `\'`. `VIDEOS`, just above it, uses the same keys, so match inside `BLURBS` only. Show the draft to the user before shipping unless they have already approved it. Then ship the normal way: branch, changelog entry, commit, merge to `main`, `./deploy.sh` in the live checkout.

`2026-05-11_durant-kevin` is the worked example of the voice and shape.
