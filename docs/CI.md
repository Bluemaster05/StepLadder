# CI

GitHub Actions checks every pull request and every push to `develop` or `main`. The workflow is
[.github/workflows/ci.yml](../.github/workflows/ci.yml).

## What has to pass

| Check | Fails when | Run it locally |
|---|---|---|
| **Server checks** | A new lint error, unformatted code, a type error, or the API, worker or sandbox doesn't build | In `server/`: `yarn lint:check`, `yarn format:check`, `yarn typecheck`, `yarn build` |
| **Server tests** | A unit or e2e test fails, or coverage drops below the thresholds in `server/vitest.config.all.mts` | In `server/`: `docker compose up -d`, then `yarn test:all` |
| **Migrations and API types** | An entity changed without a migration, the migrations don't run on an empty database or build a different schema, the small seed fails, or `schema.d.ts` is out of date | In `server/`: `yarn mikro-orm migration:check`. In `client/`, with the server running: `yarn openapi:generate`, then commit any change |
| **Client checks** | A new lint error, a type error, a failing test, or the production build fails | In `client/`: `yarn lint`, `yarn typecheck`, `yarn test:run`, `yarn build` |
| **Grader images** | A test grader can't run in one of the approved Docker images, a hostile submission got at its grader, a `submission` import or sample grader broke, or the compiled imports don't match their source. Only runs when the grader image, container, import or sample code changes, since it builds every image; start it by hand from the Actions tab | In `server/`, with Docker running: `GRADER_IMAGE_SMOKE=1 yarn test:run docker.spec`, then `yarn imports:build --check` |
| **Graders with Docker** (same changes as Grader images) | A grader with "Allow Docker" can't run beside its submission, or the submission got at it | On a Linux machine with [Sysbox](Deployment.md), in `server/`: `GRADER_SYSBOX_SMOKE=1 GRADER_DOCKER_ENABLED=true yarn test:run dockerGraders.docker.spec` |
| **Docker install** (only when the images, `deploy/` or dependencies change) | The images don't build, or a fresh install doesn't start, serve pages, create an admin or back up | On a Linux machine or VM: the steps in [Deployment.md](Deployment.md) |
| **Secret scan** | A password, token or key is anywhere in the branch's git history | |

Every check also fails if `yarn.lock` doesn't match `package.json`; run `yarn install` and
commit the lockfile. Lint warnings don't fail.

## Fixing common failures

- **Formatting:** run `yarn format` in `server/`.
- **Lint:** fix the error. `eslint-suppressions.json` in each project is empty and should stay
  that way. If a branch from before the cleanup brings entries back, fix those errors and run
  `yarn lint:prune`. Server tests may use `any` values freely (the `no-unsafe-*` rules are off).
- **Coverage:** add tests for the new code. It must stay at 80% or above (75%
  for branches). Don't lower the thresholds.
- **Secret scan:** if it is real, replace the secret first, since it is still in the history.
  If it is a false positive, add the fingerprint it prints to `.gitleaksignore`.

## What doesn't block a merge

- **Vulnerable dependencies:** listed in the summary of each CI run, under the Secret scan job.
  Dependabot opens one grouped update PR a month ([dependabot.yml](../.github/dependabot.yml)).
- **CodeQL:** skipped while the repo is private, because code scanning is only free on public
  repos. It starts by itself once the repo is public.
