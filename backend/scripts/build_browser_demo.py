"""Build the shareable static FinPilot demo with a self-hosted Python runtime."""

from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
from urllib.request import urlopen
from zipfile import ZIP_DEFLATED, ZipFile

from backend.app.finance.market import available_series, data_status

PROJECT = Path(__file__).resolve().parents[2]
VERSION = "0.29.5"
RELEASE = f"https://cdn.jsdelivr.net/pyodide/v{VERSION}/full/"
PYODIDE_LICENSE = f"https://raw.githubusercontent.com/pyodide/pyodide/{VERSION}/LICENSE"
RUNTIME_DIR = PROJECT / ".test" / f"pyodide-{VERSION}"
PYTHON_PACKAGES = ("numpy", "pandas", "scipy", "fastapi", "sqlite3", "tzdata", "httpcore", "idna")
RUNTIME_FILES = ("pyodide.js", "pyodide.asm.js", "pyodide.asm.wasm", "python_stdlib.zip")


def download(name, sha256=None, url=None):
    path = RUNTIME_DIR / name
    if path.is_file() and (sha256 is None or hashlib.sha256(path.read_bytes()).hexdigest() == sha256):
        return path
    with urlopen(url or RELEASE + name, timeout=40) as response:
        content = response.read()
    if sha256 and hashlib.sha256(content).hexdigest() != sha256:
        raise ValueError(f"Pyodide package checksum failed: {name}")
    path.write_bytes(content)
    return path


def runtime_assets():
    RUNTIME_DIR.mkdir(parents=True, exist_ok=True)
    lock = download("pyodide-lock.json")
    packages = json.loads(lock.read_text())["packages"]
    chosen = {}

    def include(name):
        key = name.lower().replace("_", "-")
        if key not in chosen:
            entry = chosen[key] = packages[key]
            for dep in entry["depends"]:
                include(dep)

    for pkg in PYTHON_PACKAGES:
        include(pkg)
    downloads = [(name, None) for name in RUNTIME_FILES]
    downloads += [(pkg["file_name"], pkg["sha256"]) for pkg in chosen.values()]
    with ThreadPoolExecutor(max_workers=8) as pool:
        paths = list(pool.map(lambda item: download(*item), downloads))
    return [lock, *paths]


def finance_bundle(output):
    app_dir = PROJECT / "backend" / "app"
    browser_modules = ("__init__.py", "assistant.py", "browser_runtime.py", "commercial.py",
                       "db.py", "main.py", "schemas.py")
    with ZipFile(output, "w", ZIP_DEFLATED, compresslevel=9) as archive:
        archive.writestr("backend/__init__.py", "")
        for name in browser_modules:
            archive.write(app_dir / name, f"backend/app/{name}")
        for source in sorted((app_dir / "finance").glob("*.py")):
            archive.write(source, source.relative_to(PROJECT).as_posix())

        # Preserve all daily returns while publishing a rebased index instead of trade-price columns.
        quotes = available_series()
        status = data_status()
        if "VOO" not in quotes or not status["end"]:
            raise RuntimeError("A validated market cache is required for the browser demo.")
        for symbol, prices in quotes.items():
            index = (100.0 * prices / prices.iloc[0]).rename("adjusted")
            archive.writestr(f"backend/data/market/{symbol}.csv",
                             index.to_csv(index_label="date", float_format="%.12f"))
        manifest = {
            "source": status["source"], "downloaded_at": status["downloaded_at"],
            "per_asset": {symbol: {"source": asset.get("source")} for symbol, asset in status["assets"].items()},
        }
        archive.writestr("backend/data/market/manifest.json", json.dumps(manifest))


def main():
    assets = runtime_assets()
    bundle = RUNTIME_DIR / "finpilot-runtime.zip"
    finance_bundle(bundle)
    revision = hashlib.sha256(bundle.read_bytes()).hexdigest()[:12]
    env = {**os.environ, "VITE_FINPILOT_DATA_REVISION": revision}
    npm = "npm.cmd" if os.name == "nt" else "npm"
    subprocess.run([npm, "run", "build:browser"], check=True, cwd=PROJECT / "frontend", env=env)
    dist = PROJECT / "frontend" / "dist-browser"
    runtime = dist / "runtime"
    runtime.mkdir(exist_ok=True)
    for asset in assets:
        shutil.copy2(asset, runtime / asset.name)
    shutil.copy2(bundle, runtime / f"finpilot-runtime-{revision}.zip")
    (runtime / f"market-{revision}.json").write_text(json.dumps(data_status(), ensure_ascii=False))
    shutil.copy2(download("LICENSE-PYODIDE.txt", url=PYODIDE_LICENSE), runtime)
    (runtime / "NOTICE.txt").write_text(
        f"Pyodide {VERSION} is distributed under the Mozilla Public License 2.0.\n"
        f"Source and license: https://github.com/pyodide/pyodide/tree/{VERSION}\n"
        "Wheels shipped with the runtime include their own licensing information.\n"
        "The market snapshot uses normalized historical returns for classroom simulation.\n"
        "Source archives: https://github.com/Johnbrick123/sp500-data and "
        "https://github.com/manisahni/marketdata\n"
        "Additional daily prices for VXUS and SGOV: Yahoo Finance chart API.\n"
    )
    (dist / ".nojekyll").touch()
    print(f"Standalone website built at {dist}")


if __name__ == "__main__":
    main()
