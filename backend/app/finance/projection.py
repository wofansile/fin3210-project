"""Forward scenarios and transparent goal matching."""
from math import ceil, exp, log

import numpy as np

PATHS = 5000


def project(portfolio, years, target=None):
    steps = max(1, ceil(years * 12))
    times = np.linspace(0, years, steps + 1)
    dt = years / steps
    mu, sigma = portfolio["expected_return"], portfolio["volatility"]
    rng = np.random.default_rng(2026)
    increments = (mu - sigma**2 / 2) * dt + sigma * np.sqrt(dt) * rng.standard_normal((steps, PATHS))
    paths = portfolio["amount"] * np.exp(np.cumsum(increments, axis=0))
    bands = np.c_[np.repeat(portfolio["amount"], 3), np.quantile(paths, [.10, .50, .90], axis=1)]
    final = paths[-1]
    return {"points": [{"year": float(t), "p10": float(a), "p50": float(b), "p90": float(c)}
                       for t, (a, b, c) in zip(times, bands.T)],
            "median": float(bands[1, -1]), "loss_probability": float(np.mean(final < portfolio["amount"])),
            "target_probability": float(np.mean(final >= target)) if target is not None else None,
            "paths": PATHS, "years": years, "target": target}


def check_goal(profile, risk, portfolio):
    years, amount = profile["years"], profile["amount"]
    target = profile.get("target_amount")
    if target is None and profile.get("target_return") is not None:
        target = amount * (1. + profile["target_return"] / 100.)
    if target is None:
        return {"status": "none", "required_return": None, "target": None, "probability": None, "reasons": []}
    # Extreme targets can mathematically exceed float range at very short horizons.
    log_required = (log(target) - log(amount)) / years
    required = exp(log_required) - 1. if log_required < 700 else None
    probability = project(portfolio, years, target)["target_probability"]
    loss = risk["loss_tolerance"]
    typical_log_growth = portfolio["expected_return"] - portfolio["volatility"]**2 / 2
    above_model = log_required > typical_log_growth + max(.025, portfolio["volatility"] * .35)
    short_and_tight = years < 2 and loss is not None and loss <= .10
    loss_conflict = loss is not None and portfolio["max_drawdown"] > loss + .01
    status = "reasonable"
    if (probability < .20 and above_model) or (short_and_tight and probability < .40 and above_model) or required is None:
        status = "inconsistent"
    elif probability < .55 or above_model or loss_conflict:
        status = "ambitious"
    reasons = [key for key, present in {
        "above_model": above_model, "short_tight": short_and_tight,
        "low_probability": probability < .40, "loss_conflict": loss_conflict,
        "extreme": required is None,
    }.items() if present]
    return {"status": status, "required_return": required, "target": target, "probability": probability,
            "reasons": reasons}
