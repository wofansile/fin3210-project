"""Portfolio estimation, constrained optimization and diagnostics."""
from dataclasses import dataclass
from math import sqrt

import numpy as np
import pandas as pd
from scipy.optimize import linprog, minimize

from .market import (ASSETS, BONDS, COMMODITY, CORE_BONDS, EQUITY, MANUAL_ONLY_ASSETS,
                     SATELLITE_CREDIT, FinanceError, available_series)

SESSIONS = 252
MIN_OBSERVATIONS = 252
RISK_FREE = 0.0
# Equity includes VNQ. Broad aggregate bonds and short Treasuries count toward the defensive minimum.
RISK_LIMITS = {1: (.0, .20, .50, 20), 2: (.10, .40, .35, 10),
               3: (.30, .60, .20, 5), 4: (.50, .80, .10, 2),
               5: (.60, .95, .0, 1)}
OVERLAPS = (
    ("VOO", "VTI"), ("VOO", "QQQ"), ("VTI", "QQQ"), ("VTI", "IWM"),
    ("VXUS", "VWO"), ("VXUS", "VEU"), ("VXUS", "EFA"),
    ("VEU", "VWO"), ("VEU", "EFA"), ("BND", "AGG"),
)
TICKER_CAPS = {
    "CASH": 1., "BND": .50, "AGG": .50, "SGOV": .50, "SHY": .50, "MBB": .20,
    "BNDX": .30, "VEU": .35, "EFA": .25, "QQQ": .25, "IEF": .22, "IWM": .20,
    "VWO": .20, "TIP": .20, "LQD": .18, "GLD": .15, "VNQ": .12, "TLT": .10,
    "XLP": .10, "XLU": .10, "XLV": .10, "DBC": .10, "EMB": .10, "HYG": .08,
    "DBA": .05, "CPER": .05, "USO": .05, "SLV": .05,
}


@dataclass
class Estimate:
    returns: pd.DataFrame
    mean: np.ndarray
    covariance: np.ndarray
    as_of: str
    excluded: list[str]


def validated_weights(weights):
    if not weights or any(symbol not in ASSETS for symbol in weights):
        raise FinanceError("Use a nonempty allocation of supported assets.")
    if any(not np.isfinite(weight) or weight < 0 for weight in weights.values()):
        raise FinanceError("Weights must be finite and nonnegative.")
    total = sum(weights.values())
    if abs(total - 1) > 1e-6:
        raise FinanceError("Portfolio weights must add up to 100%.")
    return {symbol: weight / total for symbol, weight in weights.items() if weight > 0}


def estimate(symbols=None, as_of=None, *, quotes=None, lookback_sessions=3 * SESSIONS):
    quotes = available_series() if quotes is None else quotes
    if "VOO" not in quotes:
        raise FinanceError("The VOO market calendar is unavailable. Refresh the market cache.")
    candidates = [symbol for symbol in ASSETS if symbol not in MANUAL_ONLY_ASSETS] if symbols is None else list(symbols)
    calendar = quotes["VOO"].index
    if as_of is None:
        chosen = [quotes[symbol].index[-1] for symbol in candidates if symbol in quotes]
        if chosen:
            calendar = calendar[calendar <= min(chosen)]
    else:
        cutoff = pd.Timestamp(as_of)
        calendar = calendar[calendar <= cutoff]
    if len(calendar) < MIN_OBSERVATIONS + 1:
        raise FinanceError("This date has too little historical market data.")
    calendar = calendar[-(max(lookback_sessions, MIN_OBSERVATIONS) + 1):]
    series, excluded = {}, []
    for symbol in candidates:
        if symbol == "CASH":
            values = pd.Series(0., index=calendar)
            values.iloc[0] = np.nan
        elif symbol in quotes:
            values = quotes[symbol].reindex(calendar).pct_change(fill_method=None)
        else:
            excluded.append(symbol)
            continue
        if values.count() < MIN_OBSERVATIONS or pd.isna(values.iloc[-1]):
            excluded.append(symbol)
            continue
        series[symbol] = values
    if (symbols is not None and excluded) or not series:
        raise FinanceError("Insufficient aligned history for: " + ", ".join(excluded or candidates))
    returns = pd.DataFrame(series).dropna()
    if len(returns) < MIN_OBSERVATIONS:
        raise FinanceError("These assets have fewer than 252 common daily returns.")
    sample_mean = returns.mean().to_numpy() * SESSIONS
    mean = .50 * sample_mean  # Shrink the noisy historical mean halfway toward zero.
    covariance = returns.cov().to_numpy() * SESSIONS
    covariance = .85 * covariance + .15 * np.diag(np.diag(covariance))
    values, vectors = np.linalg.eigh(covariance)
    covariance = (vectors * np.maximum(values, 0)) @ vectors.T
    if "CASH" in returns:
        cash = returns.columns.get_loc("CASH")
        mean[cash] = 0
        covariance[cash, :] = covariance[:, cash] = 0
    return Estimate(returns, mean, covariance, calendar[-1].date().isoformat(), excluded)


