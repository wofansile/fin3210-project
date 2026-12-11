from datetime import date
from math import sqrt

import numpy as np
import pandas as pd
import pytest

from backend.app.finance.market import FinanceError, available_series, clean_prices
from backend.app.finance.portfolio import (RISK_LIMITS, analyze, build_portfolio, constraints, drawdown,
                                           estimate, feasible, optimize, recommend, return_statistics)
from backend.app.finance.projection import check_goal, project
from backend.app.finance.backtest import run_backtest
from backend.app.finance.replay import advance_cursor, create_replay, public_replay
from backend.app.finance.risk import DEFINITIONS, assess


def answers(choice=3):
    return {question[0]: choice for question in DEFINITIONS}


def test_risk_score_and_experience_invariance():
    high = assess(answers(4), 12)
    novice = assess({**answers(4), "experience": 0}, 12)
    assert high["level"] == novice["level"] == 5
    assert high["raw_score"] == novice["raw_score"] == 100
    assert assess(answers(0), 1)["level"] == 1


@pytest.mark.parametrize(("patch", "years", "level"), [
    ({"principal": 0}, 12, 1), ({"loss": 1}, 12, 2), ({"loss": 2}, 12, 3),
    ({}, .5, 2), ({"withdrawal": 0}, 2, 1),
])
def test_risk_caps(patch, years, level):
    result = assess({**answers(4), **patch}, years)
    assert result["level"] == level
    assert result["reasons"]


def test_risk_rejects_missing_answers():
    with pytest.raises(FinanceError, match="nine"):
        assess({"loss": 4}, 10)


def test_price_validation_uses_adjusted_series_without_filling_missing_values():
    index = pd.to_datetime(["2024-02-01", "2024-02-02", "2024-02-05", "2024-02-06"])
    data = pd.DataFrame({"adjusted": [100, np.nan, -1, 101]}, index=index)
    final = clean_prices(data)
    assert list(final["adjusted"]) == [100, 101]
    assert final["close"].isna().all()
    with pytest.raises(FinanceError, match="duplicate"):
        clean_prices(pd.concat([data, data]))


def test_drawdown_and_annualization():
    assert drawdown([100, 125, 100, 115]).tolist() == pytest.approx([0, 0, -.20, -.08])
    stats = return_statistics([.01, .02, .03])
    assert stats["volatility"] == pytest.approx(.01 * sqrt(252))
    assert stats["sharpe"] == pytest.approx(2 * sqrt(252))
    assert return_statistics([0, 0])["sharpe"] is None


@pytest.mark.parametrize("level", sorted(RISK_LIMITS))
def test_optimization_is_feasible_for_every_risk_band(level):
    typed_risk = {"level": level, "loss_tolerance": .10}
    model = estimate()
    weights, reason = optimize(model, level)
    assert not reason
    matrix, maximum, bounds = constraints(list(model.returns.columns), level)
    assert feasible(np.array(list(weights.values())), matrix, maximum, bounds)
    result = build_portfolio(model, weights, typed_risk, 10000)
    assert sum(result["weights"].values()) == pytest.approx(1)
    assert all(w >= 0 for w in result["weights"].values())
    assert sum(row["amount"] for row in result["allocations"]) == pytest.approx(10000)


def test_optimization_fallback_is_feasible(monkeypatch):
    from scipy.optimize import OptimizeResult
    from backend.app.finance import portfolio
    monkeypatch.setattr(portfolio, "minimize", lambda *a, **k: OptimizeResult(x=np.ones(2), success=False))
    result = recommend({"level": 2, "loss_tolerance": .05}, 1000)
    assert result["fallback"]
    assert result["diagnostics"]["fits_policy"]


def test_manual_concentration_overlap_and_correlations():
    result = analyze({"VOO": .6, "QQQ": .3, "CASH": .1}, {"level": 2, "loss_tolerance": .05}, 1000)
    d = result["diagnostics"]
    assert d["hhi"] == pytest.approx(.46)
    assert d["largest"] == {"ticker": "VOO", "weight": .6}
    assert d["equity"] == pytest.approx(.9)
    assert d["compatibility"] == "mismatch"
    assert ["VOO", "QQQ"] in d["overlap"]
    assert d["correlation"][0][0] == pytest.approx(1.0)
    assert "CASH" not in d["correlation_assets"]


@pytest.mark.parametrize("weights", [{}, {"VOO": .6}, {"VOO": 1.1, "CASH": -.1}, {"VOO": float("nan")}])
def test_invalid_weights(weights):
    with pytest.raises(FinanceError):
        analyze(weights, {"level": 2, "loss_tolerance": .05}, 1000)


def test_cash_and_missing_data():
    result = analyze({"CASH": 1.}, {"level": 1, "loss_tolerance": 0}, 1000)
    assert result["volatility"] == result["expected_return"] == result["max_drawdown"] == 0
    assert result["sharpe"] is None
    with pytest.raises(FinanceError, match="calendar"):
        estimate(quotes={})
    with pytest.raises(FinanceError, match="Insufficient"):
        estimate(["SGOV"], as_of="2018-07-01")


def test_required_return_matches_example_and_handles_no_target():
    portfolio = {"amount": 10000, "expected_return": .08, "volatility": .12, "max_drawdown": .10}
    profile = {"amount": 10000, "target_amount": 12000, "years": .5}
    risk = {"level": 2, "loss_tolerance": .05}
    goal = check_goal(profile, risk, portfolio)
    assert goal["required_return"] == pytest.approx(.44)
    assert goal["status"] == "inconsistent"
    assert check_goal({**profile, "target_amount": None, "target_return": 20}, risk, portfolio) == goal
    assert check_goal({**profile, "target_amount": None}, risk, portfolio)["probability"] is None


