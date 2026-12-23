# Docker deployment

Status: phases 1 to 3 are built (2026-12-23). [Deployment.md](../Deployment.md) is the guide to
using it; this file records why it's built this way. Left to do: Sysbox and a reboot on a real server
(phase 4), and prebuilt images (phase 5). Line references are to `main` @ `88cde6d`.

Changed while building: job folders are cleaned up by age, so one process never deletes another's
folder; the migration step also adds missing reference rows; and `restore.sh` handles moving the
existing server over.

## Goal

Run the whole app on one Linux host with Docker Compose: a repeatable first install, and updates
that are one command. Only the reverse proxy is reachable from outside. Student and grader code
never shares a network with the app.

Not in scope: running on several hosts, zero-downtime updates, or moving grading to its own VM
(see [Later](#later)).

## Design

```
                 :80/:443
                    │
 network: edge   ┌──▼───┐      ┌────────┐
                 │ caddy├─────►│ client │  Next.js :3000
                 └──┬───┘      └────────┘
                    │ /api/*
                 ┌──▼───┐  outbound SMTP only through edge
                 │ api  │  Nest :4000
 ────────────────┴──┬───┴─────────────────────────────────────
 network: backend   │   (internal: true, no route out)
   ┌──────────┬─────┴─────┬──────────────┬───────────┐
   │ postgres │   redis   │    worker    │  sandbox  │
   └──────────┴───────────┴──────┬───────┴─────┬─────┘
                                 └─ docker.sock ┘
                                        │
 host Docker's default bridge / none    ▼
   grading runs, playground shells, grader image builds (sibling containers)
```

| Service | Image | Networks | Docker socket | Published ports |
| --- | --- | --- | --- | --- |
| `caddy` | `caddy:2` | edge | no | 80, 443 |
| `client` | `stepladder-client` | edge | no | none |
| `api` | `stepladder-server` | edge, backend | **no** | none |
| `migrate` (one-shot) | `stepladder-server` | backend | no | none |
| `worker` | `stepladder-server` | backend | yes | none |
| `sandbox` | `stepladder-server` | backend | yes | none |
| `postgres` | `postgres:17` | backend | no | none |
| `redis` | `redis:7`, password, append-only file on a volume | backend | no | none |

Decisions:

- **One server image, four commands:** `main`, `worker`, `sandbox` and the migration run.
- **Storage is a host folder mounted at the same path inside:** `/srv/stepladder/storage` on both
  sides. The worker passes file paths to the host's Docker, so they must mean the same thing in
  both places.
- **App containers run as uid 1000**, not root. The worker and sandbox also get the host's
  `docker` group id through `group_add`.
- **Production compose file is separate** (`deploy/compose.yaml`). `server/docker-compose.yml`
  stays as it is for development.
- **Images are built on the server first, and pulled from GHCR later** (phase 5). Compose names
  both `build:` and `image:`, so switching changes only the update script.

### What this does and doesn't protect

- A compromised `api` or `client` has no Docker access and can't reach the host's Docker.
- A compromised `worker` or `sandbox` **is root on the host**, because the socket allows it. That is
  equally true when they run directly on the host. Neither is reachable from outside.
- Grading code can't reach Postgres, Redis or the sandbox port: different networks, no published ports.
- Grading code and the app still share a kernel, a disk and a Docker daemon.

## Phase 1: make the server container-ready

All of these keep today's behaviour in development.

1. **Job folders under storage.** Three places put files the grading container mounts in
   `os.tmpdir()`, which the host's Docker can't see from inside a container:
   `submissions/prepareWorkspace.ts:13`, `sandbox/labRunner.ts:103`,
   `sandbox/session-manager.service.ts:196`. Add `getJobTempDir()` (`STORAGE_DIR/job-tmp`) to
   `common/functions/storagePaths.ts` and use it in all three. Nothing empties that folder on
   reboot the way `/tmp` is, so the worker and sandbox each delete their own leftovers on start.
   Image build contexts can stay in `/tmp`: they are streamed to Docker, not mounted.
2. **Separate bind address for the sandbox.** `SANDBOX_HOST` is both where the API connects and
   where the sandbox listens (`labs/sandboxTicket.ts`, `sandbox/sandbox-server.service.ts`). Add
   `SANDBOX_BIND_HOST`, defaulting to `SANDBOX_HOST`, then `127.0.0.1`.
3. **Redis password.** Optional `REDIS_PASSWORD` in `submissions/redisConnection.ts`. Every client
   already goes through `getRedisConnection()`.
4. **Trust the proxy.** `req.ip` in `logging/requestLogging.middleware.ts:158` would log Caddy's
   address for everyone. Add an optional `TRUST_PROXY` setting in `main.ts`.
5. **Shut the API down cleanly.** `worker.ts` and `sandbox.ts` call `enableShutdownHooks()`;
   `main.ts` doesn't, so `JobRunner.beforeApplicationShutdown` and the email worker's cleanup never
   run on `docker stop`. Add it.
6. **Seeder paths.** `mikro-orm.config.ts` sets migration paths but no seeder path. Without a `src`
   folder, MikroORM would look in `./seeders` and find nothing. Add
   `seeder: { path: 'dist/src/seeders', pathTs: 'src/seeders' }`.

Tests: unit tests for 1 to 4, plus the existing suite.

## Phase 2: images

- **`server/Dockerfile`**, multi-stage on Debian `node:24-slim`: install, `yarn build`, then a
  runtime stage with production dependencies, `dist/`, and `agent-docs/` (read from the working
  directory by `agent-access/agentDocs.ts`). Starts `node` directly so it receives SIGTERM.
- **Migrations without TypeScript.** `package.json` has `preferTs: true` and `ts-node` is a dev
  dependency, so the image sets `MIKRO_ORM_CLI_PREFER_TS=false`,
  `MIKRO_ORM_CLI_CONFIG=./dist/src/mikro-orm.config.js` and
  `MIKRO_ORM_MIGRATIONS_SNAPSHOT_ON_MIGRATE=false` (a migration otherwise tries to rewrite the
  snapshot file). `mikro-orm debug` already loads the compiled config this way.
- **`client/Dockerfile`**: `output: "standalone"` in `next.config.ts`,
  `NEXT_PUBLIC_API_URL=""` at build time so the same image works on any domain. The build context
  is the repo root because `next.config.ts` reads `../VERSION` and the build reads
  `server/agent-docs/` to write `/llms.txt`. That file needs full links, so pass the site's public
  URL as a `SITE_URL` build arg from `deploy/.env`; the build fails without it. This ties the
  image's `/llms.txt` (nothing else) to one site.
- **Root `.dockerignore`**: `.env*`, `node_modules`, `storage*`, `.git`, `.claude`, `dist*`, `.next`,
  `docs`. Without it, secrets and student uploads would be copied into images.

Check: both images build, contain no `.env`, and the server image runs `migration:up`,
`seeder:run` and `create-admin` against an empty database.

## Phase 3: compose, proxy and scripts

New `deploy/` folder:

- **`compose.yaml`**: the services above. `migrate` runs `migration:up`; `api`, `worker` and
  `sandbox` wait for it to succeed. Healthchecks: `/api/health`, `pg_isready`, `redis-cli ping`.
  `restart: unless-stopped`, `init: true`, log rotation, and memory reservations for Postgres and
  the API. `stop_grace_period` is 10 minutes for the worker, because Docker's default of 10
  seconds would kill a run in progress (BullMQ retries it, but the student waits longer).
- **`Caddyfile`**: `/api/*` to `api:4000`, everything else to `client:3000`. WebSockets for
  playground shells work without extra settings.
- **`.env.example`**: site address, database and Redis passwords, `JWT_SECRET`, `CSRF_SECRET`,
  `DOCKER_GID`, public URLs, `GRADER_DOCKER_ENABLED`, image version. `NODE_ENV=production` is set in
  the image, not here.
- **`install.sh`**: creates the folders and their ownership, generates secrets, fills in
  `DOCKER_GID`. Never overwrites an existing `.env`.
- **`update.sh <version>`**: checks disk space, backs up, checks out the tag, builds, runs
  `docker compose up -d`, waits for health, and prints how to go back if it fails.
- **`backup.sh`** and **`restore.sh`**: `pg_dump` plus an archive of storage, leaving out
  `docker-images` and `job-tmp`, which can be recreated.

### HTTPS

`NODE_ENV=production` marks the login cookies `Secure`, so browsers drop them over plain HTTP and
nobody can sign in. The site needs one of:

| Situation | Caddy setting |
| --- | --- |
| Public domain, ports 80/443 reachable from the internet | Automatic certificate |
| School-only hostname | Certificate files from IT |
| IP address only | Caddy's own certificate (`tls internal`); browsers warn until its CA is trusted |

### Firewall for grading containers

Runs with full network access, and every image build, use Docker's default bridge. Two rule sets,
installed as a small systemd unit so they survive a reboot:

- **`DOCKER-USER`** (traffic passing through the host), from `docker0`: allow DNS and established
  connections, then drop private ranges and `169.254.0.0/16` (cloud metadata).
- **`INPUT`** (traffic to the host itself), from `docker0`: allow DNS, drop the rest. `DOCKER-USER`
  doesn't see this traffic, so without this a grader could reach SSH on the host.

If graders need a package mirror on the school network, it gets an explicit allow rule.

## Phase 4: prove it on a clean Linux VM

Docker Desktop hides path, group and firewall problems, so this has to be a real Linux host.

- [ ] Fresh install from the written steps only
- [ ] Sign up, sign in, refresh, sign out over HTTPS
- [ ] Zip, single-file and text submissions grade
- [ ] A setup image and a build-command image build
- [ ] Playground run, and a shell (WebSocket through Caddy)
- [ ] `allowDocker` run with Sysbox
- [ ] MCP works at the public URL; a test email sends
- [ ] From a full-network run: Postgres, Redis, the sandbox port, host SSH and `169.254.169.254` are
      all unreachable, and the public internet is reachable
- [ ] `docker.sock` exists only in `worker` and `sandbox`
- [ ] Update during a grading run: the run finishes or is retried, never lost
- [ ] Reboot: everything comes back
- [ ] Backup, wipe, restore

Known limit: the Storage page won't say whether Docker shares a drive with uploads, because that
check compares hostnames. Disk totals still work through the existing `df` fallback.

## Phase 5: prebuilt images

After the CI workflows land: a release tag builds both images in GitHub Actions and pushes them to
GHCR, and `update.sh` pulls instead of building. The repo is private, so the server needs a
read-only package token. Going back to an old version becomes a pull instead of a rebuild.

## Moving the existing server over

1. Rehearse on the VM with a copy of the real data.
2. Announce downtime, let the queue empty, stop the API, worker and sandbox.
3. `pg_dump` the old database and copy `server/storage` to `/srv/stepladder/storage` (uid 1000).
4. Reuse the old **`JWT_SECRET`**. The saved SMTP password is encrypted with a key made from it.
5. Restore into the new Postgres, start the stack, run the phase 4 checks.
6. Keep the old install and its `pgdata` volume, stopped, for two weeks.

## Rolling back an update

Migrations don't run backwards automatically. If the new version only added tables or columns, run
the old version again. Otherwise restore the backup `update.sh` took, which loses anything
submitted since.

## Later

If the site grows or outside users get accounts, move `worker`, `sandbox` and grading's Docker to
their own VM. The images don't change; Postgres, Redis and storage would need to be reachable over
a private network.

## Decisions

1. **Address and certificate:** an IP address for now (`TLS_MODE=internal`), a school domain later.
2. **Docker inside grading runs:** used on this server, so Sysbox goes on before the app.
