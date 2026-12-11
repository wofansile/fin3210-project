"""FinPilot API for the local application and the hosted course demo."""
from contextlib import asynccontextmanager
from datetime import timedelta
import logging
import os
from pathlib import Path
import secrets
import sqlite3
import sys
from urllib.parse import urlparse

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from . import assistant, commercial as shop, db, schemas as forms
from .finance.backtest import run_backtest
from .finance.market import FinanceError, asset_catalog, data_status
from .finance.portfolio import analyze, recommend
from .finance.projection import check_goal, project
from .finance.replay import advance_cursor, create_replay, public_replay
from .finance.risk import assess, questions

if sys.platform != "emscripten":
    from dotenv import load_dotenv

    load_dotenv(Path(__file__).resolve().parents[2] / ".env")
SESSION = "finpilot_session"
SESSION_SECONDS = 30 * 86400
log = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app):
    db.initialize()
    yield


app = FastAPI(title="FinPilot AI", version="0.1.0", lifespan=lifespan)


@app.exception_handler(FinanceError)
async def finance_error(_request, error):
    return JSONResponse(status_code=422, content={"detail": str(error)})


@app.exception_handler(RequestValidationError)
async def validation_error(_request, error):
    fields = [{"field": ".".join(str(p) for p in issue["loc"] if p != "body"),
               "message": issue["msg"]} for issue in error.errors()]
    return JSONResponse(status_code=422, content={"detail": "Check the values and try again.", "fields": fields})


@app.exception_handler(sqlite3.Error)
async def storage_error(_request, error):
    log.warning("Local store request failed: %s", type(error).__name__)
    return JSONResponse(status_code=503, content={"detail": "Local data could not be saved. Try again."})


def hosted_mode():
    return os.getenv("FINPILOT_HOSTED") == "1"


def hosted_origin():
    return os.getenv("RENDER_EXTERNAL_URL", "").rstrip("/")


def reset_enabled():
    return not hosted_mode() and os.getenv("FINPILOT_ALLOW_RESET", "1") == "1"


def valid_write_origin(origin):
    if hosted_mode():
        return bool(origin and origin == hosted_origin())
    if origin is None:
        return True
    try:
        parsed = urlparse(origin)
        allowed_ports = {os.getenv("FINPILOT_WEB_PORT", "5173"), os.getenv("FINPILOT_PORT", "8000")}
        return (parsed.scheme in {"http", "https"} and parsed.hostname in {"127.0.0.1", "localhost", "::1"}
                and str(parsed.port) in allowed_ports)
    except ValueError:
        return False


@app.middleware("http")
async def same_origin_api(request, call_next):
    if request.method in {"POST", "PUT", "PATCH", "DELETE"} and (
        not valid_write_origin(request.headers.get("origin"))
        or request.headers.get("sec-fetch-site") == "cross-site"
    ):
        return JSONResponse(status_code=403, content={"detail": "Open FinPilot from its application address."})
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


def session_user(request: Request):
    token = request.cookies.get(SESSION)
    if not token:
        return None
    with db.database() as conn:
        row = conn.execute("""SELECT u.id,u.name,u.email FROM sessions s JOIN users u ON u.id=s.user_id
                           WHERE s.token_hash=? AND s.expires>?""",
                           (db.session_key(token), db.timestamp())).fetchone()
    return dict(row) if row else None


def authenticated(request: Request):
    user = session_user(request)
    if not user:
        raise HTTPException(401, "Start a guest session or sign in.")
    return user["id"]


def make_session(conn, user, request, response):
    old = request.cookies.get(SESSION)
    if old:
        conn.execute("DELETE FROM sessions WHERE token_hash=?", (db.session_key(old),))
    token = secrets.token_urlsafe(32)
    now = db.now()
    conn.execute("DELETE FROM sessions WHERE expires<=?", (now.isoformat(),))
    conn.execute("INSERT INTO sessions VALUES (?,?,?,?)",
                 (db.session_key(token), user, now.isoformat(), (now + timedelta(seconds=SESSION_SECONDS)).isoformat()))
    response.set_cookie(SESSION, token, httponly=True, secure=hosted_mode(),
                        samesite="strict", max_age=SESSION_SECONDS)


