# shellcheck shell=bash
# Shared by the scripts in this folder.

die() {
  echo "Error: $*" >&2
  exit 1
}

need_root() {
  [ "$(id -u)" -eq 0 ] || die "run this with sudo"
}

# A setting from .env
env_get() {
  sed -n "s|^$1=||p" .env | tail -n 1
}

env_set() {
  local escaped
  escaped=$(printf '%s' "$2" | sed 's/[&|\\]/\\&/g')
  if grep -q "^$1=" .env; then
    sed -i "s|^$1=.*|$1=$escaped|" .env
  else
    printf '%s=%s\n' "$1" "$2" >>.env
  fi
}

env_default() {
  [ -n "$(env_get "$1")" ] || env_set "$1" "$2"
}

# Before this version, a student's program in a run with Docker could take over the server:
# https://security-tracker.debian.org/tracker/CVE-2026-138002
SYSBOX_MIN=0.7.2

sysbox_version() {
  sysbox-runc --version 2>/dev/null |
    sed -n 's/^[[:space:]]*version:[[:space:]]*v\{0,1\}\([0-9][0-9.]*\).*/\1/p' | head -n 1
}

# Whether the installed Sysbox is SYSBOX_MIN or newer
sysbox_is_safe() {
  local version
  version=$(sysbox_version)
  [ -n "$version" ] && [ "$(printf '%s\n' "$SYSBOX_MIN" "$version" | sort -V | head -n 1)" = "$SYSBOX_MIN" ]
}

# Stops when runs could use a Sysbox with known holes
check_sysbox() {
  [ "$(env_get GRADER_DOCKER_ENABLED)" = true ] && command -v sysbox-runc >/dev/null || return 0
  sysbox_is_safe || die "Sysbox $(sysbox_version) lets a student's program take over this server. \
Update it to $SYSBOX_MIN or newer, or set GRADER_DOCKER_ENABLED=false in deploy/.env"
}

# Why the app wouldn't start with this secret; nothing when it's fine. The same rules as
# server/src/common/functions/checkSecrets.ts
secret_problem() {
  case "$(printf '%s' "$1" | sha256sum | cut -c1-16)" in
    0cef2d56fdf79103 | 762f0cb3a02594b6) echo "is the example value, which is public" ;;
    *) [ "${#1}" -ge 32 ] || echo "is shorter than 32 characters" ;;
  esac
}

# Stops before the running version is touched, when the new one wouldn't start
check_secrets() {
  local name problem
  for name in JWT_SECRET CSRF_SECRET; do
    problem=$(secret_problem "$(env_get "$name")")
    [ -z "$problem" ] || die "$name in deploy/.env $problem. Empty it and run ./install.sh to \
make a new one. After a new JWT_SECRET, enter the mail password again on the Email page"
  done
}

current_version() {
  git describe --tags --always
}

free_mb() {
  df -Pm "$1" | awk 'NR == 2 { print $4 }'
}
