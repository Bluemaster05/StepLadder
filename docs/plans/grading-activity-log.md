# Grading activity log

Status: locked 2026-10-01; parts 1–3 implemented (uncommitted, awaiting review). Branch `feature/grading-activity-log`.
Migration `Migration20261001180512` adds the new columns; apply it with `yarn mikro-orm migration:up`.

## Goal

A teacher can turn on an activity log for a grader config. Every grading run for steps using
that config then records what the grader command did (programs started, network calls, files
deleted/renamed/changed, permission changes, security-relevant calls) without the professor
changing their grader. Teachers and TAs can read a summary on the run's page and download the
raw log. Students are not told.

## Decisions

| Question | Decision |
| --- | --- |
| On by default? | No. Opt-in per grader config (`recordActivity`). |
| What is traced | Processes, network, delete/rename, mkdir/rmdir, permission and owner changes, ptrace/mount/setns/unshare/bpf. Not reads/writes. |
| File opens | Separate opt-in (`recordFileOpens`), off by default, labelled slower (about 5x on file-heavy graders). |
| Files written/created/changed | Workspace snapshot (path, type, size, ctime) before and after the grader command; diffed. ctime can't be faked by an unprivileged user. Runs whenever the activity log is on. |
| Grader runs as | `node` (uid 1000) on every run, not root. strace (when on) runs as root so the graded code can't read, delete or kill it. |
| Linux capabilities | Drop all; add `CHOWN` (always), plus `SETUID`, `SETGID`, `SYS_PTRACE` only when tracing. |
| Who sees logs | Course teacher and TAs (same access as run files today). |
| Size limits | 64 MB raw log inside the container, 20 MB compressed on disk; over that the run is marked truncated. |
| Retention | Kept as long as the run; deleted with it. |
| Admin switch | None. |
| Grader image | Platform image (`node:20-bullseye` + strace) built automatically by the worker when missing; the tag includes a hash of the Dockerfile so changes rebuild. Configs keep saving `node:20-bullseye`. |

## Pieces

1. **Image and container hardening** (useful on its own)
   - Platform grader image definition, auto-build on worker start and on demand.
   - Grader command runs as uid 1000; prepare script hands `/workspace` to it.
   - Capabilities dropped as above.
2. **Tracing and storage**
   - `GraderConfig.recordActivity`, `GraderConfig.recordFileOpens` (+ DTOs, snapshot, form).
   - Root-only tmpfs `/audit` (64 MB) only on traced runs.
   - Command: `strace -f -tt -T --seccomp-bpf -e trace=<set> -s 256 -u node -o /audit/activity.log -- timeout ... bash -c <command>`.
   - Workspace snapshot before and after the command.
   - Worker streams `gzip -c` of the log to `storage/activity-logs/run-<id>.log.gz` (20 MB cap).
   - `GradingRun.activityStatus` (`NOT_REQUESTED | RECORDED | TRUNCATED | LOST | FAILED`),
     `activityFileName`, `activityBytes`, `activitySummary` (jsonb). Collecting the log never
     fails the grade.
   - `GET /grading-runs/:id/files/activity` (teacher + TA).
   - Log file deleted with its run.
3. **Summary and UI**
   - Worker parses the log into a capped summary: programs run, network calls, files deleted /
     renamed, permission changes, security calls, workspace changes, flags for grader files and
     the output file.
   - Run detail page: Activity section (summary + download). Config form: the two toggles.
   - The UI notes that professor and student code in one process can't be told apart.

## Known limits

- When grader code imports student code they are one process; the log shows what the process
  did, not which code did it.
- If the host has to kill a grader that ignored its own timeout, the in-memory log is lost
  (`LOST`). The normal timeout path keeps it.
- It records; it doesn't prevent. Student code can still read the grader's files and write
  the output file; the log makes that visible.

## Tests

- Unit: container options (user, caps, mounts) for traced and untraced runs, the strace command,
  each activity status, the snapshot diff, the log parser against saved samples, image build.
- e2e: config toggles through the API, run detail fields, download access (teacher, TA, student,
  other teacher).
- Docker smoke script: traced run where the graded code can't read/delete/kill the log, and the
  summary catches a program run, a network attempt, a deleted file and a changed output file.