def require_profile(conn, user):
    profile = db.profile_for(conn, user)
    if profile["risk"] is None:
        raise HTTPException(409, "Complete your risk assessment first.")
    return profile


def owned_portfolio(conn, user, pid=None, kind=None):
    portfolio = db.load_portfolio(conn, user, pid, kind)
    if portfolio is None:
        raise HTTPException(404, "Portfolio not found.")
    return portfolio


def simulation_row(conn, user, sid):
    found = conn.execute("SELECT * FROM simulations WHERE id=? AND user_id=?", (sid, user)).fetchone()
    if found is None:
        raise HTTPException(404, "Simulation not found.")
    return found


def format_simulation(row):
    return {"id": row["id"], "revision": row["revision"], "reviewed": bool(row["reviewed"]),
            **public_replay(db.decode(row["data"]), row["cursor"])}


def simulation_summaries(conn, user):
    summaries = []
    for row in conn.execute("SELECT * FROM simulations WHERE user_id=? ORDER BY created DESC", (user,)):
        data = db.decode(row["data"])
        current = data["records"][row["cursor"]]
        summaries.append({"id": row["id"], "start": data["start"], "complete": bool(row["complete"]),
                          "progress": row["cursor"] / (len(data["records"]) - 1), "current": current,
                          "amount": data["amount"]})
    return summaries


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/auth/guest", status_code=201)
def guest(request: Request, response: Response):
    existing = session_user(request)
    if existing:
        return {"user": existing}
    user, stamp = db.identifier(), db.timestamp()
    with db.database(True) as conn:
        conn.execute("INSERT INTO users VALUES (?,?,NULL,NULL,?,?)", (user, "Guest", stamp, stamp))
        make_session(conn, user, request, response)
    return {"user": {"id": user, "name": "Guest", "email": None}}


@app.post("/api/auth/register", status_code=201)
def register(form: forms.SignIn, request: Request, response: Response):
    user, stamp = db.identifier(), db.timestamp()
    name = form.name or form.email.split("@")[0][:50]
    hashed = db.password_hash(form.password)
    try:
        with db.database(True) as conn:
            conn.execute("INSERT INTO users VALUES (?,?,?,?,?,?)", (user, name, form.email, hashed, stamp, stamp))
            make_session(conn, user, request, response)
    except sqlite3.IntegrityError:
        raise HTTPException(409, "An account already uses that email.")
    return {"user": {"id": user, "name": name, "email": form.email}}


@app.post("/api/auth/login")
def login(form: forms.SignIn, request: Request, response: Response):
    with db.database() as conn:
        row = conn.execute("SELECT id,name,email,password FROM users WHERE email=?", (form.email,)).fetchone()
    if not db.password_matches(form.password, row["password"] if row else None):
        raise HTTPException(401, "That email and password did not match.")
    with db.database(True) as conn:
        make_session(conn, row["id"], request, response)
    return {"user": {key: row[key] for key in ("id", "name", "email")}}


@app.post("/api/auth/logout")
def logout(request: Request, response: Response):
    token = request.cookies.get(SESSION)
    if token:
        with db.database(True) as conn:
            conn.execute("DELETE FROM sessions WHERE token_hash=?", (db.session_key(token),))
    response.delete_cookie(SESSION, secure=hosted_mode(), samesite="strict")
    return {"ok": True}


@app.get("/api/profile")
def get_profile(request: Request):
    who = session_user(request)
    if not who:
        return {"user": None}
    user = who["id"]
    with db.database() as conn:
        prefs = conn.execute("SELECT language,theme FROM preferences WHERE user_id=?", (user,)).fetchone()
        return {"user": who, "reset_allowed": reset_enabled(), **db.profile_for(conn, user),
                "preferences": dict(prefs) if prefs else {"language": "en", "theme": "light"},
                "membership": db.membership_for(conn, user), "points": db.points_for(conn, user),
                "portfolio": db.active_portfolio(conn, user), "simulations": simulation_summaries(conn, user)}


@app.put("/api/profile")
def edit_profile(form: forms.ProfileEdit, user=Depends(authenticated)):
    with db.database(True) as conn:
        conn.execute("UPDATE users SET name=?,updated=? WHERE id=?", (form.name, db.timestamp(), user))
    return {"ok": True}


