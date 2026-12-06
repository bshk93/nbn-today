#!/usr/bin/env bash
set -e
set -o pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
SEASONS_CONF="$SCRIPT_DIR/seasons.conf"
JOB_R="$SCRIPT_DIR/job.R"
LOG_FILE="/var/log/nbn-build.log"

exec > >(tee -a "$LOG_FILE") 2>&1
trap 'echo "Error at $(date). Exiting!"; exit 1' ERR
trap 'echo "Build exited at $(date)"' EXIT

export NBS_DATA_DIR="${NBS_DATA_DIR:-/var/lib/nothing-but-stats}"
export NBN_OUT_DIR="${NBN_OUT_DIR:-$NBS_DATA_DIR/derived}"
export NBN_BUILD_DIR="$SCRIPT_DIR"

# The aggregation is Python, in nbn-api (`stats_build`), since 2026-08-19 —
# see docs/stats-pipeline-port-spec.md. R is kept dormant and is NOT being
# removed: `NBN_STATS_ENGINE=r bash build.sh` is the rollback if the Python
# build ever misbehaves, and the R build is also the only value-level check on
# the 86 output files (smoke_test.py asserts schema and no values), via
# `python3 -m stats_build.harness port`.
NBN_STATS_ENGINE="${NBN_STATS_ENGINE:-python}"
NBN_API_DIR="${NBN_API_DIR:-/home/skim/projects/nbn-api}"

echo "=== nbn build started at $(date) ==="
echo "Engine: $NBN_STATS_ENGINE"

echo "--- syncing owners.csv from members.json ---"
python3 "$SCRIPT_DIR/sync_owners.py"

if [[ "$NBN_STATS_ENGINE" == "python" ]]; then
  echo "--- running Python build ($NBN_API_DIR) ---"
  PY="$NBN_API_DIR/venv/bin/python3"
  [[ -x "$PY" ]] || PY=python3
  # Run from the API root so `-m` puts it on sys.path. stats_build is
  # stdlib-only, so the venv is a consistency choice, not a requirement. The
  # season is resolved inside it (stats_build/buildargs.py) and echoed there —
  # there is deliberately no second copy of the Sep 30 cutoff on this path.
  ( cd "$NBN_API_DIR" && "$PY" -m stats_build )

elif [[ "$NBN_STATS_ENGINE" == "r" ]]; then
  # Dormant path, kept indefinitely. The season inference below is the last
  # copy of the cutoff rule outside Python; test_build_sh.py pins it to this
  # branch so it can never come back to the live one.
  current_year=$(TZ=America/New_York date +%Y)
  current_month=$(TZ=America/New_York date +%-m)
  if [[ "$current_month" -le 9 ]]; then
    y1=$(( current_year - 1 )); y2=$current_year
  else
    y1=$current_year; y2=$(( current_year + 1 ))
  fi
  SEASON="${y1: -2}-${y2: -2}"
  PLAYOFFS_FROM=""
  if [[ -f "$SEASONS_CONF" ]]; then
    PLAYOFFS_FROM=$(grep "^${SEASON}=" "$SEASONS_CONF" | cut -d= -f2 || true)
  fi
  echo "--- running R build (dormant engine) ---"
  echo "Season: $SEASON, Playoffs From: ${PLAYOFFS_FROM:-none}"
  Rscript "$JOB_R" "$SEASON" "${PLAYOFFS_FROM:-}" ""

else
  echo "!!! unknown NBN_STATS_ENGINE '$NBN_STATS_ENGINE' (expected 'python' or 'r')"
  exit 2
fi

# The Front Office Ledger (docs/franchise-finances-spec.md): flavor, built from
# the same raw files after either engine. Not part of stats_build's port, so it
# runs on its own, and a failure here never fails the stats build.
echo "--- running the Front Office Ledger ---"
PY="$NBN_API_DIR/venv/bin/python3"
[[ -x "$PY" ]] || PY=python3
( cd "$NBN_API_DIR" && "$PY" -m stats_build.finances ) \
  || echo "!!! Front Office Ledger failed; stats are unaffected"

# Pace, ratings per 100 and the Four Factors (stats_build/advanced.py). Same
# footing as the ledger: R never wrote it, so it runs outside the port.
echo "--- running advanced team stats ---"
( cd "$NBN_API_DIR" && "$PY" -m stats_build.advanced ) \
  || echo "!!! advanced team stats failed; stats are unaffected"

# Player achievements (stats_build/achievements.py). Same footing again: a
# failure leaves last build's achievements in place and the stats unaffected.
echo "--- running player achievements ---"
( cd "$NBN_API_DIR" && "$PY" -m stats_build.achievements ) \
  || echo "!!! player achievements failed; stats are unaffected"

# Verify the build's output still satisfies what the pages read. The docroot is
# a symlink to this tree, so anything broken here is already live — surface it
# loudly rather than letting a renamed column ship silently.
echo "--- publishing the served view ---"
bash "$SCRIPT_DIR/link-public.sh"

echo "--- verifying data contract ---"
SMOKE_STATUS=0
python3 "$SCRIPT_DIR/smoke_test.py" --quiet || SMOKE_STATUS=$?

if [[ "$SMOKE_STATUS" -ne 0 ]]; then
  echo "!!! DATA CONTRACT BROKEN — pages are reading columns the build no longer writes"
fi

echo "=== nbn build completed at $(date) ==="
exit "$SMOKE_STATUS"
