#!/bin/bash
set -eu
python server.py &
api=$!
nginx -c /app/nginx.conf -g 'daemon off;' &
web=$!
trap 'kill -TERM "$web" "$api" 2>/dev/null || true' EXIT
trap 'exit 0' TERM INT
wait -n "$api" "$web"
