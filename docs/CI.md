# CI

GitHub Actions checks every pull request and every push to `main`. The workflow is
[.github/workflows/ci.yml](../.github/workflows/ci.yml).

## What has to pass

| Check | Fails when | Run it locally |
|---|---|---|
| **Server checks** | A new lint error, unformatted code, a type error, or the API, worker or sandbox doesn't build | In `server/`: `yarn lint:check`, `yarn format:check`, `yarn typecheck`, `yarn build` |
| **Server tests** | A unit or e2e test fails, or coverage drops below the thresholds in `server/vitest.config.all.mts` | In `server/`: `docker compose up -d`, then `yarn test:all` |
| **Migrations and API types** | An entity changed without a migration, the migrations don't run on an empty database or build a different schema, the small seed fails, or `schema.d.ts` is out of date | In `server/`: `yarn mikro-orm migration:check`. In `client/`, with the server running: `yarn openapi:generate`, then commit any change |
| **Client checks** | A new lint error, a type error, or the production build fails | In `client/`: `yarn lint`, `yarn typecheck`, `yarn build` |
| **Docker install** (only when the images, `deploy/` or dependencies change) | The images don't build, or a fresh install doesn't start, serve pages, create an admin or back up | On a Linux machine or VM: the steps in [Deployment.md](Deployment.md) |
| **Secret scan** | A password, token or key is anywhere in the branch's git history | |

Every check also fails if `yarn.lock` doesn't match `package.json`; run `yarn install` and
commit the lockfile. Lint warnings don't fail.

## Fixing common failures

- **Formatting:** run `yarn format` in `server/`.
- **Lint:** the errors that existed when CI was added are listed in `eslint-suppressions.json`
  in each project, as a count per file and rule. Going over a file's count fails and shows all
  of that file's errors for the rule, old ones included. Fix the new one instead of raising the
  count. After fixing old ones, run `yarn lint:prune` to lower the counts.
- **Coverage:** add tests for the new code. The goal is 80% (75% for branches); raise the
  thresholds as coverage grows.
- **Secret scan:** if it is real, replace the secret first, since it is still in the history.
  If it is a false positive, add the fingerprint it prints to `.gitleaksignore`.

## What doesn't block a merge

- **Vulnerable dependencies:** listed in the summary of each CI run, under the Secret scan job.
  Dependabot opens one grouped update PR a month ([dependabot.yml](../.github/dependabot.yml)).
- **CodeQL:** skipped while the repo is private, because code scanning is only free on public
  repos. It starts by itself once the repo is public.
