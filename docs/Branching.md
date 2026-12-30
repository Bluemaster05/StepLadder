# Branches and releases

| Branch | What it holds | How it changes |
|---|---|---|
| `develop` (default) | Finished work for the next release | Pull request with passing [CI](CI.md). No approval needed |
| `main` | Released versions only | Pull request from `develop` with passing CI and 1 approval, merged with a merge commit |
| Anything else | One piece of work | Branch from `develop`, deleted when its pull request merges |

GitHub enforces the approvals and CI with two rulesets (Settings > Rules > Rulesets), and nobody can
bypass them, admins included. GitHub doesn't let you approve your own pull request, so a release
always involves two people: whoever opens it and a reviewer with write access.

## Daily work

```bash
git fetch origin
git switch -c feature/my-change --no-track origin/develop
# commit, then
git push -u origin feature/my-change
gh pr create --base develop
```

## Releasing

1. In a pull request into `develop`, set the new version in `VERSION` and `client/package.json`.
2. Open the release: `gh pr create --base main --head develop --title "Release 0.3.0"`.
3. Someone other than its author approves it. Anything merged into `develop` before the release is
   merged becomes part of it, so hold other merges or have the new commits looked at too.
4. Merge it with a merge commit. Squash and rebase are turned off for `main`, because they would
   make the two branches drift apart. `develop` is protected, so it isn't deleted.
5. Tag `main` and publish the notes: `gh release create 0.3.0 --target main`. Servers update to
   tags: see [Deployment.md](Deployment.md#updating).

## Hotfixes

For a fix that can't wait for the next release, branch from `origin/main` and open a pull request
into `main`. It needs the same approval. After it merges, open a pull request that merges `main` back into
`develop`, so the next release keeps the fix.

## Cleaning up

Merged branches delete themselves on GitHub. `git fetch --prune` clears your copies of them. Delete
the branch yourself when you close a pull request without merging it: GitHub can still restore it
from the pull request page.