@app.put("/api/profile/preferences")
def preferences(form: forms.Preferences, user=Depends(authenticated)):
    with db.database(True) as conn:
        conn.execute("""INSERT INTO preferences VALUES (?,?,?,?)
                     ON CONFLICT(user_id) DO UPDATE SET language=excluded.language,theme=excluded.theme,updated=excluded.updated""",
                     (user, form.language, form.theme, db.timestamp()))
    return form


@app.get("/api/market/status")
def market_status():
    return data_status()


@app.get("/api/market/assets")
def market_assets():
    return asset_catalog()


@app.get("/api/risk/questions")
def risk_questions():
    return questions()


@app.get("/api/risk/profile")
def risk_profile(user=Depends(authenticated)):
    with db.database() as conn:
        return db.profile_for(conn, user)


@app.post("/api/risk/assess")
def risk_assess(form: forms.Assessment, user=Depends(authenticated)):
    investment = form.investment.model_dump()
    risk = assess(form.answers, investment["years"])
    with db.database(True) as conn:
        db.save_profile(conn, user, investment, risk, None)
    return {"investment": investment, "risk": risk}


@app.post("/api/portfolio/recommend", status_code=201)
def portfolio_recommend(user=Depends(authenticated)):
    with db.database() as conn:
        profile = require_profile(conn, user)
    investment, risk = profile["investment"], profile["risk"]
    result = recommend(risk, investment["amount"])
    goal = check_goal(investment, risk, result)
    with db.database(True) as conn:
        if db.profile_for(conn, user) != profile:
            raise HTTPException(409, "Your investment profile changed. Recalculate the recommendation.")
        result = db.save_portfolio(conn, user, {**result, "risk": risk, "investment": investment})
        db.save_profile(conn, user, investment, risk, goal)
    return {"portfolio": result, "goal": goal}


@app.post("/api/goals/check")
def goal_check(form: forms.GoalChange, user=Depends(authenticated)):
    with db.database() as conn:
        current = require_profile(conn, user)
        portfolio = owned_portfolio(conn, user, kind="recommended")
    investment = {**current["investment"], **form.model_dump()}
    if portfolio["risk"] != current["risk"] or portfolio["amount"] != investment["amount"]:
        raise HTTPException(409, "Generate a recommendation for the current risk assessment first.")
    goal = check_goal(investment, current["risk"], portfolio)
    with db.database(True) as conn:
        if db.profile_for(conn, user) != current:
            raise HTTPException(409, "Your investment profile changed. Recalculate the goal.")
        db.save_profile(conn, user, investment, current["risk"], goal)
    return goal


def evaluate_adjustment(form, user):
    with db.database() as conn:
        reference = owned_portfolio(conn, user, form.portfolio_id)
        original = owned_portfolio(conn, user, reference["original_id"]) if reference["original_id"] else reference
        profile = require_profile(conn, user)
    result = analyze(form.weights, profile["risk"], profile["investment"]["amount"])
    return {**result, "risk": profile["risk"], "investment": profile["investment"]}, original, profile


@app.post("/api/portfolio/analyze")
def portfolio_analyze(form: forms.Adjustment, user=Depends(authenticated)):
    result, _, _ = evaluate_adjustment(form, user)
    return result


@app.post("/api/portfolio/adjust", status_code=201)
def portfolio_adjust(form: forms.Adjustment, user=Depends(authenticated)):
    result, original, profile = evaluate_adjustment(form, user)
    with db.database(True) as conn:
        if db.profile_for(conn, user) != profile:
            raise HTTPException(409, "Your investment profile changed. Recalculate the allocation.")
        return db.save_portfolio(conn, user, result, "adjusted", original["id"])


@app.get("/api/portfolio/list")
def portfolio_list(user=Depends(authenticated)):
    with db.database() as conn:
        return [db.serialize_portfolio(row) for row in conn.execute(
            "SELECT * FROM portfolios WHERE user_id=? ORDER BY created DESC", (user,))]


