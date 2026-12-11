"""Local membership and illustrative competition rules."""
from datetime import datetime, timedelta

from .db import now, timestamp

CATALOG = {
    "pro7": {"en": "7-Day Pro Membership", "zh": "7 天 Pro 会员", "points": 500, "days": 7},
    "mug": {"en": "FinPilot Mug", "zh": "FinPilot 马克杯", "points": 1000},
    "pro30": {"en": "30-Day Pro Membership", "zh": "30 天 Pro 会员", "points": 1500, "days": 30},
    "book": {"en": "Investment Book", "zh": "投资书籍", "points": 2500},
    "coupon": {"en": "Partner Learning Coupon", "zh": "合作课程优惠券", "points": 3000},
}

SAMPLE_PARTICIPANTS = [
    ("GreenCompass", .184, 1.12, .115, "managed"),
    ("IndexGarden", .142, 1.46, .061, "assisted"),
    ("OrchidCapital", .118, 1.17, .073, "managed"),
    ("QuieterAlpha", .092, 1.30, .049, "assisted"),
    ("MapleTrader", .151, .86, .152, "self"),
    ("OpenHorizon", .068, .72, .092, "self"),
]


def season():
    current = now().date()
    first = current.month <= 6
    return {"id": f"{current.year}-{'H1' if first else 'H2'}",
            "start": f"{current.year}-{'01-01' if first else '07-01'}",
            "end": f"{current.year}-{'06-30' if first else '12-31'}", "initial": 10_000}


def leaderboard():
    rows = SAMPLE_PARTICIPANTS
    output = []
    for name, total, sharpe, drawdown, style in rows:
        n = len(rows) - 1
        def percentile(value, column, direction=1):
            lower = sum(direction * row[column] < direction * value for row in rows)
            tied = sum(row[column] == value for row in rows) - 1
            return (lower + .5 * tied) / n
        score = 100 * (.4 * percentile(total, 1) + .4 * percentile(sharpe, 2) + .2 * percentile(drawdown, 3, -1))
        output.append({"name": name, "return": total, "sharpe": sharpe, "drawdown": drawdown,
                       "style": style, "score": round(score, 1)})
    return sorted(output, key=lambda row: (-row["score"], -row["return"], row["name"]))


def grant_pro(conn, user, days, trial=False):
    row = conn.execute("SELECT pro_until,trial_claimed FROM memberships WHERE user_id=?", (user,)).fetchone()
    start = now()
    if row and row["pro_until"]:
        start = max(start, datetime.fromisoformat(row["pro_until"]))
    expires = (start + timedelta(days=days)).isoformat()
    claimed = trial or bool(row and row["trial_claimed"])
    conn.execute("""INSERT INTO memberships VALUES (?,?,?,?)
                 ON CONFLICT(user_id) DO UPDATE SET pro_until=excluded.pro_until,
                 trial_claimed=excluded.trial_claimed, updated=excluded.updated""",
                 (user, expires, int(claimed), timestamp()))
    return expires