def constraints(symbols, level):
    equity_min, equity_max, bond_min, _ = RISK_LIMITS[level]
    classes = [ASSETS[s][1] for s in symbols]
    equity = np.isin(classes, tuple(EQUITY)).astype(float)
    defensive = np.isin(classes, tuple(CORE_BONDS)).astype(float)
    us = np.isin(classes, ["us_equity"])
    intl = np.isin(classes, ["intl_equity"])
    aggregate_bonds = np.isin(symbols, ["BND", "AGG"])
    rate_sensitive = np.isin(symbols, ["IEF", "TIP", "TLT"])
    commodity = np.isin(classes, tuple(COMMODITY)).astype(float)
    credit = np.isin(symbols, tuple(SATELLITE_CREDIT)).astype(float)
    sector = np.isin(classes, ["defensive_equity"]).astype(float)
    commodity_cap = {1: .05, 2: .10, 3: .15, 4: .20, 5: .25}[level]
    credit_cap = {1: .05, 2: .10, 3: .15, 4: .20, 5: .25}[level]
    bounds = [(0., TICKER_CAPS.get(symbol, .45)) for symbol in symbols]
    return np.vstack([equity, -equity, -defensive, us, intl, aggregate_bonds, rate_sensitive,
                      commodity, credit, sector]), np.array([
        equity_max, -equity_min, -bond_min, min(equity_max, .70), min(equity_max, .40), .50, .30,
        commodity_cap, credit_cap, .25
    ]), bounds


def feasible(weights, matrix, maximum, bounds):
    upper = np.array([bound[1] for bound in bounds])
    return (np.isfinite(weights).all() and abs(weights.sum() - 1.) < 1e-7
            and (weights >= -1e-8).all() and (weights <= upper + 1e-7).all()
            and (matrix @ weights <= maximum + 1e-7).all())


def optimize(model, level):
    symbols = list(model.returns.columns)
    matrix, maximum, bounds = constraints(symbols, level)
    # L1-nearest feasible allocation to a diversified policy benchmark.
    equity_min, equity_max, _, aversion = RISK_LIMITS[level]
    equity = (equity_min + equity_max) / 2
    non_equity = 1 - equity
    benchmark = (
        (("VOO",), .70 * equity),
        (("VXUS", "VEU", "EFA", "VWO"), .30 * equity),
        (("BND", "AGG"), .55 * non_equity),
        (("SGOV", "SHY"), .30 * non_equity),
        (("CASH",), .15 * non_equity),
    )
    base = {}
    for alternatives, weight in benchmark:
        symbol = next((ticker for ticker in alternatives if ticker in symbols), None)
        if symbol is not None:
            base[symbol] = weight
    anchor = np.array([base.get(s, 0.) for s in symbols])
    size = len(symbols)
    eye = np.eye(size)
    baseline = linprog(np.r_[np.zeros(size), np.ones(size)],
                       A_ub=np.vstack([np.c_[matrix, np.zeros((len(matrix), size))],
                                       np.c_[eye, -eye], np.c_[-eye, -eye]]),
                       b_ub=np.r_[maximum, anchor, -anchor],
                       A_eq=[np.r_[np.ones(size), np.zeros(size)]], b_eq=[1.],
                       bounds=bounds + [(0, None)] * size, method="highs")
    if not baseline.success or not feasible(baseline.x[:size], matrix, maximum, bounds):
        raise FinanceError("Available assets cannot satisfy this risk level's portfolio constraints.")
    reference = baseline.x[:size]
    result = minimize(lambda w: -w @ model.mean + aversion / 2 * (w @ model.covariance @ w),
                      reference, jac=lambda w: -model.mean + aversion * model.covariance @ w,
                      method="SLSQP", bounds=bounds,
                      constraints=[{"type": "eq", "fun": lambda w: w.sum() - 1,
                                    "jac": lambda w: np.ones(size)},
                                   {"type": "ineq", "fun": lambda w: maximum - matrix @ w,
                                    "jac": lambda w: -matrix}],
                      options={"maxiter": 350, "ftol": 1e-11})
    failure = None
    weights = result.x
    if not result.success or not feasible(weights, matrix, maximum, bounds):
        weights = reference
        failure = "SLSQP did not return a converged feasible result. Validated policy benchmark used."
    weights = np.where(weights >= 1e-9, weights, 0.)
    weights /= weights.sum()
    if not feasible(weights, matrix, maximum, bounds):
        raise FinanceError("The optimizer could not validate its final weights.")
    return dict(zip(symbols, map(float, weights))), failure


