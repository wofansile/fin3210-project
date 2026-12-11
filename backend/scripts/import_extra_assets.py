"""Add commodity, international-bond and defensive-sector ETFs to the local cache.

The source is a public Yahoo-derived adjusted-close archive. No single stocks
are imported: every added series is an ETF that holds futures, bonds or a
diversified sector basket.
"""
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
from urllib.request import urlretrieve

import pandas as pd

from backend.app.finance.market import market_dir

URL = "https://raw.githubusercontent.com/manisahni/marketdata/main/daily_adjclose_wide.csv"
START = "2014-01-01"
MIN_ROWS = 756

EXTRA = {
    "DBC": ("Broad commodity futures", "Invesco DB Commodity Index Tracking Fund"),
    "DBA": ("Agricultural commodity futures", "Invesco DB Agriculture Fund"),
    "CPER": ("Copper futures", "United States Copper Index Fund"),
    "USO": ("WTI crude oil futures", "United States Oil Fund"),
    "SLV": ("Silver bullion", "iShares Silver Trust"),
    "BNDX": ("International investment-grade bonds", "Vanguard Total International Bond ETF"),
    "EMB": ("USD emerging-market sovereign bonds", "iShares J.P. Morgan USD Emerging Markets Bond ETF"),
    "HYG": ("US high-yield corporate bonds", "iShares iBoxx High Yield Corporate Bond ETF"),
    "MBB": ("US agency mortgage-backed securities", "iShares MBS ETF"),
    "XLP": ("US consumer staples equities", "Consumer Staples Select Sector SPDR Fund"),
    "XLU": ("US utilities equities", "Utilities Select Sector SPDR Fund"),
    "XLV": ("US health care equities", "Health Care Select Sector SPDR Fund"),
}


def main():
    project = Path(__file__).resolve().parents[2]
    cache = project / ".test" / "daily_adjclose_wide.csv"
    cache.parent.mkdir(parents=True, exist_ok=True)
    if not cache.is_file():
        print(f"Downloading {URL}", flush=True)
        urlretrieve(URL, cache)
    frame = pd.read_csv(cache, index_col=0, parse_dates=True)
    frame.index = pd.to_datetime(frame.index, errors="coerce").normalize()
    frame = frame[~frame.index.isna()].sort_index()
    frame = frame.loc[frame.index >= pd.Timestamp(START)]

    directory = market_dir()
    directory.mkdir(parents=True, exist_ok=True)
    manifest_path = directory / "manifest.json"
    try:
        manifest = json.loads(manifest_path.read_text())
    except (OSError, ValueError):
        manifest = {"per_asset": {}}
    manifest.setdefault("per_asset", {})
    now = datetime.now(timezone.utc).isoformat()
    added = {}

    for symbol, (label, name) in EXTRA.items():
        if symbol not in frame:
            print(f"{symbol}: missing from archive", flush=True)
            continue
        series = pd.to_numeric(frame[symbol], errors="coerce").dropna()
        series = series[series > 0]
        if len(series) < MIN_ROWS:
            print(f"{symbol}: only {len(series)} rows, skipped", flush=True)
            continue
        target = directory / f"{symbol}.csv"
        prices = pd.DataFrame({"adjusted": series, "close": float("nan")})
        prices.index.name = "date"
        prices.to_csv(target, float_format="%.10f")
        digest = hashlib.sha256(target.read_bytes()).hexdigest()
        manifest["per_asset"][symbol] = {
            "source": "Yahoo Finance via the manisahni/marketdata archive",
            "origin": URL,
            "sha256": digest,
            "downloaded_at": now,
            "first": series.index[0].date().isoformat(),
            "last": series.index[-1].date().isoformat(),
            "rows": len(series),
            "instrument": "ETF",
            "exposure": label,
            "name": name,
        }
        added[symbol] = (len(series), series.index[0].date(), series.index[-1].date())
        print(f"{symbol}: {len(series)} sessions, {series.index[0].date()} to {series.index[-1].date()}", flush=True)

    manifest["source"] = "Public historical ETF archives and Yahoo Finance"
    manifest["downloaded_at"] = now
    temporary = manifest_path.with_suffix(".json.tmp")
    temporary.write_text(json.dumps(manifest, indent=2) + "\n")
    temporary.replace(manifest_path)
    print(f"Added {len(added)} ETF series to {directory}", flush=True)


if __name__ == "__main__":
    main()
