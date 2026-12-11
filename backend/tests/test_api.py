from pathlib import Path
from unittest.mock import Mock

from fastapi.testclient import TestClient
import pytest

from backend.app import assistant, db
from backend.app.finance.market import market_dir
from backend.app.finance.risk import DEFINITIONS
from backend.app.main import app

ACCOUNT = {"name": "Test Learner", "email": "learner@example.test", "password": "some-password"}
INVESTMENT = {"amount": 10000, "years": 5, "objective": "balanced", "experience": "new", "target_amount": 13000}
ANSWERS = {row[0]: 3 for row in DEFINITIONS}
REPLAY = {"source": "historical", "amount": 10000, "start": "2025-08-01", "months": 1}


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("FINPILOT_DB", str(tmp_path / "test.sqlite3"))
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.setenv("FINPILOT_ALLOW_RESET", "1")
    with TestClient(app, base_url="http://127.0.0.1:8000", client=("127.0.0.1", 34567)) as session:
        yield session


def load_recommendation(client):
    assert client.post("/api/risk/assess", json={"investment": INVESTMENT, "answers": ANSWERS}).status_code == 200
    response = client.post("/api/portfolio/recommend")
    assert response.status_code == 201, response.text
    return response.json()["portfolio"]


def test_guest_registration_signin_and_ownership(client):
    assert client.get("/api/profile").json() == {"user": None}
    assert client.post("/api/auth/guest").status_code == 201
    portfolio = load_recommendation(client)
    assert client.post("/api/auth/register", json=ACCOUNT).status_code == 201
    assert client.get("/api/portfolio/" + portfolio["id"]).status_code == 404
    assert client.post("/api/auth/register", json=ACCOUNT).status_code == 409
    with db.database() as conn:
        stored = conn.execute("SELECT password FROM users WHERE email=?", (ACCOUNT["email"],)).fetchone()[0]
    assert ACCOUNT["password"] not in stored
    assert client.post("/api/auth/logout").status_code == 200
    assert client.post("/api/auth/login", json={**ACCOUNT, "password": "wrong-password"}).status_code == 401
    assert client.post("/api/auth/login", json=ACCOUNT).status_code == 200
    assert client.get("/api/profile").json()["user"]["email"] == ACCOUNT["email"]


def test_advisor_adjustment_and_goal(client):
    client.post("/api/auth/guest")
    assert client.post("/api/risk/assess", json={"investment": {**INVESTMENT, "amount": -100}, "answers": ANSWERS}).status_code == 422
    assert client.post("/api/risk/assess", json={"investment": INVESTMENT, "answers": {}}).status_code == 422
    portfolio = load_recommendation(client)
    response = client.post("/api/portfolio/adjust", json={"portfolio_id": portfolio["id"], "weights": {"VOO": .5, "QQQ": .2, "CASH": .3}})
    assert response.status_code == 201, response.text
    manual = response.json()
    assert manual["kind"] == "adjusted"
    assert manual["original_id"] == portfolio["id"]
    assert client.get("/api/profile").json()["portfolio"]["id"] == manual["id"]
    assert client.get("/api/portfolio/" + portfolio["id"]).json() == portfolio
    assert client.post(f"/api/portfolio/{manual['id']}/reset-allocation").json()["id"] == portfolio["id"]
    assert client.get("/api/profile").json()["portfolio"]["id"] == portfolio["id"]
    assert len(client.get("/api/portfolio/list").json()) == 2
    goal = client.post("/api/goals/check", json={"target_amount": 30000}).json()
    assert goal["status"] in {"ambitious", "inconsistent"}
    projection = client.post("/api/projection/monte-carlo", json={"portfolio_id": manual["id"], "years": 1})
    assert projection.status_code == 200, projection.text
    assert projection.json()["target_probability"] is not None


def test_backtest_endpoint_requires_a_session_and_returns_walk_forward_metrics(client):
    assert client.post("/api/backtest/run", json={}).status_code == 401
    client.post("/api/auth/guest")
    response = client.post("/api/backtest/run", json={
        "risk_level": 3, "start": "2020-01-01", "end": "2022-01-01",
        "train_years": 2, "rebalance_months": 6, "cost_bps": 10,
    })
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["coverage"]["rebalances"] >= 3
    assert result["metrics"]["strategy"]["annualized_return"] is not None
    assert result["metrics"]["voo"]["annualized_return"] is not None
    assert len(result["curve"]) > 400
    assert result["latest"]["weights"]


