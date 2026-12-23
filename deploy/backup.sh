#!/bin/sh
# Backs up the database into /backups, for the backup service of compose.yaml.
#   backup.sh      keeps running: a backup every BACKUP_EVERY_HOURS, kept BACKUP_KEEP_DAYS
#   backup.sh now  makes one backup and exits
#   backup.sh restore <file>  replaces the database with a backup, by its name in /backups
# pg_dump connects with the usual PGHOST, PGUSER, PGPASSWORD and PGDATABASE.
set -eu

every_hours="${BACKUP_EVERY_HOURS:-24}"
keep_days="${BACKUP_KEEP_DAYS:-14}"
check_seconds=60

case "$every_hours$keep_days" in
  *[!0-9]*)
    echo "BACKUP_EVERY_HOURS and BACKUP_KEEP_DAYS must be whole numbers." >&2
    exit 1
    ;;
esac
if [ "$every_hours" -eq 0 ] || [ "$keep_days" -eq 0 ]; then
  echo "BACKUP_EVERY_HOURS and BACKUP_KEEP_DAYS must be 1 or more." >&2
  exit 1
fi

# Backups hold everything, password hashes included: only their owner may read them.
umask 077

# A backup only gets its name once it is whole, and old ones only go once a new one is there.
back_up() {
  file="/backups/kanbranch-$(date -u +%Y%m%dT%H%M%SZ).dump"
  if ! pg_dump --format=custom --file="$file.partial"; then
    rm -f "$file.partial"
    echo "Backup failed. The earlier ones are kept." >&2
    return 1
  fi
  mv "$file.partial" "$file"
  echo "Backed up to $(basename "$file") ($(du -h "$file" | cut -f1))."
  find /backups -maxdepth 1 -name 'kanbranch-*.dump' -mmin "+$((keep_days * 1440))" -delete
}

# Whether a backup is recent enough, so that restarts don't make extra ones.
is_recent() {
  [ -n "$(find /backups -maxdepth 1 -name 'kanbranch-*.dump' -mmin "-$((every_hours * 60))")" ]
}

# Makes the database again instead of only its tables, so nothing newer than the backup stays.
restore() {
  if [ ! -f "/backups/$1" ]; then
    echo "There is no backup named \"$1\"." >&2
    return 1
  fi
  pg_restore --clean --if-exists --create --exit-on-error --dbname=postgres "/backups/$1"
  echo "Restored $1."
}

case "${1:-}" in
  "") ;;
  now)
    back_up
    exit
    ;;
  restore)
    restore "${2:-}"
    exit
    ;;
  *)
    echo "Unknown command \"$1\": use now or restore <file>." >&2
    exit 1
    ;;
esac

trap 'exit 0' TERM INT
rm -f /backups/kanbranch-*.dump.partial
while true; do
  is_recent || back_up || true
  # In the background, so that stopping the container doesn't wait for it.
  sleep "$check_seconds" &
  wait $!
done
