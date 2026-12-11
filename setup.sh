#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
command -v python3 >/dev/null || { echo 'Install Python 3.11 or newer.' >&2; exit 1; }
python3 -c 'import sys; sys.exit(sys.version_info < (3, 11))' || { echo 'Python 3.11 or newer is required.' >&2; exit 1; }
command -v npm >/dev/null || { echo 'Install Node.js 22.12+ and npm.' >&2; exit 1; }
node -e 'const [major,minor]=process.versions.node.split(".").map(Number);process.exit(major>22 || (major===22 && minor>=12) ? 0 : 1)' || { echo 'Node.js 22.12+ is required.' >&2; exit 1; }
[[ -x .venv/bin/python ]] || python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
npm --prefix frontend ci
if [[ "${1:-}" != "--skip-market" ]]; then
  .venv/bin/python -m backend.scripts.download_market || echo 'Market refresh failed. The app will use any previously validated cache.' >&2
fi