def test_replay_versioning_review_membership_and_preservation(client):
    client.post("/api/auth/guest")
    portfolio = load_recommendation(client)
    run = client.post("/api/simulation/create", json=REPLAY).json()
    sid = run["id"]
    assert run["cursor"] == 0 and len(run["history"]) == 1
    assert run["portfolio"]["as_of"] < run["start"]
    assert client.post("/api/simulation/create", json=REPLAY).status_code == 409
    assert client.post(f"/api/simulation/{sid}/review").status_code == 409
    advanced = client.post(f"/api/simulation/{sid}/advance", json={"step": "day", "revision": 0}).json()
    assert advanced["cursor"] == 1 and advanced["revision"] == 1
    assert client.post(f"/api/simulation/{sid}/advance", json={"step": "day", "revision": 0}).json() == advanced
    restarted = client.post(f"/api/simulation/{sid}/restart").json()
    assert restarted["id"] == sid and restarted["cursor"] == 0
    complete = client.post(f"/api/simulation/{sid}/advance", json={"step": "month", "revision": restarted["revision"]}).json()
    assert complete["complete"] and complete["cursor"] > 0
    review = client.post(f"/api/simulation/{sid}/review").json()
    assert review["review"]["return"] == complete["current"]["return"]
    assert review["membership"]["tier"] == "Pro"
    assert review["membership"]["simulation_limit"] == 5
    assert client.post(f"/api/simulation/{sid}/review").json()["membership"]["pro_until"] == review["membership"]["pro_until"]
    assert client.post("/api/portfolio/recommend").json()["portfolio"]["id"] != portfolio["id"]
    assert client.get("/api/simulation/" + sid).json()["history"] == complete["history"]
    assert client.post(f"/api/simulation/{sid}/restart").json()["id"] != sid
    assert client.get("/api/simulation/" + sid).json()["complete"]


def test_rewards_and_transaction_idempotency(client):
    client.post("/api/auth/guest")
    assert client.post("/api/rewards/redeem", json={"reward": "pro7"}).status_code == 409
    assert client.post("/api/challenge/sample-reward").status_code == 409
    assert client.post("/api/challenge/join", json={"style": "assisted"}).status_code == 200
    assert client.post("/api/challenge/sample-reward").json()["balance"] == 500
    assert client.post("/api/challenge/sample-reward").json()["balance"] == 500
    receipt = client.post("/api/rewards/redeem", json={"reward": "pro7"}).json()
    assert receipt["balance"] == 0 and receipt["membership"]["tier"] == "Pro"
    ledger = client.get("/api/rewards/balance").json()
    assert len(ledger["transactions"]) == 2 and len(ledger["redemptions"]) == 1
    leaderboard = client.get("/api/challenge/leaderboard").json()
    assert [p["score"] for p in leaderboard] == sorted((p["score"] for p in leaderboard), reverse=True)


def test_offline_chat_and_limit_survives_partial_reset(client, monkeypatch):
    monkeypatch.setenv("FINPILOT_FREE_CHAT_LIMIT", "1")
    client.post("/api/auth/guest")
    result = client.post("/api/ai/chat", json={"text": "What is a drawdown?"}).json()
    assert result["mode"] == "rules" and "peak-to-trough" in result["answer"]
    assert len(client.get("/api/ai/history").json()) == 1
    assert client.delete("/api/ai/history").status_code == 200
    assert client.get("/api/ai/history").json() == []
    assert client.post("/api/ai/chat", json={"text": "What are bonds?"}).status_code == 429


def test_llm_contract_and_timeout_fallback(monkeypatch):
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    monkeypatch.setenv("LLM_BASE_URL", "https://example.test/v1")
    monkeypatch.setenv("LLM_MODEL", "example-model")
    transport = Mock()
    transport.return_value.json.return_value = {"choices": [{"message": {"content": "An explanation."}}]}
    monkeypatch.setattr(assistant.httpx, "post", transport)
    assert assistant.explain("hello", "en", {"portfolio": None})["mode"] == "llm"
    actual = transport.call_args
    assert actual.args[0] == "https://example.test/v1/chat/completions"
    assert actual.kwargs["json"]["model"] == "example-model"
    transport.side_effect = assistant.httpx.ReadTimeout("simulated timeout")
    assert assistant.explain("bonds", "zh", {})["mode"] == "rules"


