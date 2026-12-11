"""Download a local Yahoo Finance cache. Existing valid series survive provider errors."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
from zoneinfo import ZoneInfo

import yfinance as yf

from backend.app.finance.market import ASSETS, clean_prices, load_prices, market_dir

START = "2014-01-01"


def download(symbol, end, directory):
    try:
        raw = yf.Ticker(symbol).history(start=START, end=end, auto_adjust=False,
                                        actions=False, timeout=22, raise_errors=True)
        prices = clean_prices(raw.rename(columns={"Adj Close": "adjusted", "Close": "close"}))
        old = load_prices(symbol)
        if len(prices) < 260 or (old is not None and
                                  (prices.index[-1] < old.index[-1] or prices.index[0] > old.index[0])):
            raise ValueError("The provider returned a shorter or older series than expected.")
        path = directory / f"{symbol}.csv.tmp"
        prices.to_csv(path, index_label="date", float_format="%.10f")
        path.replace(directory / f"{symbol}.csv")
        print(f"{symbol}: {len(prices)} sessions through {prices.index[-1].date()}", flush=True)
        return symbol, True
    except Exception as exc:
        print(f"{symbol}: refresh failed ({type(exc).__name__}: {exc})", flush=True)
        return symbol, False


def main():
    directory = market_dir()
    directory.mkdir(parents=True, exist_ok=True)
    end = datetime.now(ZoneInfo("America/New_York")).date().isoformat()
    symbols = [symbol for symbol in ASSETS if symbol != "CASH"]
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = dict(pool.map(lambda symbol: download(symbol, end, directory), symbols))
    if any(results.values()):
        manifest_path = directory / "manifest.json"
        prior = {}
        try:
            prior = json.loads(manifest_path.read_text()).get("per_asset", {})
        except (OSError, ValueError):
            pass
        now = datetime.now(timezone.utc).isoformat()
        prior.update({symbol: {"source": "Yahoo Finance via yfinance", "downloaded_at": now}
                      for symbol, success in results.items() if success})
        sources = {value["source"] for value in prior.values()}
        temporary = directory / "manifest.json.tmp"
        temporary.write_text(json.dumps({"source": next(iter(sources)) if len(sources) == 1 else "Market data archives and Yahoo Finance",
                                         "downloaded_at": now, "per_asset": prior}, indent=2) + "\n")
        temporary.replace(manifest_path)
    if not all(results.values()):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
