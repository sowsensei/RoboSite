#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
echo "Open http://127.0.0.1:8080/"
echo "First run: python3 server/portal.py --init-admin"
exec python3 server/portal.py --port 8080
