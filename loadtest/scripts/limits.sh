#!/usr/bin/env bash
# Changes the grading limits the way an admin does, through the API. Runs on the k6 machine.
#   GC=4 SC=2 CPU=1.5 SHELLS=6 ./limits.sh        (nothing set: only shows them)
set -euo pipefail
base=${BASE_URL:?}/api
jar=$(mktemp)
trap 'rm -f "$jar"' EXIT
call() { curl -ksSf -b "$jar" -c "$jar" -H 'Content-Type: application/json' "$@"; }
token() { call "$base/auth/csrf-token" | jq -r .token; }

call -o /dev/null -H "X-CSRF-Token: $(token)" "$base/auth/login" \
  -d '{"email":"platformadmin@example.com","password":"password"}'
body=$(jq -cn --arg g "${GC:-}" --arg s "${SC:-}" --arg c "${CPU:-}" --arg n "${SHELLS:-}" '
  (if $g != "" then {gradingConcurrency: ($g | tonumber)} else {} end) +
  (if $s != "" then {sandboxConcurrency: ($s | tonumber)} else {} end) +
  (if $c != "" then {graderCpuLimit: ($c | tonumber)} else {} end) +
  (if $n != "" then {maxSandboxSessions: ($n | tonumber)} else {} end)')
if [ "$body" != '{}' ]; then
  call -o /dev/null -X PATCH -H "X-CSRF-Token: $(token)" "$base/grader-configs/limits" -d "$body"
fi
call "$base/grader-configs/limits" |
  jq -c '{gradingConcurrency, sandboxConcurrency, graderCpuLimit, maxSandboxSessions, hostResources, recommendedCapacity}'
