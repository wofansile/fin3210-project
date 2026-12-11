"""Walk-forward, out-of-sample validation for the risk-band optimizer.

Each rebalance uses only market sessions strictly before the rebalance date.
The resulting weights are then held until the next scheduled rebalance, so the
test window is never used to fit the allocation.
"""
from datetime import date

import numpy as np
import pandas as pd

from .market import ASSETS, FinanceError, available_series
from .portfolio import MIN_OBSERVATIONS, RISK_LIMITS, SESSIONS, estimate, optimize
from .risk import RISK_NAMES


def _rebalance_dates(calendar, start, end, months):
    first = calendar[calendar >= start]
    if not len(first):
        return []
    dates = [first[0]]
    anchor = first[0].normalize().replace(day=1)
    while True:
        anchor = anchor + pd.DateOffset(months=months)
        if anchor > end:
            break
        position = calendar.searchsorted(anchor)
        if position >= len(calendar):
            break
        day = calendar[position]
        if day > end:
            break
        if day > dates[-1]:
            dates.append(day)
    return dates


def _metrics(values, dates):
    values = np.asarray(values, dtype=float)
    dates = pd.DatetimeIndex(dates)
    years = max((dates[-1] - dates[0]).days / 365.25, 1 / 365.25)
    changes = values[1:] / values[:-1] - 1 if len(values) > 1 else np.array([])
    deviation = changes.std(ddof=1) if len(changes) > 1 else 0.0
    drawdowns = values / np.maximum.accumulate(values) - 1
    return {
        "total_return": float(values[-1] / values[0] - 1),
        "annualized_return": float((values[-1] / values[0]) ** (1 / years) - 1),
        "volatility": float(deviation * np.sqrt(SESSIONS)),
        "sharpe": (float(changes.mean() / deviation * np.sqrt(SESSIONS))
                   if deviation > 1e-12 else None),
        "max_drawdown": float(-drawdowns.min()),
        "wealth_multiple": float(values[-1] / values[0]),
    }


def _yearly(curve, key):
    frame = pd.DataFrame(curve).set_index("date")
    frame.index = pd.to_datetime(frame.index)
    grouped = frame[key].groupby(frame.index.year)
    return grouped.last() / grouped.first() - 1


def _fit(quotes, calendar, day, level, train_years):
    cutoff = calendar[calendar < day]
    if len(cutoff) <= MIN_OBSERVATIONS:
        raise FinanceError("The training window is shorter than one trading year. Choose a later start date.")
    model = estimate(as_of=cutoff[-1].date().isoformat(), quotes=quotes,
                     lookback_sessions=max(train_years, 1) * SESSIONS)
    weights, fallback = optimize(model, level)
    weights = {symbol: weight for symbol, weight in weights.items() if weight > 1e-9}
    return model, cutoff[-1], weights, fallback