def test_reset_twice_preserves_market_and_restarts_from_empty(client):
    path = Path(market_dir() / "VOO.csv")
    before = path.stat().st_mtime_ns
    assert client.post("/api/settings/reset-all").status_code == 401
    for _ in range(2):
        assert client.post("/api/auth/register", json=ACCOUNT).status_code == 201
        assert client.put("/api/profile/preferences", json={"language": "zh", "theme": "dark"}).status_code == 200
        load_recommendation(client)
        assert client.post("/api/simulation/create", json=REPLAY).status_code == 201
        assert client.post("/api/ai/chat", json={"text": "Goal?"}).status_code == 200
        client.post("/api/challenge/join", json={"style": "assisted"})
        client.post("/api/challenge/sample-reward")
        client.post("/api/rewards/redeem", json={"reward": "pro7"})
        assert client.post("/api/settings/reset-all", headers={"Origin": "https://example.test"}).status_code == 403
        assert client.post("/api/settings/reset-all").status_code == 200
        assert client.get("/api/profile").json() == {"user": None}
        assert path.stat().st_mtime_ns == before
        with db.database() as conn:
            for table in ("users", "sessions", "profiles", "preferences", "portfolios",
                          "active_portfolios", "simulations", "chat", "ai_usage", "memberships",
                          "challenges", "points", "redemptions"):
                assert conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == 0
    assert client.post("/api/auth/guest").status_code == 201
    profile = client.get("/api/profile").json()
    assert profile["membership"]["tier"] == "Free" and profile["points"] == 0
    assert profile["investment"] is profile["portfolio"] is None
    assert profile["preferences"] == {"language": "en", "theme": "light"}


def test_hosted_https_guest_workflow_and_disabled_reset(tmp_path, monkeypatch):
    monkeypatch.setenv("FINPILOT_DB", str(tmp_path / "demo.sqlite3"))
    monkeypatch.setenv("FINPILOT_HOSTED", "1")
    monkeypatch.setenv("FINPILOT_ALLOW_RESET", "1")
    monkeypatch.setenv("LLM_API_KEY", "")
    origin = "https://finpilot-demo.onrender.com"
    monkeypatch.setenv("RENDER_EXTERNAL_URL", origin)
    with TestClient(app, base_url=origin, client=("127.0.0.1", 34567)) as web:
        assert web.post("/api/auth/guest").status_code == 403
        assert web.post("/api/auth/guest", headers={"Origin": "https://example.org"}).status_code == 403
        web.headers["Origin"] = origin
        guest = web.post("/api/auth/guest")
        assert guest.status_code == 201
        cookie = guest.headers["Set-Cookie"].lower()
        assert "secure" in cookie and "httponly" in cookie and "samesite=strict" in cookie
        profile = web.get("/api/profile")
        assert profile.headers["Cache-Control"] == "no-store"
        assert profile.json()["reset_allowed"] is False
        assert web.post("/api/settings/reset-all").status_code == 403
        portfolio = load_recommendation(web)
        adjusted = web.post("/api/portfolio/adjust", json={"portfolio_id": portfolio["id"],
                            "weights": {"VOO": .6, "QQQ": .1, "BND": .3}})
        assert adjusted.status_code == 201
        projection = web.post("/api/projection/monte-carlo", json={"portfolio_id": adjusted.json()["id"], "years": 3})
        assert projection.json()["paths"] == 5000
        replay = web.post("/api/simulation/create", json=REPLAY)
        assert replay.status_code == 201
        sid = replay.json()["id"]
        assert web.post(f"/api/simulation/{sid}/advance", json={"step": "month", "revision": 0}).json()["complete"]
        assert web.post(f"/api/simulation/{sid}/review").json()["membership"]["tier"] == "Pro"
        assert web.post("/api/ai/chat", json={"text": "What are bonds?"}).json()["mode"] == "rules"
        assert web.post("/api/challenge/join", json={"style": "assisted"}).status_code == 200
        assert web.post("/api/challenge/sample-reward").json()["balance"] == 500
        assert web.post("/api/rewards/redeem", json={"reward": "pro7"}).status_code == 201


def test_adjustments_accept_the_expanded_etf_pool(client):
    assert client.post("/api/auth/guest").is_success
    portfolio = load_recommendation(client)
    tickers = [asset["ticker"] for asset in client.get("/api/market/assets").json()
               if asset["available"] and asset["ticker"] != "CASH"]
    assert len(tickers) >= 16
    result = client.post("/api/portfolio/adjust", json={
        "portfolio_id": portfolio["id"], "weights": dict.fromkeys(tickers, 1 / len(tickers)),
    })
    assert result.status_code == 201, result.text
    assert set(result.json()["weights"]) == set(tickers)
