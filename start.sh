#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "Starting SSFA Backend (FastAPI on http://127.0.0.1:8010)..."
(cd "$ROOT_DIR/backend" && .venv/bin/uvicorn main:app --host 127.0.0.1 --port 8010) &
BACKEND_PID=$!

echo "Starting SSFA Frontend (Vite React on http://localhost:5173)..."
(cd "$ROOT_DIR/frontend" && npm run dev) &
FRONTEND_PID=$!

trap 'kill $BACKEND_PID $FRONTEND_PID 2>/dev/null || true' EXIT INT TERM
wait
