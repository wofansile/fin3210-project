"""Validated local market data shared by fitting and historical replay."""
from datetime import datetime
from functools import lru_cache
import json
import os
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd

MARKET_DIR = Path(__file__).resolve().parents[2] / "data" / "market"
ASSETS = {
    "VOO": ("Vanguard S&P 500 ETF", "us_equity", "US", "Large US companies", "美国大型公司"),
    "VTI": ("Vanguard Total Stock Market ETF", "us_equity", "US", "Broad US equity market", "美国全市场股票"),
    "QQQ": ("Invesco QQQ Trust", "us_equity", "US", "Nasdaq-100 with a technology tilt", "偏重科技行业的纳斯达克 100 指数"),
    "IWM": ("iShares Russell 2000 ETF", "us_equity", "US", "Small-cap US companies", "美国小盘公司"),
    "VXUS": ("Vanguard Total International Stock ETF", "intl_equity", "ex-US", "Developed and emerging markets outside the US", "美国以外的发达与新兴市场"),
    "VWO": ("Vanguard FTSE Emerging Markets ETF", "intl_equity", "Emerging", "Emerging-market stocks", "新兴市场股票"),
    "VEU": ("Vanguard FTSE All-World ex-US ETF", "intl_equity", "ex-US", "Large and mid-sized stocks across developed and emerging markets outside the US", "美国以外发达及新兴市场的大中盘股票"),
    "EFA": ("iShares MSCI EAFE ETF", "intl_equity", "ex-US", "Developed-market stocks outside the US and Canada", "美国及加拿大以外的发达市场股票"),
    "BND": ("Vanguard Total Bond Market ETF", "core_bond", "US", "Broad US investment-grade bonds", "美国投资级综合债券"),
    "AGG": ("iShares Core US Aggregate Bond ETF", "core_bond", "US", "Broad US investment-grade bonds", "美国投资级综合债券"),
    "IEF": ("iShares 7-10 Year Treasury Bond ETF", "intermediate_bond", "US", "Intermediate-duration US Treasuries", "美国中期国债"),
    "TIP": ("iShares TIPS Bond ETF", "inflation_bond", "US", "US Treasury inflation-protected securities", "美国通胀保值国债"),
    "LQD": ("iShares iBoxx Investment Grade Corporate Bond ETF", "corporate_bond", "US", "US investment-grade corporate bonds with credit and rate risk", "承担信用及利率风险的美国投资级公司债"),
    "TLT": ("iShares 20+ Year Treasury Bond ETF", "duration_bond", "US", "Long-duration Treasuries sensitive to interest rates", "对利率敏感的超长期美国国债"),
    "SGOV": ("iShares 0-3 Month Treasury Bond ETF", "short_bond", "US", "Very short US Treasuries with ETF market risk", "具有 ETF 市场风险的超短期美国国债"),
    "SHY": ("iShares 1-3 Year Treasury Bond ETF", "short_bond", "US", "US Treasuries maturing in one to three years", "剩余期限一到三年的美国国债"),
    "GLD": ("SPDR Gold Shares", "gold", "Global", "Gold exposure without investment income", "不产生投资收入的黄金敞口"),
    "VNQ": ("Vanguard Real Estate ETF", "real_estate", "US", "US listed real estate with equity-like risk", "具有股票风险特征的美国上市房地产"),
    "DBC": ("Invesco DB Commodity Index Tracking Fund", "commodity", "Global", "Broad commodity futures exposure", "一篮子大宗商品期货敷口"),
    "DBA": ("Invesco DB Agriculture Fund", "commodity", "Global", "Agricultural commodity futures", "农产品期货敷口"),
    "CPER": ("United States Copper Index Fund", "commodity", "Global", "Copper futures exposure", "铜期货敷口"),
    "USO": ("United States Oil Fund", "commodity", "US", "WTI crude oil futures exposure", "WTI 原油期货敷口"),
    "SLV": ("iShares Silver Trust", "silver", "Global", "Silver bullion exposure", "白银现货敷口"),
    "BNDX": ("Vanguard Total International Bond ETF", "intl_bond", "ex-US", "Investment-grade bonds outside the US, currency-hedged", "美国以外投资级债券（货币对冲）"),
    "EMB": ("iShares J.P. Morgan USD Emerging Markets Bond ETF", "em_bond", "Emerging", "USD emerging-market sovereign bonds", "美元计价新兴市场主权债"),
    "HYG": ("iShares iBoxx High Yield Corporate Bond ETF", "high_yield_bond", "US", "Below-investment-grade US corporate bonds", "美国高收益公司债"),
    "MBB": ("iShares MBS ETF", "mbs", "US", "US agency mortgage-backed securities", "美国机构抵押贷款支持证券"),
    "XLP": ("Consumer Staples Select Sector SPDR Fund", "defensive_equity", "US", "US consumer staples companies", "美国必需消费行业公司"),
    "XLU": ("Utilities Select Sector SPDR Fund", "defensive_equity", "US", "US utilities companies", "美国公用事业公司"),
    "XLV": ("Health Care Select Sector SPDR Fund", "defensive_equity", "US", "US health care companies", "美国医疗保健公司"),
    "CASH": ("USD Cash", "cash", "Cash", "USD cash modeled at zero return", "按零收益建模的美元现金"),
}
MANUAL_ONLY_ASSETS = {"VTI"}
EQUITY = {"us_equity", "intl_equity", "real_estate", "defensive_equity"}
CORE_BONDS = {"core_bond", "short_bond"}
BONDS = CORE_BONDS | {"intermediate_bond", "inflation_bond", "corporate_bond", "duration_bond",
                      "intl_bond", "em_bond", "high_yield_bond", "mbs"}