def drawdown(values):
    values = np.asarray(values, dtype=float)
    return values / np.maximum.accumulate(values) - 1.


def return_statistics(returns):
    if len(returns) < 2:
        return {"volatility": None, "sharpe": None}
    excess = np.asarray(returns, dtype=float) - RISK_FREE
    deviation = excess.std(ddof=1)
    return {"volatility": float(deviation * sqrt(SESSIONS)),
            "sharpe": float(excess.mean() / deviation * sqrt(SESSIONS)) if deviation > 1e-12 else None}


def diagnostics(weights, model, risk):
    # The raw pairwise correlation uses the same aligned window, independent of shrinkage.
    symbols = list(weights)
    noncash = [s for s in symbols if s != "CASH"]
    raw_corr = model.returns[noncash].corr()
    corr = [[float(value) if np.isfinite(value) else None for value in row]
            for row in raw_corr.to_numpy()]
    pairs = [{"assets": [a, b], "correlation": corr[i][j]}
             for i, a in enumerate(noncash) for j, b in enumerate(noncash) if j > i
             and corr[i][j] is not None and corr[i][j] >= .85]
    groups, regions = {}, {}
    for symbol, weight in weights.items():
        category, region = ASSETS[symbol][1:3]
        groups[category] = groups.get(category, 0.) + weight
        regions[region] = regions.get(region, 0.) + weight
    equity = sum(groups.get(c, 0.) for c in EQUITY)
    bonds = sum(groups.get(c, 0.) for c in BONDS)
    levels = RISK_LIMITS[risk["level"]]
    matrix, maximum, bounds = constraints(symbols, risk["level"])
    vector = np.array(list(weights.values()))
    fits_policy = bool(feasible(vector, matrix, maximum, bounds))
    maximum_drawdown = abs(min(drawdown(np.r_[1., (1. + model.returns[symbols].to_numpy() @ vector).cumprod()])))
    loss = risk["loss_tolerance"]
    if equity > levels[1] + .10 or (loss == 0 and maximum_drawdown > .001):
        compatibility = "mismatch"
    elif not fits_policy or (loss is not None and maximum_drawdown > loss):
        compatibility = "review"
    else:
        compatibility = "appropriate"
    ordered = sorted(weights.items(), key=lambda pair: pair[1], reverse=True)
    return {"largest": {"ticker": ordered[0][0], "weight": ordered[0][1]},
            "top_three": sum(w for _, w in ordered[:3]),
            "hhi": sum(w*w for w in weights.values()), "equity": equity, "bonds": bonds,
            "classes": groups, "regions": regions, "correlation": corr,
            "correlation_assets": noncash, "correlated_pairs": pairs,
            "overlap": [list(pair) for pair in OVERLAPS if all(s in weights for s in pair)],
            "compatibility": compatibility, "fits_policy": fits_policy}


def build_portfolio(model, weights, risk, amount, fallback=None):
    weights = validated_weights(weights)
    vector = np.array([weights.get(s, 0.) for s in model.returns.columns])
    historical = model.returns.to_numpy() @ vector
    daily_risk = return_statistics(historical)
    allocations = [{"ticker": s, "name": ASSETS[s][0], "category": ASSETS[s][1],
                    "description": {"en": ASSETS[s][3], "zh": ASSETS[s][4]},
                    "weight": w, "amount": amount * w}
                   for s, w in sorted(weights.items(), key=lambda pair: -pair[1])]
    return {"weights": weights, "allocations": allocations, "amount": amount,
            "expected_return": float(vector @ model.mean),
            "volatility": float(sqrt(max(0., vector @ model.covariance @ vector))),
            "sharpe": daily_risk["sharpe"],
            "max_drawdown": float(-min(drawdown(np.r_[1., (1. + historical).cumprod()]))),
            "diagnostics": diagnostics(weights, model, risk), "as_of": model.as_of,
            "data_start": model.returns.index[0].date().isoformat(),
            "data_end": model.returns.index[-1].date().isoformat(),
            "observations": len(model.returns), "excluded": model.excluded, "fallback": fallback}


def recommend(risk, amount, as_of=None, *, quotes=None):
    model = estimate(as_of=as_of, quotes=quotes)
    weights, reason = optimize(model, risk["level"])
    return build_portfolio(model, weights, risk, amount, reason)


def analyze(weights, risk, amount, as_of=None, *, quotes=None):
    weights = validated_weights(weights)
    model = estimate(list(weights), as_of, quotes=quotes)
    return build_portfolio(model, weights, risk, amount)
