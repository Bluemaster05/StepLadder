#!/usr/bin/env bash
# The app server's side of a load test, as root:
#   target.sh start <run id>     waits until nothing is being graded, then starts recording
#   target.sh finish <run id>    waits for the grading queue to empty, stops, saves the numbers
set -euo pipefail
action=$1
out=/srv/loadtest-results/$2
here=$(cd "$(dirname "$0")" && pwd)
cd /srv/stepladder/app/deploy
sql() { docker compose exec -T postgres psql -U stepladder -v ON_ERROR_STOP=1 "$@"; }
waiting() {
  sql -qAtc "select (select count(*) from grading_run where status in ('QUEUED','RUNNING')) + (select count(*) from lab_run where status in ('QUEUED','RUNNING'))"
}
# Up to DRAIN_MINUTES, so a stuck queue doesn't hang the test
drain() {
  local until=$((SECONDS + ${DRAIN_MINUTES:-25} * 60))
  while [ "$(waiting || echo 1)" != 0 ] && [ "$SECONDS" -lt "$until" ]; do sleep 3; done
}
state() {
  docker inspect $(docker compose ps -aq) \
    --format '{{index .Config.Labels "com.docker.compose.service"}} status={{.State.Status}} oom={{.State.OOMKilled}} restarts={{.RestartCount}} started={{.State.StartedAt}}'
}

# Stopping the recorder doesn't stop the psql it started inside the container
close_recorders() { docker compose exec -T postgres pkill -x psql || true; }

case $action in
  start)
    if pgrep -f 'collect\.py' >/dev/null; then echo 'Another load test is running' >&2; exit 1; fi
    mkdir -p "$out"
    close_recorders
    drain
    sql -qAtc 'select pg_stat_statements_reset()' >/dev/null
    state >"$out/containers-before.txt"
    sql -qAtc 'select row_to_json(p) from platform_settings p' >"$out/settings.json"
    date -u +%Y-%m-%dT%H:%M:%SZ >"$out/start"
    nohup python3 "$here/collect.py" "$out/host.jsonl" >"$out/collect.log" 2>&1 </dev/null &
    echo $! >"$out/collect.pid"
    ;;
  finish)
    date -u +%Y-%m-%dT%H:%M:%SZ >"$out/load-end"
    drain
    date -u +%Y-%m-%dT%H:%M:%SZ >"$out/drained"
    waiting >"$out/still-waiting"
    # A backlog that's too long would run into the next test, so what never started is dropped
    if [ "$(cat "$out/still-waiting")" != 0 ]; then
      docker compose exec -T redis redis-cli del bull:grading:wait bull:lab-runs:wait >/dev/null
      sql -q -c "update submission set status = 'ERROR', grading_error = 'Load test ended' where id in (select submission_id from grading_run where status = 'QUEUED')"         -c "update grading_run set status = 'ERROR', error_reason = 'Load test ended', finished_at = now() where status = 'QUEUED'"         -c "update lab_run set status = 'ERROR', error_reason = 'Load test ended', finished_at = now() where status = 'QUEUED'"
      DRAIN_MINUTES=10 drain
    fi
    sleep 4
    kill "$(cat "$out/collect.pid")" 2>/dev/null || true
    close_recorders
    since=$(cat "$out/start")
    state >"$out/containers-after.txt"
    sql -c "\\copy (select s.title grader, r.status, r.phase, r.error_reason, r.exit_code, r.timed_out, extract(epoch from r.queued_at) queued, extract(epoch from r.started_at - r.queued_at) wait, extract(epoch from r.finished_at - r.started_at) run from grading_run r left join step s on s.id = r.step_id where r.queued_at >= '$since') to stdout csv header" >"$out/grading-runs.csv"
    sql -c "\\copy (select status, phase, error_reason, extract(epoch from queued_at) queued, extract(epoch from started_at - queued_at) wait, extract(epoch from finished_at - started_at) run from lab_run where queued_at >= '$since') to stdout csv header" >"$out/lab-runs.csv"
    sql -c "\\copy (select method || ' ' || route endpoint, count(*), round(avg(duration_ms)::numeric) avg, percentile_disc(0.5) within group (order by duration_ms) p50, percentile_disc(0.95) within group (order by duration_ms) p95, max(duration_ms), round(avg(db_ms)::numeric) db_avg, percentile_disc(0.95) within group (order by db_ms) db_p95, round(avg(query_count)::numeric, 1) queries, count(*) filter (where status_code >= 500) errors from request_timing where created_at >= '$since' group by 1 order by sum(duration_ms) desc) to stdout csv header" >"$out/endpoints.csv"
    sql -c "\\copy (select calls, round(total_exec_time) total_ms, round(mean_exec_time::numeric, 2) mean_ms, round(max_exec_time) max_ms, rows, shared_blks_read, temp_blks_written, regexp_replace(left(query, 400), '\\s+', ' ', 'g') query from pg_stat_statements order by total_exec_time desc limit 40) to stdout csv header" >"$out/queries.csv"
    sql -c "\\copy (select source, level, context, left(message, 300) message, count(*) from app_log where created_at >= '$since' and level in ('ERROR','WARN','FATAL') group by 1,2,3,4 order by 5 desc limit 40) to stdout csv header" >"$out/app-errors.csv" || true
    docker compose logs --since "$since" postgres redis caddy 2>&1 | grep -iE 'fatal|error|still waiting|panic|too many|OOM|timeout' | cut -c1-300 | head -60 >"$out/service-errors.txt" || true
    dmesg -T 2>/dev/null | grep -iE 'oom|killed process|conntrack|SYN flooding' | tail -40 >"$out/kernel.txt" || true
    ;;
esac
