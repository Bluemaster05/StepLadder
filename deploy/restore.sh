#!/usr/bin/env bash
# Puts the database and uploaded files back as they were in a backup. Database changes since
# then are lost; the current files are set aside next to the storage folder.
#
#   sudo ./restore.sh /srv/stepladder/backups/2027-01-15-093000
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh

need_root
backup=${1:-}
if [ ! -f "$backup/database.dump" ] || [ ! -f "$backup/storage.tar.gz" ]; then
  die "give a backup folder, e.g. ./restore.sh $(env_get BACKUP_DIR)/2027-01-15-093000"
fi
backup=$(realpath "$backup")
storage=$(env_get STORAGE_DIR)
# Data moved from an install without Docker has no version: this one's migrations update it
version=$(cat "$backup/version" 2>/dev/null || env_get STEPLADDER_VERSION)

echo "This replaces the database and uploaded files with the backup in $backup"
read -rp "Type 'restore' to continue: " answer
[ "$answer" = restore ] || die "cancelled"

docker compose stop caddy client api worker sandbox
docker compose up -d --wait postgres
docker compose exec -T postgres dropdb -U stepladder --if-exists --force stepladder
docker compose exec -T postgres createdb -U stepladder stepladder
docker compose exec -T postgres pg_restore -U stepladder -d stepladder --no-owner --exit-on-error <"$backup/database.dump"

aside="$storage.before-restore-$(date +%Y%m%d%H%M%S)"
mv "$storage" "$aside"
install -d -m 750 -o 1000 -g 1000 "$storage"
tar -C "$storage" -xzpf "$backup/storage.tar.gz"
chown -R 1000:1000 "$storage"
echo "The files from before are in $aside. Delete them once you're happy."

# The saved mail password can only be read with the secret it was saved with
old_secret=$(sed -n 's/^JWT_SECRET=//p' "$backup/env" 2>/dev/null || true)
if [ -n "$old_secret" ] && [ "$old_secret" != "$(env_get JWT_SECRET)" ]; then
  env_set JWT_SECRET "$old_secret"
  echo "JWT_SECRET is now the one from the backup."
fi

if [ "$version" = "$(env_get STEPLADDER_VERSION)" ]; then
  docker compose up -d
else
  echo "The backup is from version $version. Start that version with: sudo ./update.sh $version"
fi
