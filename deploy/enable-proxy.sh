#!/bin/bash
# Выполняется от root один раз на сервере; исходный HTTPS vhost сохраняется.
set -euo pipefail
CONFIG=/etc/apache2/sites-available/robo-le-ssl.conf
BACKUP="/root/robo-le-ssl.conf.before-portal.$(date -u +%Y%m%dT%H%M%SZ)"
cp -p "$CONFIG" "$BACKUP"
a2enmod proxy proxy_http
python3 - "$CONFIG" <<'PY'
from pathlib import Path
import sys
p = Path(sys.argv[1])
s = p.read_text()
block = ('    ProxyPreserveHost On\n'
         '    ProxyPass / http://127.0.0.1:8080/\n'
         '    ProxyPassReverse / http://127.0.0.1:8080/\n')
if 'ProxyPass / http://127.0.0.1:8080/' not in s:
    marker = '    ServerName robo.markovo-school.ru\n'
    if s.count(marker) != 1:
        raise SystemExit('Unexpected RoboSite vhost; configuration left unchanged.')
    p.write_text(s.replace(marker, marker + block))
PY
if ! apache2ctl configtest; then
  cp -p "$BACKUP" "$CONFIG"
  echo "Apache config test failed; original restored from $BACKUP" >&2
  exit 1
fi
if ! systemctl reload apache2; then
  cp -p "$BACKUP" "$CONFIG"
  systemctl reload apache2 || true
  echo "Apache reload failed; original restored from $BACKUP" >&2
  exit 1
fi
echo "RoboSite proxy enabled; original vhost: $BACKUP"