def run_backtest(risk_level, start=None, end=None, train_years=3, rebalance_months=6,
                 cost_bps=10, initial=10000, *, quotes=None):
    """Fit on trailing data and hold out-of-sample until the next rebalance."""
    quotes = available_series() if quotes is None else quotes
    if "VOO" not in quotes:
        raise FinanceError("VOO benchmark data is unavailable.")
    if risk_level not in RISK_LIMITS:
        raise FinanceError("Choose a risk level from C1 to C5.")
    if not 1 <= train_years <= 5:
        raise FinanceError("The training window must be between one and five years.")
    if not 1 <= rebalance_months <= 24:
        raise FinanceError("The rebalance interval must be between one and 24 months.")
    if not 0 <= cost_bps <= 200:
        raise FinanceError("Trading costs must be between 0 and 200 basis points.")
    if not 100 <= initial <= 1e9:
        raise FinanceError("The starting amount must be between $100 and $1 billion.")

    calendar = quotes["VOO"].index
    start = pd.Timestamp(start) if start is not None else None
    end = pd.Timestamp(end) if end is not None else calendar[-1]
    if end > calendar[-1]:
        end = calendar[-1]
    if start is None:
        # Leave room for the requested training window and the first test year.
        position = min(len(calendar) - 1, max(0, train_years * SESSIONS))
        start = calendar[position]
    if start >= end:
        raise FinanceError("The test period must end after it starts.")
    sessions = calendar[(calendar >= start) & (calendar <= end)]
    if len(sessions) < 63:
        raise FinanceError("The test period needs at least three months of trading sessions.")

    dates = _rebalance_dates(calendar, start, end, rebalance_months)
    if not dates:
        raise FinanceError("No rebalance date fits inside this test period.")
    rebalance_set = set(dates)
    returns = pd.DataFrame({symbol: series.reindex(calendar).pct_change(fill_method=None)
                            for symbol, series in quotes.items()})
    returns["CASH"] = 0.0

    strategy = float(initial)
    voo_value = float(initial)
    balanced = float(initial)
    strategy_positions = {}
    balanced_positions = {"VOO": .6 * initial, "BND": .4 * initial}
    weights = {}
    rebalances = []
    latest = None
    curve = []

    missing_returns = 0

    def change(symbol):
        nonlocal missing_returns
        value = returns.at[session, symbol]
        if not np.isfinite(value):
            missing_returns += 1
            return 0.0
        return float(value)

    for index, session in enumerate(sessions):
        if index:
            for symbol in list(strategy_positions):
                strategy_positions[symbol] *= 1 + change(symbol)
            strategy = sum(strategy_positions.values())
            voo_value *= 1 + change("VOO")
            for symbol in list(balanced_positions):
                balanced_positions[symbol] *= 1 + change(symbol)
            balanced = sum(balanced_positions.values())

        if session in rebalance_set:
            model, cutoff, new_weights, fallback = _fit(quotes, calendar, session, risk_level, train_years)
            total = strategy
            target = {symbol: total * weight for symbol, weight in new_weights.items()}
            turnover = .5 * sum(abs(target.get(symbol, 0.) - strategy_positions.get(symbol, 0.))
                                for symbol in set(target) | set(strategy_positions)) / total
            strategy = total * (1 - turnover * cost_bps / 10000)
            strategy_positions = {symbol: strategy * weight for symbol, weight in new_weights.items()}
            # Rebalance the 60/40 benchmark on the same schedule and cost basis.
            total = balanced
            target = {"VOO": total * .6, "BND": total * .4}
            turnover_b = .5 * sum(abs(target.get(symbol, 0.) - balanced_positions.get(symbol, 0.))
                                  for symbol in set(target) | set(balanced_positions)) / total
            balanced = total * (1 - turnover_b * cost_bps / 10000)
            balanced_positions = {"VOO": balanced * .6, "BND": balanced * .4}
            weights = new_weights
            latest = {"date": session.date().isoformat(), "cutoff": cutoff.date().isoformat(),
                      "weights": weights, "fallback": fallback}
            rebalances.append({
                "date": session.date().isoformat(), "cutoff": cutoff.date().isoformat(),
                "turnover": float(turnover), "cost_bps": float(cost_bps),
                "weights": weights,
                "top": [{"ticker": symbol, "weight": weight}
                        for symbol, weight in sorted(weights.items(), key=lambda pair: -pair[1])[:6]],
                "holdings": len(weights),
                "assets_available": len(model.returns.columns),
                "fallback": fallback,
            })

        curve.append({"date": session.date().isoformat(), "strategy": float(strategy),
                      "voo": float(voo_value), "balanced": float(balanced)})

    if latest is None:
        raise FinanceError("The backtest did not produce a rebalance.")

    dates_index = [pd.Timestamp(row["date"]) for row in curve]
    metrics = {key: _metrics([row[key] for row in curve], dates_index)
               for key in ("strategy", "voo", "balanced")}
    yearly = {}
    for key in ("strategy", "voo", "balanced"):
        yearly[key] = _yearly(curve, key)
    years = sorted(set().union(*[set(series.index) for series in yearly.values()]))
    yearly_rows = []
    for year in years:
        yearly_rows.append({
            "year": int(year),
            "strategy": (float(yearly["strategy"][year]) if year in yearly["strategy"].index else None),
            "voo": (float(yearly["voo"][year]) if year in yearly["voo"].index else None),
            "balanced": (float(yearly["balanced"][year]) if year in yearly["balanced"].index else None),
        })

    for key in ("strategy", "voo", "balanced"):
        metrics[key]["excess_vs_voo"] = metrics[key]["annualized_return"] - metrics["voo"]["annualized_return"]
    metrics["strategy"]["excess_vs_balanced"] = (metrics["strategy"]["annualized_return"]
                                                 - metrics["balanced"]["annualized_return"])

    return {
        "risk_level": risk_level,
        "risk_name": RISK_NAMES[risk_level],
        "start": sessions[0].date().isoformat(),
        "end": sessions[-1].date().isoformat(),
        "requested_start": start.date().isoformat(),
        "requested_end": end.date().isoformat(),
        "training_years": train_years,
        "rebalance_months": rebalance_months,
        "cost_bps": cost_bps,
        "initial": float(initial),
        "sessions": len(sessions),
        "coverage": {"assets": len(latest["weights"]),
                     "available_at_last_fit": rebalances[-1]["assets_available"],
                     "rebalances": len(rebalances),
                     "missing_return_days": missing_returns,
                     "first": sessions[0].date().isoformat(),
                     "last": sessions[-1].date().isoformat()},
        "metrics": metrics,
        "yearly": yearly_rows,
        "curve": curve,
        "rebalances": rebalances,
        "latest": latest,
        "notes": [
            "Each allocation is fitted only on sessions strictly before its rebalance date.",
            "Portfolio and 60/40 benchmark pay the same turnover cost at each rebalance.",
            "VOO is a buy-and-hold total-return benchmark with no explicit fees.",
            "Past out-of-sample results do not guarantee future performance.",
        ],
    }
