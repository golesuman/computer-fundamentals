#!/usr/bin/env bash
# Serve Computer Fundamentals locally. Any static file server works; this one needs only Python 3.
# Defaults to port 8138 so it never collides with the sibling course apps.
set -euo pipefail
cd "$(dirname "$0")"
PORT="${1:-8138}"
echo "Computer Fundamentals → http://localhost:${PORT}/"
exec python3 -m http.server "${PORT}" --bind 127.0.0.1
