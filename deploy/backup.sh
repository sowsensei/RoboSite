#!/bin/bash
set -euo pipefail
DATA_DIR=/var/lib/robosite
BACKUP_DIR=/var/backups/robosite
install -d -m 700 "$BACKUP_DIR"
BACKUP_PATH=$(mktemp -d "$BACKUP_DIR/$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
chmod 700 "$BACKUP_PATH"
/opt/robosite/venv/bin/python - "$DATA_DIR/portal.sqlite3" "$BACKUP_PATH/portal.sqlite3" <<'PY'
import sqlite3, sys
with sqlite3.connect(f'file:{sys.argv[1]}?mode=ro', uri=True) as src:
    with sqlite3.connect(sys.argv[2]) as dst:
        src.backup(dst)
PY
install -m 600 "$DATA_DIR/secret.key" "$BACKUP_PATH/secret.key"
chmod 600 "$BACKUP_PATH/portal.sqlite3"
