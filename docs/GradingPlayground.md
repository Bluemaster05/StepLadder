# Grading Playground — Plan

Status: planning (2026-11-17). Nothing built yet. Builds off `main`; ignores `packages/grading-core` (PR #42).

## Goal

A place for teachers to build and debug graders without an assignment. They can:

1. Change any config dial and re-run right away (no step, no saved config needed).
2. Try the grader against several sample submissions at once.
3. See what the workspace looked like before and after the grader ran.
4. Open a real shell in the grading container and poke around.

This replaces the planned Electron desktop app. If the web does all of this, there's no desktop app.

## Decisions

| Question | Decision |
| --- | --- |
| Web or desktop | Web only |
| Base | `origin/main`; grading-core is ignored |
| Who | Teachers only (not TAs, not students) |
| Regression tests on step configs | No; keep it simple |

## How grading works on main (what we build on)

- `GradingWorker` (`server/src/submissions/grading-worker.service.ts`) runs one BullMQ job per submission. The run itself (resolve config, pick image, prepare workspace, start container, run, read report and `out.json`) is inline in the job handler, and `readReport` / `readGradingOutput` / `saveActivity` are private methods.
- `GradingContainer` (`server/src/submissions/dockerRunner.ts`) starts a container that only runs `sleep N`. Every step is a `docker exec`. Root filesystem read-only, `/workspace` and `/tmp` are tmpfs, all capabilities dropped except what root's platform steps need, grader runs as uid 1000.
- `GraderImageBuilder` builds setup/grader images keyed by recipe + grader zip hash. Grading jobs don't build; they queue the build on the `grader-images` queue and delay themselves (`isImagePending`).
- `prepareWorkspace` takes a `submissionId` and reads files from submission storage.
- Only the worker process (`server/src/worker.ts`) has the Docker socket. The API never touches Docker.
- The client calls the API cross-origin with the `access_token` cookie (CORS allowlist in `CORS_ORIGIN`).

## Architecture

```
Browser ──HTTPS──▶ API (Nest, no Docker)
   │                 │  REST: labs, samples, runs, checkpoints
   │                 │  queues lab runs on `lab-runs`
   │                 ▼
   │              Redis (BullMQ)
   │                 │
   │                 ▼
   │              Sandbox process (Nest, Docker socket)   ◀── new, like worker.ts
   │                 - `lab-runs` worker (concurrency 2)
   │                 - shell sessions (phase 3)
   │                 - reaper job
   │
   └──WSS (phase 3)──▶ API gateway ──WS + signed ticket──▶ Sandbox (internal port only)
```

Why a separate sandbox process:
- Student grading has one slot (`concurrency: 1`). Lab runs and long shell sessions must never wait behind it or block it.
- The shell needs a long-lived WebSocket next to Docker. Putting that in the worker mixes two jobs; giving the API the Docker socket puts host control in the internet-facing process.
- It can be scaled, restarted or turned off without touching grading.

Image builds stay on the existing `grader-images` queue (handled by the worker). The sandbox waits for them the same way grading jobs do.

---

## Phase 0 — Pull the run out of `GradingWorker` (PR 1, refactor only)

No behavior change. Existing worker tests must pass untouched (or with only import changes).

- New `server/src/grading-runs/runGrader.ts`:
  ```ts
  runGrader(input: {
    config: ResolvedGraderConfig;
    runImage: RunImage;
    files: JobFiles;          // already prepared on the host
    activityLogPath?: string;
    onPhase?: (phase) => void;
    hooks?: { afterPrepare?, afterRun? } // used by phase 2 checkpoints and phase 3
  }): Promise<RunResult>       // ok + score/feedback, or error reason/detail; always has the outcome
  ```
  Moves in: container start/prepare/run, `readReport`, `readGradingOutput`, `saveActivity`'s container side, the timeout / exit-code checks, `container.remove()`.
- `prepareWorkspace` takes the answer as host paths instead of a `submissionId`:
  ```ts
  answer: { kind: 'zip', path } | { kind: 'file', path, name } | { kind: 'text', content }
  jobDir: string
  ```
  `GradingWorker` resolves the submission's paths and passes them in.
- `GradingWorker` keeps everything about submissions: loading, stale checks, image wait, `GradingRun` rows, `applyGrade` / `applyError`, retries.

## Phase 1 — Labs (PR 2 backend + sandbox process, PR 3 UI)

### Data model (MikroORM migration)

**`Lab`**
| Field | Notes |
| --- | --- |
| `id`, `owner` (User), `name`, `createdAt`, `updatedAt` | owner must be a teacher |
| `config` (jsonb) | `GraderConfigValues` minus `name`; validated with the same DTO/rules as a saved config |
| `buildCommand` | lives on the step in real grading, so the lab holds its own |
| `totalPoints` | default 100; written to `input.json` like a step's points |
| `graderFileName` | stored in the grading files dir, so image builds reuse the zip-hash cache |
| `sourceConfig` (nullable GraderConfig) | where it was copied from, for "Update config" |

**`LabSample`**: `lab`, `name`, `type` (zip / file / text, same as `SubmissionTypeEnum`), `content` or stored file name, `sortOrder`.

**`LabRun`**: `lab`, `sample`, `status` (queued / running / done / error), `phase`, `configSnapshot` (resolved config used), `imageTag`, `imageBuild`, `score`, `feedbackHtml`, `rawFeedbackHtml`, `stdout`/`stderr` (+ truncated flags), `report`, `exitCode`, `timedOut`, `errorReason`, `errorDetail`, activity fields, `startedAt`/`finishedAt`.
Kept separate from `GradingRun` so labs never appear in grading history, stats or the admin runs list.

Retention: keep the last 20 runs per sample. A scheduled job (`@nestjs/schedule`, like the other platform jobs) deletes older rows and their files.

### Storage

`getLabFilesDir()` next to the existing storage dirs. Grader zips go into the grading files dir (so `GraderImageBuilder` works as-is); sample files go into the lab dir. Deleting a lab deletes its files.

### API (`/api/labs`, teacher role, owner only)

| Method | Path | |
| --- | --- | --- |
| GET | `/labs` | my labs |
| POST | `/labs` | new lab; optional `fromConfigId` copies a saved config |
| GET / PATCH / DELETE | `/labs/:id` | PATCH takes config values, build command, points, name |
| PUT | `/labs/:id/grader` | upload grader zip |
| POST / PATCH / DELETE | `/labs/:id/samples[/:sampleId]` | samples (upload or text) |
| POST | `/labs/:id/runs` | body `{ sampleIds? }`; none = all samples. Queues one `LabRun` each |
| GET | `/labs/:id/runs` | latest run per sample + history |
| GET | `/labs/:id/runs/:runId` | full run, same shape as the grading run detail |
| GET | `/labs/:id/image` | image build status for the current config (reuses build rows) |
| POST | `/labs/:id/save-config` | `{ mode: 'new', name }` or `{ mode: 'update' }` (to `sourceConfig`, if the teacher owns it) |

Runs always use the lab's saved values. The UI saves pending edits before it queues a run, so "change a dial, hit Run" just works.

### Sandbox process

- `server/src/sandbox.ts` + `SandboxModule`, same shape as `worker.ts` (`NestFactory.createApplicationContext`, `DbLogger` with a new `LogSourceEnum.SANDBOX`).
- `server/package.json`: `start:sandbox`, `dev:sandbox` scripts, mirroring the worker's.
- `LabRunWorker` on the `lab-runs` queue, concurrency from `SANDBOX_CONCURRENCY` (default 2):
  1. load the run, resolve the lab config against platform caps (`resolveGraderConfig`)
  2. `isImagePending` → queue the build and delay, exactly like grading
  3. `prepareWorkspace` with the sample's paths
  4. `runGrader`, save the outcome on the `LabRun`
- Recovery on startup: runs left `running` with no job are marked errored (same as `recoverOrphanedSubmissions`).

### Client (container / presenter)

- Nav: "Playground" for teachers.
- `/teacher/playground` — `PlaygroundListView`: my labs, "New lab", "New from config".
- `/teacher/playground/[labId]` — container `page.tsx` + `useLab(labId)` hook; presenters in `components/playground/`:
  - **Left:** `GraderConfigFormView` reused as-is (it's already props-driven), plus build command, points, grader zip upload, image build pill (`ImageBuildStatusPill`).
  - **Right:** `LabSamplesView`: each sample with its latest result (status pill, score, time), Run / Run all buttons, add / edit / delete samples.
  - **Run detail** (drawer or `/teacher/playground/[labId]/runs/[runId]`): reuse `GradingRunDetailView` pieces: `RunLogViewer`, report, feedback preview, `RunActivity`, `RunDownloads`.
  - "Save as config" / "Update <config>" actions.
- Run progress by polling (same as grading timelines today) while any run is queued/running.
- `yarn openapi:generate` after the server endpoints land.

### Tests

- Unit: lab config validation (reuses config rules), `LabRunWorker` happy path / grader error / timeout / stale job / image pending, retention job, owner checks.
- E2e (via the npm scripts only, `.env.test`): create lab → upload grader + samples → run → result; another teacher gets 404; student gets 403.

---

## Phase 2 — Checkpoints and file browser (PR 4)

Goal: see exactly what the workspace looked like at each point, without a live container.

### Capture

- Two checkpoints per lab run: **Before grader** (after the workspace is laid out, i.e. after setup/build image + unzip) and **After grader** (after the command exits, also on failure/timeout if the container is still alive).
  - Setup and build output live in the image and are copied into `/workspace` during prepare, so "Before grader" shows them.
- Taken through `runGrader`'s `afterPrepare` / `afterRun` hooks: exec `tar -C /workspace -czf - .` as root and stream it to `lab-files/runs/<runId>/<checkpoint>.tar.gz`, capped at `MAX_CHECKPOINT_BYTES` (e.g. 50 MB; over the cap = truncated, flagged).
  - Has to be exec, not `docker cp`/`getArchive`/`docker commit`: those can't see tmpfs mounts.
- Labs only. Student runs don't take checkpoints.
- Deleted with the run by the retention job.

### API

| Method | Path | |
| --- | --- | --- |
| GET | `/labs/:id/runs/:runId/checkpoints` | which checkpoints exist, sizes, truncated flag |
| GET | `.../checkpoints/:name/tree` | file list: path, size, mode, hash (read from the tar with `tar-stream`) |
| GET | `.../checkpoints/:name/file?path=` | one file; text up to 1 MB inline, otherwise download |
| GET | `.../checkpoints/:name/download` | the whole tar.gz |
| GET | `.../diff?from=before&to=after` | added / removed / changed paths (by hash) |

### UI

A **Files** tab on the lab run: checkpoint switcher, tree with a "changed only" toggle, file viewer (monospace; text diff between checkpoints for changed files using the `diff` package client-side), download buttons.

---

## Phase 3 — Live shell (PR 5 sessions + transport, PR 6 UI)

### How it works for the teacher

On a lab sample: **Open shell**. The sandbox lays out the workspace exactly like a run, then stops before the grader. The teacher gets a terminal in `/workspace` and can:
- look around, edit files, run the grader command by hand
- click **Run grader**: runs the config's command through the normal path, shows the result and output, and stays open
- click **Reset workspace**: wipes `/workspace` and lays it out again
- **End session** (or leave it; it times out)

This covers "pause before / after the grader" without generic breakpoint machinery.

### Sessions

**`SandboxSession`** row: `owner`, `lab`, `sample`, `containerId`, `status` (starting / ready / ended), `startedAt`, `lastActivityAt`, `endedAt`, `endReason` (user / idle / max-age / error / server-restart), `configSnapshot`.

- Container from `GradingContainer.start` with a longer `sleep` (the hard cap) and a Docker label `stepladder.sandbox-session=<id>`.
- Same restrictions as a run: read-only root, tmpfs workspace, memory/pids/CPU limits, the config's network setting. (`apt install` fails, which is correct. The UI says why and points at the setup command.)
- Shell exec: `bash` (fallback `sh`), `Tty: true`, stdin attached, **user 1000:1000**, `WorkingDir=/workspace`, `HOME=/tmp`, `TERM=xterm-256color`. Resize via `exec.resize`. Up to 3 terminals per container.
- Limits (platform settings, admin-editable):
  - `sandboxShellEnabled` (kill switch, default on)
  - `maxSandboxSessions` platform-wide (e.g. 5) and 1 per teacher (opening a new one ends the old one)
  - idle timeout 15 min (no input), hard cap 60 min
- Reaper in the sandbox process, every 30 seconds: ends idle / over-age sessions, sessions whose container stopped, and live containers whose row the API already ended. At startup it ends every open row and removes every labeled container (a restart loses them).
- Platform log entries on session start and end. Keystrokes are not recorded.

### Transport

```
xterm.js ──wss──▶ API  /api/sandbox-sessions/:id/shell
                   1. verify access_token cookie (JWT), teacher role, session owner
                   2. check Origin is in CORS_ORIGIN (WebSockets skip CORS; this blocks cross-site hijacking)
                   3. open ws://SANDBOX_HOST:SANDBOX_PORT/sessions/:id/shell
                      with a ticket = HMAC(SANDBOX_SECRET, sessionId + userId + exp 30s)
                   4. pipe frames both ways
Sandbox ──────────  verifies the ticket, attaches to the exec stream
```

- Libraries: `ws` on both sides (the API's `SandboxShellProxy` handles the HTTP server's `upgrade` event itself, no Nest gateway), `@xterm/xterm` + `@xterm/addon-fit` (client, dynamically imported, no SSR).
- Frames: binary = terminal bytes both ways; text JSON = control: `{type:'resize',cols,rows}` from the browser, `{type:'exit'}` and `{type:'error',message}` back.
- The sandbox listens on an internal-only port (localhost / private network), never published.
- An open socket outlives the access token's expiry; the hard cap bounds it. Ending the session closes all sockets.
- Session lifecycle (open / run grader / reset / end) is plain REST on the API (`/api/labs/:id/session`, `/api/sandbox-sessions/:id/...`), which forwards to the sandbox's internal port with a ticket in `x-sandbox-ticket`.
- Env: `SANDBOX_HOST` (default `127.0.0.1`) and `SANDBOX_PORT` (default `4300`) on both processes; `SANDBOX_SECRET` optional (a key derived from `JWT_SECRET` otherwise, so both processes need the same one).

### Live grader output

Lab runs (queued or from a shell's Run grader) stream the grader's stdout and stderr while it runs:
- The process running it (`LiveOutputPublisher`) appends batches every 150ms to a Redis stream per run (`<queue prefix>:lab-run-output:<runId>`), up to 256 KB per stream like the saved output, then a `done` entry. The stream expires 10 minutes after the run (6 hours if the run never finishes).
- `GET /api/labs/:id/runs/:runId/output/stream` sends it as server-sent events: everything so far, then new entries, until `done`.
- The run page shows it in the stdout/stderr tabs (marked Live, following the bottom), then switches to the saved output.
- Student grading runs don't stream yet; the same pieces would work for teacher/TA submission views.

### UI

- Shell panel on the lab page: terminal tabs, Run grader / Reset / End, time left, idle warning.
- Presenters `LabShellPanel` (sample picker, Run grader / Reset / End shell, time left, terminal tabs) and `ShellTerminalView` (xterm, given a `ShellConnection` through props); the container hook `useLabShell` owns the session and the WebSockets (presenters never talk to the API). Admins switch shells on or off and set how many run at once in the platform limits.
- Check light + dark themes (terminal colors from the theme tokens).

### Tests

- Ticket signing/verification, origin check, owner check, limits (per-teacher, platform cap, kill switch), reaper decisions (pure functions, unit-tested), session lifecycle with a stubbed Docker.
- One e2e that opens a session, sends `echo hi`, reads it back, ends it (needs Docker; mark like the seed-record tests).

---

## Phase 4 — Tabbed lab page and shell steps

The lab page has three tabs (`?tab=config|shell|runner`); all stay mounted, so terminals and unsaved settings survive switching.

- **Config:** the settings form, the grader zip, and "Use it on a step". Saving (or uploading a grader) while a shell is open on other settings shows a snackbar with **Restart shell**.
- **Shell:** pick a sample and the step to start at, then move between steps:
  | Step | Container |
  |---|---|
  | After setup | A fresh container from the setup image (`/`). Its build log is a click away. |
  | After build | A fresh container from the grader image (`/opt/stepladder/grader`), with its build log. |
  | Workspace laid out | The top image with `/workspace` laid out, in place when the container already runs that image. |
  | After run | The grader has run in the workspace (recorded as a lab run, with **Run details**). |
  Setup and build are image layers, so moving to them recreates the container and its terminals reconnect. **Reset step** starts the current step over. Steps the settings don't use are marked "Not used". `POST /api/sandbox-sessions/:id/stage {stage}` moves (RUN runs the grader); the session is CHANGING until it's there. `GET .../image-logs` gives the setup and build logs. A session copies its grader zip when it starts, so uploading a new one doesn't break it.
- **Runner:** samples on the left (run, add, delete, pick one), the chosen run on the right: result, live output, feedback, workspace files. Earlier runs of the sample are in a dropdown; `?run=` keeps the pick, and old `/runs/:id` links redirect there.
- **Settings in use:** labs report `activeConfig` (the saved settings as a run would use them) and `graderFileName`; runs and sessions carry their snapshot and grader. Runs and shells show "On the lab's current settings" or "On older settings", with every setting side by side (changed rows marked) and **Run again on latest** / **Restart on latest**.

## Security summary

| Risk | Mitigation |
| --- | --- |
| Shell escapes the container | uid 1000, no capabilities for the shell, `no-new-privileges`, read-only root, pids/memory limits; same as graded runs |
| Docker socket exposed to the internet | Only the worker and sandbox processes hold it; sandbox port is internal; API only proxies bytes |
| Cross-site WebSocket hijacking | Origin allowlist + cookie auth on upgrade |
| Someone else's session | Owner check on API; HMAC ticket bound to session + user on the sandbox |
| Forgotten containers eating the host | idle + hard timeouts, `sleep` self-destruct, label-based reaper, platform cap |
| Crypto mining / abuse via network | Session follows the config's network setting; platform cap; admin kill switch; session logging |
| Lab runs starving student grading | Separate process and queue |

## PR order

1. Phase 0 refactor (`runGrader`, `prepareWorkspace` by paths)
2. Labs backend + sandbox process
3. Labs UI
4. Checkpoints + file browser
5. Shell sessions + transport (server)
6. Shell UI

Each PR branches from `origin/main` after the previous one merges.

## Later / not now

- Checkpoints on real student runs (staff debugging)
- Sharing labs between teachers, or a lab per course
- Recording shell sessions
- Turning samples into regression tests on step configs
- Removing `desktop/` and closing PR #42 once this lands
