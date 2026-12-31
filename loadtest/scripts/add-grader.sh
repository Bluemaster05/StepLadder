#!/usr/bin/env bash
# Adds a real grader to the first professor's three classes, as an autograded step of "Lab 2".
# Runs on the k6 machine, with config.json (the grader config's settings) and grader.zip in
#   ./add-grader.sh ../build/cryoerp cryoerp
set -euo pipefail
dir=$1 title=$2
base=${BASE_URL:?}/api
jar=$(mktemp)
trap 'rm -f "$jar"' EXIT
call() { curl -ksS --fail-with-body -b "$jar" -c "$jar" "$@"; }
token() { call "$base/auth/csrf-token" | jq -r .token; }
json='Content-Type: application/json'

call -o /dev/null -H "$json" -H "X-CSRF-Token: $(token)" "$base/auth/login" \
  -d '{"email":"loadprof001@example.com","password":"password"}'
config=$(call -H "$json" -H "X-CSRF-Token: $(token)" "$base/grader-configs" -d @"$dir/config.json" | jq .id)
echo "config $config"
for lab in $(call "$base/assignments" | jq '.[] | select(.title == "Lab 2") | .id'); do
  call -H "X-CSRF-Token: $(token)" "$base/steps" -F "assignment_id=$lab" -F "title=$title" -F points=100 \
    -F content_type=HTML --form-string 'step_html=<p>Hand in your project as a zip.</p>' \
    -F "submission_type_id=$SUBMISSION_TYPE" -F "grading_type_id=$GRADING_TYPE" \
    -F completion_criterion=FULL_POINTS -F "grader_config_id=$config" -F "file=@$dir/grader.zip;type=application/zip" |
    jq -c '{id, title}'
done
echo "Submissions to these steps wait until the grader passes the grader check: run it in the playground and save the lab to each step."
