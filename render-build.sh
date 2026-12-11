#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

python -m pip install -r backend/requirements.txt
if ! command -v npm >/dev/null || ! node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 22 || (major === 22 && minor >= 12) ? 0 : 1)'; then
  if [[ "$(uname -s)" != Linux ]]; then
    echo "Install Node.js 22.12 or later before building FinPilot." >&2
    exit 1
  fi
  case "$(uname -m)" in
    x86_64) node_arch=x64 ;;
    aarch64) node_arch=arm64 ;;
    *) echo "This build environment requires a compatible Node.js installation." >&2; exit 1 ;;
  esac
  node_version=24.11.1
  node_release="node-v${node_version}-linux-${node_arch}"
  node_dir="$(mktemp -d "$PWD/.render-build.XXXXXX")"
  trap 'rm -rf -- "$node_dir"' EXIT
  (
    cd "$node_dir"
    base="https://nodejs.org/dist/v${node_version}"
    curl -fsSLo "${node_release}.tar.xz" "$base/${node_release}.tar.xz"
    curl -fsSLo SHASUMS256.txt "$base/SHASUMS256.txt"
    awk -v name="${node_release}.tar.xz" '$2 == name { print }' SHASUMS256.txt | sha256sum --check --strict
    tar -xJf "${node_release}.tar.xz"
  )
  export PATH="$node_dir/$node_release/bin:$PATH"
fi

npm --prefix frontend ci --include=dev --no-audit --no-fund
npm --prefix frontend run build