def test_projection_is_reproducible_and_has_ordered_quantiles():
    p = {"amount": 10000, "expected_return": .06, "volatility": .12}
    q = project(p, .5, 10500)
    assert q == project(p, .5, 10500)
    assert q["paths"] == 5000 and len(q["points"]) == 7
    assert q["points"][0]["p10"] == 10000
    assert q["points"][-1]["year"] == .5
    assert all(point["p10"] <= point["p50"] <= point["p90"] for point in q["points"])
    assert 0 < q["loss_probability"] < 1 and 0 < q["target_probability"] < 1
    assert project({**p, "expected_return": 0, "volatility": 0}, 1)["median"] == 10000


def test_replay_weights_are_invariant_to_changes_after_training_cutoff():
    quotes = available_series()
    risk = {"level": 3, "loss_tolerance": .10}
    base = create_replay(10000, date(2025, 8, 1), 6, {}, risk, "historical", quotes=quotes)
    altered = {symbol: data.copy() for symbol, data in quotes.items()}
    for series in altered.values():
        series.loc["2025-08-04":] *= 2
    changed = create_replay(10000, date(2025, 8, 1), 6, {}, risk, "historical", quotes=altered)
    assert base["portfolio"]["as_of"] < base["start"]
    assert base["portfolio"]["weights"] == changed["portfolio"]["weights"]
    assert base["records"][-1]["value"] != changed["records"][-1]["value"]
    assert public_replay(base, 0)["current"]["value"] == pytest.approx(10000)
    assert public_replay(base, 0)["current"]["benchmark"] == pytest.approx(10000)
    complete = public_replay(base, len(base["records"]) - 1)
    assert complete["current"]["value"] == pytest.approx(sum(h["value"] for h in complete["holdings"]))
    assert sum(h["pnl"] for h in complete["holdings"]) == pytest.approx(complete["profit_loss"])
    assert complete["annualized_return"] is None
    assert advance_cursor(base["records"], 0, "day") == 1
    assert advance_cursor(base["records"], 0, "week") > 1


def test_backtest_uses_only_pre_rebalance_data():
    quotes = available_series()
    base = run_backtest(3, "2019-01-01", "2021-01-01", 2, 6, 10, quotes=quotes)
    altered = {symbol: data.copy() for symbol, data in quotes.items()}
    for series in altered.values():
        series.loc["2019-01-02":] *= 1.5
    changed = run_backtest(3, "2019-01-01", "2021-01-01", 2, 6, 10, quotes=altered)
    assert base["rebalances"][0]["weights"] == changed["rebalances"][0]["weights"]
    assert base["metrics"]["strategy"]["total_return"] != changed["metrics"]["strategy"]["total_return"]
    assert base["metrics"]["strategy"]["annualized_return"] != base["metrics"]["voo"]["annualized_return"]
    assert all(np.isfinite(row[key]) for row in base["curve"] for key in ("strategy", "voo", "balanced"))
    assert base["coverage"]["missing_return_days"] >= 0


def test_backtest_rejects_short_or_invalid_windows():
    with pytest.raises(FinanceError):
        run_backtest(6, "2019-01-01", "2021-01-01")
    with pytest.raises(FinanceError):
        run_backtest(3, "2021-01-01", "2021-02-01")


def test_replay_rejects_out_of_range():
    risk = {"level": 3, "loss_tolerance": .10}
    with pytest.raises(FinanceError, match="historical period"):
        create_replay(10000, "2090-01-01", 6, {}, risk, "historical")


def test_expanded_universe_has_valid_series_and_respects_group_caps():
    added = {"IWM", "EFA", "VEU", "AGG", "SHY", "IEF", "TIP", "LQD", "VXUS", "SGOV"}
    commodities = {"DBC", "DBA", "CPER", "USO", "SLV"}
    bonds = {"BNDX", "EMB", "HYG", "MBB"}
    sectors = {"XLP", "XLU", "XLV"}
    quotes = available_series()
    assert added | commodities | bonds | sectors <= quotes.keys()
    for ticker in added | commodities | bonds | sectors:
        assert len(quotes[ticker]) >= 3 * 252
    model = estimate(quotes=quotes)
    assert added <= set(model.returns.columns)
    assert "VTI" not in model.returns
    for level in range(1, 6):
        weights, _ = optimize(model, level)
        assert sum(weights[s] for s in ("BND", "AGG")) <= .50 + 1e-7
        assert sum(weights[s] for s in ("IEF", "TIP", "TLT")) <= .30 + 1e-7
        assert sum(weights[s] for s in commodities) <= {1: .05, 2: .10, 3: .15, 4: .20, 5: .25}[level] + 1e-7
        assert sum(weights[s] for s in ("EMB", "HYG")) <= {1: .05, 2: .10, 3: .15, 4: .20, 5: .25}[level] + 1e-7
    c2 = {"level": 2, "loss_tolerance": .1}
    diagnostics = analyze({"VTI": .10, "BND": .27, "AGG": .30, "SHY": .33}, c2, 10000)["diagnostics"]
    assert ["BND", "AGG"] in diagnostics["overlap"]
    assert diagnostics["fits_policy"] is False
