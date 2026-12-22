#!/bin/sh
# Daily Postgres backup with 14 days kept. Run from cron on the host, e.g.:
#   15 3 * * *  /opt/folio/backend/deploy/backup.sh /var/backups/folio
# Restore: gunzip -c folio-YYYY-MM-DD.sql.gz | docker compose exec -T postgres psql -U folio -d folio
set -eu
DEST="${1:-./backups}"
mkdir -p "$DEST"
cd "$(dirname "$0")"
FILE="$DEST/folio-$(date +%F).sql.gz"
docker compose exec -T postgres pg_dump -U folio -d folio --no-owner | gzip > "$FILE.tmp"
mv "$FILE.tmp" "$FILE"
find "$DEST" -name 'folio-*.sql.gz' -mtime +14 -delete
echo "Backup written to $FILE"
