#!/usr/bin/env bash
# One load test, from this machine: sets the grading limits, records the app server while k6
# runs on the other one, waits for the grading queue to empty, and saves everything.
#
#   GC=4 SC=2 CPU=1.5 ./run.sh realistic TEST=class STUDENTS=40 PROFESSORS=2
#
# GC, SC, CPU and SHELLS are gradingConcurrency, sandboxConcurrency, graderCpuLimit and
# maxSandboxSessions; left out, they stay as they are. SSH_CONFIG is an ssh config file with
# hosts named "app" and "k6", RESULTS the folder to save in, and BASE_URL the app's address.
set -euo pipefail
# In a function, so bash has read it all before it starts and edits can't break a running test
main() {
name=$1
shift
: "${SSH_CONFIG:?}" "${RESULTS:?}" "${BASE_URL:?}"
on() { ssh -F "$SSH_CONFIG" "$@"; }
id="$(date -u +%m%d-%H%M%S)-$name"
out="$RESULTS/$id"
mkdir -p "$out"

if [ -n "${GC:-}${SC:-}${CPU:-}${SHELLS:-}" ]; then
  on k6 "BASE_URL='$BASE_URL' GC='${GC:-}' SC='${SC:-}' CPU='${CPU:-}' SHELLS='${SHELLS:-}' bash ~/lt/loadtest/scripts/limits.sh"
fi

on app "sudo bash /srv/stepladder/app/loadtest/scripts/target.sh start $id"
args=" -e BASE_URL=$BASE_URL"
for arg in "$@"; do args="$args -e $arg"; done
on k6 "bash ~/lt/loadtest/scripts/generate.sh $id $args" | tee "$out/k6.log" || true
on app "sudo DRAIN_MINUTES=${DRAIN_MINUTES:-25} bash /srv/stepladder/app/loadtest/scripts/target.sh finish $id"

on app "sudo tar -C /srv/loadtest-results/$id -cz ." | tar -xz -C "$out"
on k6 "tar -C ~/lt/loadtest/results/$id -cz ." | tar -xz -C "$out"
echo "$*" >"$out/args"
echo "Saved $out"
}
main "$@"
exit
