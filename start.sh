#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
[[ -x .venv/bin/python && -x frontend/node_modules/.bin/vite ]] || { echo 'Run ./setup.sh first.' >&2; exit 1; }
export FINPILOT_PORT=${FINPILOT_PORT:-$(.venv/bin/python -c 'from dotenv import dotenv_values; print(dotenv_values(".env").get("FINPILOT_PORT") or 8000)')}
FINPILOT_WEB_PORT=${FINPILOT_WEB_PORT:-$(.venv/bin/python -c 'from dotenv import dotenv_values; print(dotenv_values(".env").get("FINPILOT_WEB_PORT") or 5173)')}
.venv/bin/python -m uvicorn backend.app.main:app --host 127.0.0.1 --port "$FINPILOT_PORT" &
api_pid=$!
web_pid=
cleanup() { kill "$api_pid" ${web_pid:+"$web_pid"} 2>/dev/null || true; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
for attempt in {1..60}; do
  curl -fsS "http://127.0.0.1:$FINPILOT_PORT/api/health" >/dev/null 2>&1 && break
  kill -0 "$api_pid" 2>/dev/null || { echo 'API failed to start. Check the log and port.' >&2; exit 1; }
  sleep .25
done
curl -fsS "http://127.0.0.1:$FINPILOT_PORT/api/health" >/dev/null || { echo 'API did not become ready.' >&2; exit 1; }
frontend/node_modules/.bin/vite frontend --host 127.0.0.1 --port "$FINPILOT_WEB_PORT" --strictPort &
web_pid=$!
while kill -0 "$api_pid" 2>/dev/null && kill -0 "$web_pid" 2>/dev/null; do sleep 1; done
echo 'A FinPilot service stopped. Check the log above.' >&2
exit 1
