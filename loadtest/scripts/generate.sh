#!/usr/bin/env bash
# Runs k6 on the load generator and boils its samples down to a line every 5 seconds.
#   ./generate.sh <run id> -e TEST=class ...
set -euo pipefail
id=$1
shift
root=$(cd "$(dirname "$0")/.." && pwd)
out="$root/results/$id"
mkdir -p "$out"
# Every VU is a connection or more; the default of 1024 files would stop k6, not the app
ulimit -n 200000
cd "$root/k6"
vmstat -t 5 >"$out/k6-vmstat.txt" &
stats=$!
k6 run --quiet --no-color --out "csv=$out/samples.csv" -e "SUMMARY=$out/summary.json" "$@" main.js 2>&1 |
  grep -v '^$' | sed 's/^time="[^"]*" //' | sort | uniq -c | sort -rn | head -40 || true
kill "$stats" 2>/dev/null || true
python3 "$root/scripts/timeline.py" "$out/samples.csv" "$out/timeline.jsonl"
rm -f "$out/samples.csv"
