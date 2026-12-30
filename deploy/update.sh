#!/usr/bin/env bash
# Moves the app to another version: a release (0.1.5), a branch or a commit. Going back to an
# older version works the same way, but doesn't undo its migrations (see docs/Deployment.md).
#
#   sudo ./update.sh 0.1.5
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh

wait_healthy() {
  local service=$1 id status
  for _ in $(seq 60); do
    id=$(docker compose ps -q "$service")
    status=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id" 2>/dev/null || true)
    case "$status" in healthy | running) return 0 ;; esac
    sleep 3
  done
  return 1
}

check_settings() {
  check_sysbox
  check_secrets
}

build_and_migrate() {
  echo "Building $1"
  # --pull and pull also bring in security fixes to the images everything is based on
  docker compose build --pull migrate client || return 1
  docker compose pull --quiet postgres redis caddy || return 1
  echo "Updating the database"
  docker compose run --rm migrate
}

# Runs from the new version's copy of this script
apply() {
  local previous=$1 previous_version=$2 version
  version=$(env_get STEPLADDER_VERSION)

  # Checked again, since the version updating from may not have. In its own shell, as it exits
  if ! (check_settings) || ! build_and_migrate "$version"; then
    # The old containers haven't been touched, so only the checkout goes back
    git checkout --quiet --detach "$previous"
    env_set STEPLADDER_VERSION "$previous_version"
    die "the update to $version failed. $previous_version is still running"
  fi

  echo "Restarting"
  ./firewall.sh install
  # The site first: the worker may take minutes to finish the run it's on
  docker compose up -d --no-build api client
  # Recreated because Caddy only reads its settings when it starts
  docker compose up -d --no-build --no-deps --force-recreate caddy
  docker compose up -d --no-build --remove-orphans

  # Long enough for a worker that can't start to fail
  sleep 10
  local service failed=()
  for service in api client caddy worker sandbox; do
    wait_healthy "$service" || failed+=("$service")
  done
  if [ ${#failed[@]} -gt 0 ]; then
    echo "Not healthy: ${failed[*]}. See: sudo docker compose logs --tail 100 ${failed[*]}" >&2
    echo "To go back: sudo ./update.sh $previous_version" >&2
    exit 1
  fi

  # Keep this version's images and the last one's
  local repo tag
  docker images --format '{{.Repository}} {{.Tag}}' | while read -r repo tag; do
    case "$repo" in stepladder-server | stepladder-client) ;; *) continue ;; esac
    case "$tag" in "$previous_version" | "$version") continue ;; esac
    docker rmi "$repo:$tag" >/dev/null || true
  done
  echo "Now running $version"
}

main() {
  need_root
  [ -f .env ] || die "run ./install.sh first"
  if [ "${1:-}" = --apply ]; then
    apply "$2" "$3"
    return
  fi
  check_settings

  local wanted=${1:-} target previous previous_version
  [ -n "$wanted" ] || die "which version? e.g. ./update.sh 0.1.5"
  [ -z "$(git status --porcelain --untracked-files=no)" ] ||
    die "files in this checkout were edited. Undo that first (git status shows them)"
  git fetch --quiet --tags --prune origin
  # A branch means its newest commit on GitHub, not an old local copy
  target=$(git rev-parse --verify --quiet "refs/tags/$wanted^{commit}" ||
    git rev-parse --verify --quiet "refs/remotes/origin/$wanted^{commit}" ||
    git rev-parse --verify --quiet "$wanted^{commit}") || die "no version called $wanted"
  git cat-file -e "$target:deploy/update.sh" 2>/dev/null ||
    die "$wanted is from before Docker deployment, so it can't run here"
  [ "$(free_mb "$(docker info --format '{{.DockerRootDir}}')")" -gt 5120 ] ||
    die "less than 5 GB free for Docker. Free some space first (docker system df)"

  ./backup.sh

  previous=$(git rev-parse HEAD)
  previous_version=$(env_get STEPLADDER_VERSION)
  git checkout --quiet --detach "$target"
  env_set STEPLADDER_VERSION "$(current_version)"
  exec ./update.sh --apply "$previous" "$previous_version"
}

# Read in full before running, because the checkout replaces this file
main "$@"
exit
