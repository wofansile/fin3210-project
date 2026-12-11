"""Small SQLite store with explicit ownership and transactional writes."""
from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import sqlite3
import sys

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE, password TEXT,
 created TEXT NOT NULL, updated TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created TEXT NOT NULL, expires TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS profiles (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 investment TEXT, risk TEXT, goal TEXT, updated TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS preferences (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 language TEXT NOT NULL, theme TEXT NOT NULL, updated TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS portfolios (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 kind TEXT NOT NULL, original_id TEXT REFERENCES portfolios(id) ON DELETE CASCADE,
 data TEXT NOT NULL, created TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS portfolios_user_created ON portfolios(user_id, created);
CREATE TABLE IF NOT EXISTS active_portfolios (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 portfolio_id TEXT NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS simulations (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 data TEXT NOT NULL, cursor INTEGER NOT NULL DEFAULT 0, complete INTEGER NOT NULL DEFAULT 0,
 reviewed INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 0,
 created TEXT NOT NULL, updated TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS simulations_user_created ON simulations(user_id, created);
CREATE TABLE IF NOT EXISTS chat (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 question TEXT NOT NULL, answer TEXT, mode TEXT, created TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ai_usage (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 day TEXT NOT NULL, messages INTEGER NOT NULL, PRIMARY KEY(user_id, day)
);
CREATE TABLE IF NOT EXISTS memberships (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 pro_until TEXT, trial_claimed INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS challenges (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 season TEXT NOT NULL, style TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS points (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 amount INTEGER NOT NULL, reason TEXT NOT NULL, reference TEXT, created TEXT NOT NULL,
 UNIQUE(user_id, reference)
);
CREATE TABLE IF NOT EXISTS redemptions (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reward TEXT NOT NULL, points INTEGER NOT NULL, created TEXT NOT NULL
);
"""


def now():
    return datetime.now(timezone.utc)


def timestamp():
    return now().isoformat()


def identifier():
    return secrets.token_hex(12)


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def decode(value):
    return json.loads(value) if value is not None else None


@contextmanager
def database(write=False):
    path = Path(os.environ.get("FINPILOT_DB", str(DATA_DIR / "finpilot.sqlite3")))
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, timeout=8)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        if write:
            connection.execute("BEGIN IMMEDIATE")
        yield connection
        if write:
            connection.commit()
    except BaseException:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize():
    with database() as conn:
        if sys.platform != "emscripten":
            conn.execute("PRAGMA journal_mode = WAL")
        conn.executescript(SCHEMA)


def password_hash(password, salt=None):
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=64*1024**2)
    return f"{salt.hex()}:{digest.hex()}"


def password_matches(password, stored):
    seed = bytes.fromhex(stored.split(":")[0]) if stored else bytes(16)
    result = password_hash(password, seed)
    return bool(stored and hmac.compare_digest(result, stored))


def session_key(token):
    return hashlib.sha256(token.encode()).hexdigest()


def profile_for(conn, user):
    record = conn.execute("SELECT investment,risk,goal FROM profiles WHERE user_id=?", (user,)).fetchone()
    return ({k: decode(record[k]) for k in ("investment", "risk", "goal")}
            if record else {"investment": None, "risk": None, "goal": None})


def membership_for(conn, user):
    row = conn.execute("SELECT * FROM memberships WHERE user_id=?", (user,)).fetchone()
    pro = bool(row and row["pro_until"] and row["pro_until"] > timestamp())
    return {"tier": "Pro" if pro else "Free", "pro_until": row["pro_until"] if pro else None,
            "trial_claimed": bool(row and row["trial_claimed"]),
            "simulation_limit": 5 if pro else 1,
            "chat_limit": int(os.environ.get("FINPILOT_PRO_CHAT_LIMIT" if pro else "FINPILOT_FREE_CHAT_LIMIT",
                                            "100" if pro else "15"))}


def points_for(conn, user):
    return conn.execute("SELECT COALESCE(SUM(amount),0) FROM points WHERE user_id=?", (user,)).fetchone()[0]


def serialize_portfolio(row):
    return {"id": row["id"], "kind": row["kind"], "original_id": row["original_id"],
            "created": row["created"], **decode(row["data"])}


def load_portfolio(conn, user, pid=None, kind=None):
    conditions, values = ["user_id=?"], [user]
    if pid:
        conditions.append("id=?")
        values.append(pid)
    if kind:
        conditions.append("kind=?")
        values.append(kind)
    where = " AND ".join(conditions)
    found = conn.execute(f"SELECT * FROM portfolios WHERE {where} ORDER BY created DESC LIMIT 1", values).fetchone()
    return serialize_portfolio(found) if found else None


def activate_portfolio(conn, user, pid):
    conn.execute("""INSERT INTO active_portfolios VALUES (?,?)
                 ON CONFLICT(user_id) DO UPDATE SET portfolio_id=excluded.portfolio_id""", (user, pid))


def active_portfolio(conn, user):
    row = conn.execute("SELECT portfolio_id FROM active_portfolios WHERE user_id=?", (user,)).fetchone()
    return load_portfolio(conn, user, row["portfolio_id"] if row else None)


def save_portfolio(conn, user, result, kind="recommended", original_id=None):
    pid, created = identifier(), timestamp()
    conn.execute("INSERT INTO portfolios VALUES (?,?,?,?,?,?)",
                 (pid, user, kind, original_id, encode(result), created))
    activate_portfolio(conn, user, pid)
    return {"id": pid, "kind": kind, "original_id": original_id, "created": created, **result}


def save_profile(conn, user, investment, risk, goal):
    conn.execute("""INSERT INTO profiles VALUES (?,?,?,?,?)
                 ON CONFLICT(user_id) DO UPDATE SET investment=excluded.investment,
                 risk=excluded.risk, goal=excluded.goal, updated=excluded.updated""",
                 (user, encode(investment), encode(risk), encode(goal), timestamp()))