@app.post("/api/portfolio/{pid}/reset-allocation")
def reset_allocation(pid: str, user=Depends(authenticated)):
    with db.database(True) as conn:
        selected = owned_portfolio(conn, user, pid)
        original = owned_portfolio(conn, user, selected["original_id"]) if selected["original_id"] else selected
        db.activate_portfolio(conn, user, original["id"])
        return original


@app.get("/api/portfolio/{pid}")
def portfolio_detail(pid: str, user=Depends(authenticated)):
    with db.database() as conn:
        return owned_portfolio(conn, user, pid)


@app.post("/api/projection/monte-carlo")
def monte_carlo(form: forms.Projection, user=Depends(authenticated)):
    with db.database() as conn:
        portfolio = owned_portfolio(conn, user, form.portfolio_id)
        profile = db.profile_for(conn, user)["investment"]
    target = (profile or {}).get("target_amount")
    target_return = (profile or {}).get("target_return")
    if target is None and target_return is not None:
        target = portfolio["amount"] * (1. + target_return / 100.)
    return project(portfolio, form.years, target)


@app.post("/api/backtest/run")
def backtest_run(form: forms.BacktestRequest, user=Depends(authenticated)):
    with db.database() as conn:
        profile = db.profile_for(conn, user)
    level = form.risk_level or ((profile["risk"] or {}).get("level") or 3)
    return run_backtest(level, form.start, form.end, form.train_years,
                        form.rebalance_months, form.cost_bps)


@app.get("/api/simulation/list")
def list_simulations(user=Depends(authenticated)):
    with db.database() as conn:
        return simulation_summaries(conn, user)


def check_simulation_limit(conn, user):
    limit = db.membership_for(conn, user)["simulation_limit"]
    active = conn.execute("SELECT count(*) FROM simulations WHERE user_id=? AND complete=0", (user,)).fetchone()[0]
    if active >= limit:
        raise HTTPException(409, f"Your plan allows {limit} active replay(s). Finish one before starting another.")


@app.post("/api/simulation/create", status_code=201)
def simulation_create(form: forms.SimulationCreate, user=Depends(authenticated)):
    with db.database() as conn:
        check_simulation_limit(conn, user)
        profile = require_profile(conn, user)
        selected = owned_portfolio(conn, user, form.portfolio_id) if form.portfolio_id else None
        if form.source != "historical" and not selected:
            raise HTTPException(422, "Choose a saved portfolio for this replay.")
        if form.source == "adjusted" and selected["kind"] != "adjusted":
            raise HTTPException(422, "Choose a saved manual allocation.")
        if form.source in {"original", "latest"} and selected["kind"] != "recommended":
            raise HTTPException(422, "Choose a saved AI recommendation.")
    source_profile = ({"investment": selected["investment"], "risk": selected["risk"]} if selected else profile)
    replay = create_replay(form.amount, form.start, form.months, source_profile["investment"],
                           source_profile["risk"], form.source, selected)
    with db.database(True) as conn:
        check_simulation_limit(conn, user)
        sid, stamp = db.identifier(), db.timestamp()
        conn.execute("INSERT INTO simulations (id,user_id,data,created,updated) VALUES (?,?,?,?,?)",
                     (sid, user, db.encode(replay), stamp, stamp))
        return format_simulation(simulation_row(conn, user, sid))


@app.get("/api/simulation/{sid}")
def simulation_detail(sid: str, user=Depends(authenticated)):
    with db.database() as conn:
        return format_simulation(simulation_row(conn, user, sid))


@app.post("/api/simulation/{sid}/advance")
def simulation_advance(sid: str, form: forms.Advance, user=Depends(authenticated)):
    with db.database(True) as conn:
        row = simulation_row(conn, user, sid)
        if row["complete"] or row["revision"] != form.revision:
            return format_simulation(row)
        records = db.decode(row["data"])["records"]
        cursor = advance_cursor(records, row["cursor"], form.step)
        conn.execute("UPDATE simulations SET cursor=?,complete=?,revision=revision+1,updated=? WHERE id=?",
                     (cursor, int(cursor == len(records) - 1), db.timestamp(), sid))
        return format_simulation(simulation_row(conn, user, sid))


