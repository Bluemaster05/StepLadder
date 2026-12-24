#!/usr/bin/env bash
# Saves the database, uploaded files and settings while the app runs. The result holds
# secrets and student work: keep copies somewhere safe, and off this server.
#
#   sudo ./backup.sh
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh

need_root
storage=$(env_get STORAGE_DIR)
root=$(env_get BACKUP_DIR)
keep=$(env_get BACKUP_KEEP)
mkdir -p "$root"

needed=$(($(du -sm --exclude=docker-images --exclude=job-tmp "$storage" | cut -f1) + 1024))
[ "$(free_mb "$root")" -gt "$needed" ] ||
  die "not enough space in $root for a backup (needs about $needed MB)"

target="$root/$(date +%Y-%m-%d-%H%M%S)"
partial="$target.partial"
mkdir -m 700 "$partial"
trap 'rm -rf "$partial"' EXIT

echo "Backing up to $target"
docker compose exec -T postgres pg_dump -U stepladder -Fc stepladder >"$partial/database.dump"
# After the database, so every file it mentions is included. Files can change while they're
# read (tar exits 1). The excluded folders are made again when needed
tar -C "$storage" --exclude=./docker-images --exclude=./job-tmp --exclude=./upload-tmp \
  -czf "$partial/storage.tar.gz" . || [ $? -eq 1 ]
cp .env "$partial/env"
env_get STEPLADDER_VERSION >"$partial/version"
mv "$partial" "$target"

# Only this script's finished folders, oldest first
find "$root" -mindepth 1 -maxdepth 1 -type d -regextype posix-extended \
  -regex '.*/[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{6}' | sort | head -n "-${keep:-7}" |
  while read -r old; do rm -rf -- "$old"; done
echo "Backup done ($(du -sh "$target" | cut -f1))"
