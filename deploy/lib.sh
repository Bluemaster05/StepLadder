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

current_version() {
  git describe --tags --always
}

free_mb() {
  df -Pm "$1" | awk 'NR == 2 { print $4 }'
}