@app.post("/api/simulation/{sid}/restart")
def simulation_restart(sid: str, user=Depends(authenticated)):
    with db.database(True) as conn:
        row = simulation_row(conn, user, sid)
        if row["complete"]:
            check_simulation_limit(conn, user)
            # Preserve completed observations and create a new run from the same snapshot.
            sid, stamp = db.identifier(), db.timestamp()
            conn.execute("INSERT INTO simulations (id,user_id,data,created,updated) VALUES (?,?,?,?,?)",
                         (sid, user, row["data"], stamp, stamp))
        else:
            conn.execute("UPDATE simulations SET cursor=0,revision=revision+1,updated=? WHERE id=?",
                         (db.timestamp(), sid))
        return format_simulation(simulation_row(conn, user, sid))


@app.post("/api/simulation/{sid}/review")
def simulation_review(sid: str, user=Depends(authenticated)):
    with db.database(True) as conn:
        row = simulation_row(conn, user, sid)
        if not row["complete"]:
            raise HTTPException(409, "Finish the historical replay to generate a review.")
        review = assistant.review_payload(format_simulation(row))
        conn.execute("UPDATE simulations SET reviewed=1,updated=? WHERE id=?", (db.timestamp(), sid))
        if not db.membership_for(conn, user)["trial_claimed"]:
            shop.grant_pro(conn, user, 30, trial=True)
        return {"review": review, "membership": db.membership_for(conn, user), "mode": "rules"}


@app.get("/api/ai/history")
def ai_history(user=Depends(authenticated)):
    with db.database() as conn:
        return [dict(row) for row in conn.execute(
            "SELECT id, question, answer, mode, created FROM chat WHERE user_id=? AND answer IS NOT NULL ORDER BY id", (user,))]


@app.post("/api/ai/chat")
@app.post("/api/ai/explain")
def ai_chat(form: forms.ChatPrompt, user=Depends(authenticated)):
    with db.database(True) as conn:
        cap = db.membership_for(conn, user)["chat_limit"]
        today = db.now().date().isoformat()
        usage = conn.execute("SELECT messages FROM ai_usage WHERE user_id=? AND day=?", (user, today)).fetchone()
        if usage and usage[0] >= cap:
            raise HTTPException(429, "Your daily assistant allowance is used. Try again tomorrow.")
        profile = db.profile_for(conn, user)
        portfolio = owned_portfolio(conn, user, form.portfolio_id) if form.portfolio_id else db.active_portfolio(conn, user)
        sim_row = (simulation_row(conn, user, form.simulation_id) if form.simulation_id else
                   conn.execute("SELECT * FROM simulations WHERE user_id=? ORDER BY updated DESC LIMIT 1", (user,)).fetchone())
        replay = format_simulation(sim_row) if sim_row else None
        simulation = ({**replay["current"], "max_drawdown": replay["max_drawdown"]} if replay else None)
        context = {"investment": profile["investment"], "goal": profile["goal"], "risk": profile["risk"],
                   "portfolio": ({key: portfolio[key] for key in
                                  ("weights", "expected_return", "volatility", "max_drawdown", "diagnostics")}
                                 if portfolio else None), "simulation": simulation}
        context["previous_turns"] = [dict(row) for row in reversed(conn.execute(
            "SELECT question,answer FROM chat WHERE user_id=? AND answer IS NOT NULL ORDER BY id DESC LIMIT 3",
            (user,)).fetchall())]
        conn.execute("""INSERT INTO ai_usage VALUES (?,?,1)
                     ON CONFLICT(user_id,day) DO UPDATE SET messages=messages+1""", (user, today))
        mid = conn.execute("INSERT INTO chat (user_id,question,created) VALUES (?,?,?)",
                           (user, form.text, db.timestamp())).lastrowid
    result = assistant.explain(form.text, form.language, context)
    with db.database(True) as conn:
        conn.execute("UPDATE chat SET answer=?,mode=? WHERE id=? AND user_id=?",
                     (result["answer"], result["mode"], mid, user))
    return {"id": mid, "question": form.text, **result}


@app.delete("/api/ai/history")
def clear_chat(user=Depends(authenticated)):
    with db.database(True) as conn:
        conn.execute("DELETE FROM chat WHERE user_id=?", (user,))
    return {"ok": True}


