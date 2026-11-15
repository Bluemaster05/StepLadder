# Grader setup images

Status: implemented 2026-11-10 (uncommitted, awaiting review), with the proposed answers to the
open questions. Based on `main` @ `3573de4` (after the UI redesign and admin dashboard, PR #36).
Branch `feature/grader-setup-images`. Migration `Migration20261110211957`.

### What changed from the draft while building it

- **The build command is on the step, not the config** (decided after the first pass). The setup
  command stays on the config as shared environment; each step's build command runs against its
  own grader zip. It's hidden from step responses (students get steps too); teachers read it
  from `GET /grader-image-builds/steps/:id`. A run's `configSnapshot.buildCommand` records the
  step's command it was built with.
- **Build limits** are platform settings admins edit on the Grader configs page; the admin
  dashboard's Platform settings card shows them.

- **A setup command alone doesn't bake the grader in.** The run uses the setup image and still
  unpacks the zip per run. Only a build command makes a grader image (so setup-only configs
  don't need a build per zip).
- **Builds are shared by tag, not owned by a config or step.** `GraderImageBuild` has no config
  or step foreign keys; the API works out each config's and step's tags (`planImages`) and looks
  rows up by tag. Steps or configs with the same inputs share one image.
- **Tags:** `stepladder-setup:<sha16>` and `stepladder-build:<sha16>`. The grader image's hash
  leaves out the grader folder name (files are copied there at run time), so changing
  `graderDir` doesn't rebuild.
- **Who can read a build log:** admins, plus teachers whose own configs or steps use the tag now,
  or whose courses have a run that used it (so a replaced build linked from an old run still
  opens).
- **Seed data:** a `ds-stack-pytest` grader and a "Python + pytest (setup image)" config for
  `dakota`, not attached to a recorded step (recording runs through the image builder would
  need `seed:record` changes). `yarn seed:zips` exports the zip to try it by hand.
- **The seed's setup uses pip, not apt:** Debian bullseye's security archive now 404s some
  packages, so `apt-get install python3-pytest` fails in the base image.

## Goal

A teacher's grader can need a runtime (Python packages, .NET, a JDK, gcc…) or a build step
(`npm ci`, `dotnet build`, compiling test harnesses). Today the only place to do that is the
grader command, which runs on **every** submission, and with the default "no network" it
can't download anything at all.

Let a grader config declare setup that runs **once**, gets baked into a Docker image, and is
reused by every grading run until its inputs change: the same way the platform image
(`node:20-bullseye` + strace) is built once and found by tag afterwards.

## How it works today (what this builds on)

- `GraderConfig` (reusable, owned by a teacher) says image, limits, network, paths, command.
  A step points at a config (or the app default) and owns its grader zip
  (`Step.gradingFileName`, `storage/gradingfiles/<stepId>_<ts>.zip`).
- `graderImages.ts`: `platformImageFor(image)` → tag `stepladder-grader-<name>:<sha12>`;
  `ensurePlatformImage` inspects the tag, builds on 404, dedupes concurrent builds in a `Map`.
  The worker warms it on start (`warmGraderImages`).
- `GradingWorker` (BullMQ queue `grading`, `concurrency: 1`, in the separate worker process,
  the only process with the Docker socket): resolve config → `prepareWorkspace` →
  `GradingContainer.start` (read-only rootfs, tmpfs `/workspace` + `/tmp` sized to `memoryMb`,
  network `none` unless FULL) → `prepare()` unzips both zips inside the container with
  `PREPARE_SCRIPT` → `run()` as uid 1000 → read output → remove.
- `GradingRun` stores `image` (the public name) and `configSnapshot` (`ResolvedGraderConfig`).
- Platform jobs (`src/jobs`) run in the **API** process on a schedule; the API has no Docker
  socket.

## Decisions (proposed: confirm before starting)

| Question | Proposal |
| --- | --- |
| Where setup lives | Two new optional fields on `GraderConfig`: `setupCommand` (environment) and `buildCommand` (per grader zip). A config with neither behaves exactly as today. |
| `setupCommand` | Runs once per (platform image, setupCommand). As **root**, with network, no grader files present. For `apt-get install`, runtimes, global tools. |
| `buildCommand` | Runs once per (setup image, grader zip contents, buildCommand, graderDir, unwrapSingleFolder). As **`node` (uid 1000)**, with network, in the unpacked grader folder. For `npm ci`, `pip install --target`, `dotnet build`, `javac`. |
| Image layering | `platform image` → **env image** `stepladder-env:<sha12>` (FROM platform + RUN setup) → **grader image** `stepladder-grader-build:<sha12>` (FROM env + unpacked zip at `/opt/stepladder/grader` + RUN build). Separate tags so editing the zip doesn't redo the slow setup, and steps sharing a config share the env image. |
| Tag inputs | sha256 over the parent tag + the command text + (grader image only) the zip's sha256 + graderDir + unwrapSingleFolder + a `BUILD_RECIPE_VERSION` constant. Zip content hash, not file name, so identical zips (copied assignments) share an image. |
| Unzipping in the build | The zip is unpacked **inside the build** with the existing `PREPARE_SCRIPT` extraction (same entry/size limits), never on the host. |
| Grader files at run time | Copied from `/opt/stepladder/grader` into `/workspace/<graderDir>` by the prepare step, replacing the unzip. Keeps today's layout and `run.sh` paths. Counts against the memory-sized tmpfs, as the unzip does today. (Later option: link instead of copy for very large dependency folders.) |
| When builds happen | Ahead of time, on a new BullMQ queue `grader-images` worked in the worker process: after a config's setup/build fields change, after a step's zip is uploaded, after a step switches config, and on worker start for anything missing. Teacher sees failures before students submit. |
| Builds and grading in parallel | Separate queue + separate BullMQ `Worker` (concurrency 1), so a 10-minute build doesn't stall grading. Both share the in-process build `Map`, so a run that needs an image being built waits for that build instead of starting a second one. |
| Run finds image missing | Builds it on demand (as today). If the latest build for that exact tag **FAILED**, don't retry per submission: fail the run with "This step's grader setup failed; your teacher has been notified" and phase `SETUP`. Teacher fixes it and uses the existing re-run scopes. |
| Build limits | New `PlatformSettings` caps: `maxBuildSeconds` (default 900), `maxBuildMemoryMb` (default 2048), `maxImageMb` (default 4096). Passed to `docker.buildImage` (`memory`, `memswap`, `cpushares`); timeout aborts the build stream; image `Size` checked after build and the tag removed if over. |
| Who can use it | Any teacher on their own configs; admins on the app default. No extra approval in v1. |
| Build log | Captured from the build stream (capped 256 KB, same `CappedOutput`), stored on the build row. Visible to the config owner, course teachers/TAs of steps using it, and admins. |
| Multiple worker hosts | Out of scope. Image store is per host; a `READY` row means "built on the worker". The worker still inspects the tag and rebuilds if it's gone. |

## Pieces

### 1. Build pipeline (server, worker): useful on its own

- `GraderConfig.setupCommand`, `GraderConfig.buildCommand` (text, nullable) + DTOs,
  `ResolvedGraderConfig` (so they land in `configSnapshot`), validation (length cap; reject
  only-whitespace → null).
- `Step.gradingFileSha256` (text, nullable): set on upload in `StepsGradingStorageService.saveFile`;
  filled lazily by the worker when null (no backfill script).
- New entity `GraderImageBuild`: `id`, `tag` (unique), `kind` (`ENV | GRADER`), `parentTag`,
  `status` (`QUEUED | BUILDING | READY | FAILED`), `log`, `logTruncated`, `error`, `sizeBytes`,
  `queuedAt`, `startedAt`, `finishedAt`, `lastUsedAt`, `config` (nullable FK), `step`
  (nullable FK, GRADER only), `requestedBy` (nullable). Migration via `yarn mikro-orm migration:create`.
- `graderImages.ts`: generalize `PlatformImage` to `ImageRecipe { tag, dockerfile, contextFiles }`
  and `ensurePlatformImage` to `ensureImage(docker, recipe, limits)`. Add `envImageFor(config)`
  and `graderImageFor(config, step, zipSha)`; the platform image stays the base of both.
  - Env Dockerfile: `FROM <platform tag>` / `RUN <setupCommand>` (via `bash -lc`, as root).
  - Grader Dockerfile: `FROM <env tag or platform tag>` / `COPY grader.zip extract.py` /
    `RUN python3 extract.py …` / `USER node` / `WORKDIR /opt/stepladder/grader` /
    `RUN <buildCommand>` / `USER root` / remove the zip.
- `GraderImageBuildService` (worker): runs a build, streams the log, applies limits, records
  status/size, removes an oversize tag.
- Queue `grader-images` (`GraderImageQueueService` in the API, `GraderImageWorker` in
  `GradingWorkerModule`). Job data: `{ buildId }`.
- `GradingWorker`: pick the image via `imageForRun(config, step)`: grader image if the config
  has setup/build, else the platform image as today. `GradingContainer.start` takes the tag;
  skips the grader zip mount when the image contains the grader. `prepareScriptArgs` gets
  `graderFrom: '/opt/stepladder/grader'` instead of `graderZip`; `PREPARE_SCRIPT` copies
  instead of extracting.
- New `GradingRunPhaseEnum.SETUP`. `GradingRun.imageTag` (actual tag) and `GradingRun.imageBuild`
  (FK) alongside the existing `image`. Update `lastUsedAt` on the build.

### 2. Triggers and API

- Enqueue builds from `GraderConfigsService.update` (setup/build changed → env build + a grader
  build per step using the config that has a zip), `StepsService.update` (new zip or config
  change), worker start (anything referenced and missing).
- `GET /grader-configs/:id/builds`: env build + latest grader build per using step.
- `GET /grader-image-builds/:id`: one build with its log.
- `POST /grader-configs/:id/rebuild`: re-queue the env build and all its grader builds (for
  `apt-get` drift or a failed build the teacher wants retried without editing).
- Step DTO gains `graderBuild: { id, status, finishedAt } | null`.
- Run detail DTO gains `imageTag`, `imageBuildId`.
- Authorization like grading runs and configs today: config owner, course teacher/TAs for a step's
  build, admins for everything. Students get nothing new.
- Run `yarn openapi:generate` in `client` afterwards.

### 3. UI (follows the redesigned pages; container/presenter)

- `GraderConfigFormView`: new **Setup** panel between *Environment* and *Files*, same
  `panel` / `fieldGrid` / `TextField` styles, two mono textareas:
  - *Setup command (optional)*: "Runs once when the image is built, as root, with internet.
    Install runtimes and tools here."
  - *Build command (optional)*: "Runs once per grader zip, in your grader folder, with internet.
    Install dependencies or compile here."
  - Callout when either is set: grading runs still have the network access chosen above.
- Aside: **Image** panel under *Used by*: env status and per-step status using the existing
  status pill (no new bar styles), link to the log, *Rebuild* button. Data loaded in
  `teacher/grader-configs/[configId]/page.tsx`, passed as props.
- Build log page `teacher/grader-configs/[configId]/builds/[buildId]`: reuse the log/`pre`
  presentation from `GradingRunDetailView`.
- `StepEditForm`: small status next to `GraderConfigSelect` ("Grader image ready / building /
  setup failed · view log").
- `GradingRunDetailView` Environment block: show the built tag and link to its build; show
  `SETUP` phase label.
- Check light and dark.

### 4. Cleanup, seed data, docs

- Platform job `pruneGraderImages` (API, `src/jobs/definitions`): marks builds not referenced by any
  current config/step and unused for N days (default 14), then enqueues a `prune` job on
  `grader-images`; the worker removes those tags. Never removes the platform image or a tag in use.
- Seed: one grader in `server/seed-data/graders` that needs setup (Python + `pytest` via
  `setupCommand`, tests vendored via `buildCommand`), its config, and a step; `yarn seed:record`;
  update `docs/SeedData.md`.
- README: list `yarn start:worker:dev` in local setup (missing today); note the worker host needs
  outbound internet for builds.

## Known limits

- Build containers aren't held to the grading sandbox (`CapDrop`, `PidsLimit`, read-only rootfs);
  they're ordinary Docker builds with network. Teachers are trusted with that; students never
  reach a build.
- `apt-get`/`pip` without pinned versions can drift; the image only changes when the teacher edits
  the commands or clicks Rebuild.
- Large prebuilt grader folders are still copied into the memory-sized workspace on each run.
- One worker host only (image store isn't shared).
- Need to verify with a spike: dockerode's `buildImage` (legacy builder) cancels when the request
  is aborted, and honors `memory`/`networkmode`; otherwise use BuildKit (`version: '2'`).

## Tests

- Unit: tag hashing (each input changes the tag, unrelated config fields don't), generated
  Dockerfiles, `ensureImage` dedup/limits/oversize removal, build status transitions,
  `imageForRun` choice, prepare args/copy path, `SETUP` failure path, prune selection.
- e2e (`yarn test:e2e:run`, never plain vitest): config fields round-trip, build rows queued on
  config save / zip upload / config switch, rebuild, endpoint access (owner, course teacher, TA,
  student, other teacher, admin), run detail fields.
- Docker smoke script: a setup that installs a package and a build that compiles, then two runs
  that don't redo setup, network still `none` at run time, and a failing setup that fails the run
  with `SETUP` without retrying the build.

## Open questions (went with the proposals: build command on the config, copy per run, 900 s / 2 GB / 4 GB caps, no admin switch, base images later)

1. `buildCommand` on the config (proposed) or on the step? Config keeps "how the grader is set
   up" in one place; per-step would let one config serve graders with different builds.
2. Copy grader files into the workspace each run (proposed, compatible) or link read-only to
   `/opt/stepladder/grader` (faster, but graders that write into their own folder break)?
3. Default build caps (900 s, 2 GB, 4 GB image) OK?
4. Should admins be able to turn setup commands off platform-wide (a `PlatformSettings` switch)?
5. Add more approved base images (e.g. `python:3.12`, .NET SDK) as a separate, smaller change
   for the common runtimes?