COMMODITY = {"gold", "silver", "commodity"}
SATELLITE_CREDIT = {"EMB", "HYG"}

# Issuer snapshots for display. Only adjusted price history enters the optimizer.
FUND_FACTS = {
    "VXUS": {
        "issuer": "Vanguard", "benchmark": "FTSE Global All Cap ex US Index",
        "expense_ratio_pct": 0.05, "inception": "2011-01-26", "as_of": "2026-09-30",
        "holdings_as_of": "2026-09-30",
        "top_holdings": [("TSMC", 4.3), ("Samsung Electronics", 2.3), ("SK hynix", 1.7)],
        "source": "https://workplace.vanguard.com/assets/corp/fund_communications/pdf_publish/us-products/fact-sheet/F3369.pdf",
    },
    "SGOV": {
        "issuer": "iShares", "benchmark": "ICE 0-3 Month US Treasury Securities Index",
        "expense_ratio_pct": 0.09, "inception": "2020-05-26", "as_of": "2026-12-10",
        "holdings_as_of": "2026-12-09",
        "top_holdings": [("US T-Bill 2026-12-22", 9.42), ("US T-Bill 2027-02-02", 8.29),
                         ("US T-Bill 2026-12-15", 8.24)],
        "source": "https://www.ishares.com/us/products/314116/ishares-0-3-month-treasury-bond-etf",
    },
}


class FinanceError(ValueError):
    """An error that can be shown to the user."""


def market_dir():
    return Path(os.environ.get("FINPILOT_MARKET_DIR", str(MARKET_DIR)))


def clean_prices(frame):
    frame = frame.copy()
    frame.index = pd.to_datetime(frame.index, errors="coerce").normalize()
    if frame.index.tz is not None:
        frame.index = frame.index.tz_localize(None)
    if frame.index.has_duplicates or frame.index.hasnans:
        raise FinanceError("The market series contains duplicate or invalid dates.")
    prices = frame.reindex(columns=["adjusted", "close"]).apply(pd.to_numeric, errors="coerce").sort_index()
    prices = prices.where(np.isfinite(prices) & (prices > 0)).dropna(subset=["adjusted"])
    if len(prices) < 2:
        raise FinanceError("The market series contains insufficient valid prices.")
    return prices


@lru_cache(maxsize=64)
def read_cached(path, mtime, size):
    return clean_prices(pd.read_csv(path, index_col="date"))


def load_prices(symbol):
    path = market_dir() / f"{symbol}.csv"
    try:
        stat = path.stat()
        return read_cached(path, stat.st_mtime_ns, stat.st_size)
    except (OSError, ValueError, KeyError, pd.errors.ParserError):
        return None


def available_series():
    return {symbol: prices["adjusted"] for symbol in ASSETS if symbol != "CASH"
            and (prices := load_prices(symbol)) is not None}


def data_status():
    quotes = available_series()
    meta = {}
    try:
        meta = json.loads((market_dir() / "manifest.json").read_text())
    except (OSError, ValueError):
        pass
    per_asset = {symbol: {"start": series.index[0].date().isoformat(),
                          "end": series.index[-1].date().isoformat(), "rows": len(series),
                          "source": meta.get("per_asset", {}).get(symbol, {}).get("source")}
                 for symbol, series in quotes.items()}
    recommendation_quotes = {symbol: series for symbol, series in quotes.items() if symbol not in MANUAL_ONLY_ASSETS}
    end = min(series.index[-1].date() for series in recommendation_quotes.values()) if "VOO" in recommendation_quotes else None
    now = datetime.now(ZoneInfo("America/New_York")).date()
    return {
        "source": meta.get("source", "Unverified local cache") if quotes else None,
        "downloaded_at": meta.get("downloaded_at"), "assets": per_asset,
        "end": end.isoformat() if end else None, "stale": not end or (now - end).days > 7,
        "recommendation_etfs": len(recommendation_quotes),
        "missing": [symbol for symbol in ASSETS if symbol != "CASH" and symbol not in quotes],
    }


def asset_catalog():
    coverage = data_status()["assets"]
    return [{"ticker": s, "name": x[0], "category": x[1], "region": x[2],
             "description": {"en": x[3], "zh": x[4]}, "available": s == "CASH" or s in coverage,
             "manual_only": s in MANUAL_ONLY_ASSETS, "facts": FUND_FACTS.get(s)}
            for s, x in ASSETS.items()]