@app.get("/api/challenge/current")
def challenge_current(user=Depends(authenticated)):
    current = shop.season()
    with db.database() as conn:
        registration = conn.execute("SELECT style FROM challenges WHERE user_id=? AND season=?",
                                    (user, current["id"])).fetchone()
        claimed = conn.execute("SELECT 1 FROM points WHERE user_id=? AND reference=?",
                               (user, "sample:" + current["id"])).fetchone()
    return {**current, "style": registration["style"] if registration else None, "sample_claimed": bool(claimed)}


@app.post("/api/challenge/join")
def challenge_join(form: forms.ChallengeJoin, user=Depends(authenticated)):
    current, stamp = shop.season(), db.timestamp()
    with db.database(True) as conn:
        conn.execute("""INSERT INTO challenges VALUES (?,?,?,?,?)
                     ON CONFLICT(user_id) DO UPDATE SET season=excluded.season,style=excluded.style,updated=excluded.updated""",
                     (user, current["id"], form.style, stamp, stamp))
    return {"style": form.style}


@app.get("/api/challenge/leaderboard")
def challenge_leaderboard(user=Depends(authenticated)):
    return shop.leaderboard()


@app.post("/api/challenge/sample-reward")
def sample_reward(user=Depends(authenticated)):
    current = shop.season()
    with db.database(True) as conn:
        registration = conn.execute("SELECT 1 FROM challenges WHERE user_id=? AND season=?",
                                    (user, current["id"])).fetchone()
        if not registration:
            raise HTTPException(409, "Join the prototype challenge to preview a sample reward.")
        conn.execute("INSERT OR IGNORE INTO points (user_id,amount,reason,reference,created) VALUES (?,?,?,?,?)",
                     (user, 500, "sample_challenge", "sample:"+current["id"], db.timestamp()))
        return {"balance": db.points_for(conn, user)}


@app.get("/api/rewards/catalog")
def reward_catalog():
    return [{"id": key, **value} for key, value in shop.CATALOG.items()]


@app.get("/api/rewards/balance")
def reward_balance(user=Depends(authenticated)):
    with db.database() as conn:
        return {"balance": db.points_for(conn, user),
                "transactions": [dict(row) for row in conn.execute("SELECT * FROM points WHERE user_id=? ORDER BY id DESC", (user,))],
                "redemptions": [dict(row) for row in conn.execute("SELECT * FROM redemptions WHERE user_id=? ORDER BY created DESC", (user,))]}


@app.post("/api/rewards/redeem", status_code=201)
def redeem(form: forms.Redemption, user=Depends(authenticated)):
    item = shop.CATALOG[form.reward]
    with db.database(True) as conn:
        if db.points_for(conn, user) < item["points"]:
            raise HTTPException(409, "You do not have enough FinPoints for this reward.")
        pid, stamp = db.identifier(), db.timestamp()
        conn.execute("INSERT INTO redemptions VALUES (?,?,?,?,?)", (pid, user, form.reward, item["points"], stamp))
        conn.execute("INSERT INTO points (user_id,amount,reason,reference,created) VALUES (?,?,?,?,?)",
                     (user, -item["points"], "redeemed", pid, stamp))
        if item.get("days"):
            shop.grant_pro(conn, user, item["days"])
        return {"id": pid, "balance": db.points_for(conn, user), "membership": db.membership_for(conn, user)}


@app.post("/api/settings/reset-all")
def reset_all(request: Request, response: Response, _user=Depends(authenticated)):
    if (not reset_enabled() or
            request.url.hostname not in {"localhost", "127.0.0.1", "::1"} or
            request.client is None or request.client.host not in {"127.0.0.1", "::1"}):
        raise HTTPException(403, "Global reset is available on the local application only.")
    with db.database(True) as conn:
        # Foreign keys remove owned data from the explicit user tables in SCHEMA.
        conn.execute("DELETE FROM users")
        conn.execute("DELETE FROM sqlite_sequence WHERE name IN ('chat', 'points')")
    response.delete_cookie(SESSION, secure=hosted_mode(), samesite="strict")
    return {"ok": True}
