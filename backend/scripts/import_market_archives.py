"""Import price snapshots downloaded from the linked public repositories.

Usage: python -m backend.scripts.import_market_archives prices.parquet daily_adjclose_wide.csv
The one-time import requires DuckDB. Regular startup does not.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path

import pandas as pd

from backend.app.finance.market import ASSETS, clean_prices, load_prices, market_dir

RELEASE = "https://github.com/Johnbrick123/sp500-data/releases/download/data/prices.parquet"
MIRROR = "https://raw.githubusercontent.com/manisahni/marketdata/main/daily_adjclose_wide.csv"


def checksum(file):
    with Path(file).open("rb") as content:
        return hashlib.file_digest(content, "sha256").hexdigest()


def main():
    import duckdb
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("release")
    parser.add_argument("mirror")
    universe = sorted(ASSETS.keys() - {"CASH"})
    parser.add_argument("--symbols", nargs="+", choices=universe)
    args = parser.parse_args()
    tickers = args.symbols or universe
    placeholders = ",".join("?" for _ in tickers)
    primary = duckdb.sql(f"""SELECT ticker,date,adj_close AS adjusted,close,source
                            FROM read_parquet(?) WHERE ticker IN ({placeholders})
                            AND date >= DATE '2014-01-01' ORDER BY ticker,date""",
                         params=[args.release, *tickers]).df()
    mirror = pd.read_csv(args.mirror, index_col="Date").loc["2014-01-01":]
    directory = market_dir()
    directory.mkdir(parents=True, exist_ok=True)
    date = datetime.now(timezone.utc).isoformat()
    manifest_path = directory / "manifest.json"
    prior = json.loads(manifest_path.read_text()).get("per_asset", {}) if manifest_path.exists() else {}
    release_hash, mirror_hash = checksum(args.release), checksum(args.mirror)
    for symbol in sorted(tickers):
        frame = primary[primary["ticker"] == symbol].set_index("date")
        if len(frame):
            source = {"source": "S&P 500 + ETF Historical Dataset archive",
                      "origin": RELEASE, "sha256": release_hash, "upstream_sources": sorted(frame["source"].unique().tolist())}
        elif symbol in mirror:
            frame = mirror[[symbol]].rename(columns={symbol: "adjusted"})
            source = {"source": "Yahoo Finance via the manisahni/marketdata archive",
                      "origin": MIRROR, "sha256": mirror_hash}
        else:
            print(f"{symbol}: unavailable in the public snapshots.")
            continue
        if len(frame) < 260:
            raise ValueError(f"{symbol} has insufficient history.")
        prices = clean_prices(frame)
        old = load_prices(symbol)
        if old is not None and prices.index[-1] < old.index[-1]:
            print(f"{symbol}: preserving a newer local snapshot.")
            continue
        temporary = directory / f"{symbol}.csv.tmp"
        prices.to_csv(temporary, index_label="date", float_format="%.10f")
        temporary.replace(directory / f"{symbol}.csv")
        prior[symbol] = {**source, "downloaded_at": date, "first": str(prices.index[0].date()),
                         "last": str(prices.index[-1].date()), "rows": len(prices)}
        print(f"{symbol}: {len(prices)} observations through {prices.index[-1].date()}")
    temporary = directory / "manifest.json.tmp"
    temporary.write_text(json.dumps({"source": "Public historical ETF archives", "downloaded_at": date,
                                     "per_asset": prior}, indent=2) + "\n")
    temporary.replace(manifest_path)


if __name__ == "__main__":
    main()
