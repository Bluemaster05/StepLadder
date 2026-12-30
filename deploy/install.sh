#!/usr/bin/env bash
# First-time setup, and changing the site's address later. Never replaces existing secrets.
#
#   sudo ./install.sh https://labs.example.edu
#   sudo ./install.sh https://10.0.0.5
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh

need_root
command -v docker >/dev/null || die "install Docker Engine first: https://docs.docker.com/engine/install/"
docker compose version >/dev/null 2>&1 || die "install the Docker Compose plugin (docker-compose-plugin)"
[ -S /var/run/docker.sock ] || die "/var/run/docker.sock is missing. Is Docker running?"
case "$(docker info --format '{{.DockerRootDir}}')" in
  /var/snap/*) die "Docker from Snap can't mount /srv. Remove it and install Docker's own packages" ;;
esac

if [ -n "${1:-}" ]; then
  url=${1%/}
  [[ $url =~ ^https://([A-Za-z0-9.-]+)$ ]] ||
    die "the address must look like https://labs.example.edu, with nothing after the name"
  host=${BASH_REMATCH[1]}
elif [ ! -f .env ]; then
  die "give the site's address, e.g. ./install.sh https://labs.example.edu"
fi

[ -f .env ] || install -m 600 .env.example .env
chmod 600 .env

if [ -n "${url:-}" ] && [ "$(env_get SITE_URL)" != "$url" ]; then
  env_set SITE_URL "$url"
  env_set SITE_HOST "$host"
  # Nobody issues free certificates for a private address
  if [[ $host =~ ^[0-9.]+$ || $host == localhost ]]; then
    env_set TLS_MODE internal
  else
    env_set TLS_MODE auto
  fi
fi

for name in DB_PASSWORD REDIS_PASSWORD JWT_SECRET CSRF_SECRET; do
  env_default "$name" "$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')"
done
env_set DOCKER_GID "$(stat -c %g /var/run/docker.sock)"
env_set STEPLADDER_VERSION "$(current_version)"

has_sysbox=false
if docker info --format '{{range $name, $_ := .Runtimes}}{{println $name}}{{end}}' | grep -x sysbox-runc >/dev/null; then
  has_sysbox=true
fi
if [ "$has_sysbox" = true ] && sysbox_is_safe; then
  env_default GRADER_DOCKER_ENABLED true
else
  env_default GRADER_DOCKER_ENABLED false
fi
check_sysbox

# The app's containers run as uid 1000
storage=$(env_get STORAGE_DIR)
install -d -m 750 -o 1000 -g 1000 "$storage"
install -d -m 700 "$(env_get BACKUP_DIR)"

./firewall.sh install

echo
echo "Site:    $(env_get SITE_URL)"
echo "HTTPS:   $(env_get TLS_MODE) (TLS_MODE in deploy/.env)"
echo "Storage: $storage"
echo "Docker in grading runs: $(env_get GRADER_DOCKER_ENABLED)"
if [ "$has_sysbox" = false ]; then
  if [ "$(env_get GRADER_DOCKER_ENABLED)" = true ]; then
    echo "  Warning: that needs Sysbox, which isn't installed. Those runs will fail."
  else
    echo "  To use it, install Sysbox and set GRADER_DOCKER_ENABLED=true. Do it before starting"
    echo "  the app: its installer needs every container removed."
  fi
elif ! sysbox_is_safe; then
  echo "  Sysbox $(sysbox_version) has known holes. Update it to $SYSBOX_MIN or newer, then set"
  echo "  GRADER_DOCKER_ENABLED=true to use it."
fi
icc=$(docker network inspect bridge --format '{{index .Options "com.docker.network.bridge.enable_icc"}}')
if [ "$icc" != false ]; then
  echo
  echo "Warning: graders with network access can reach each other. To stop that, add \"icc\": false"
  echo "to /etc/docker/daemon.json and restart Docker (see docs/Deployment.md)."
fi
echo
echo "Start it with: sudo docker compose up -d --build"
