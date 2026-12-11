"""Run the FinPilot ASGI routes inside a single isolated browser worker."""

from http.cookies import SimpleCookie
import json
import os

import anyio.to_thread
import httpx

from . import db
from .main import SESSION, app

DATABASE_PATH = "/finpilot-browser.sqlite3"
os.environ["FINPILOT_DB"] = DATABASE_PATH


async def run_on_worker(function, *args, **kwargs):
    # Browser Python runs inside a Web Worker. Its sync endpoints cannot spawn threads.
    return function(*args)


anyio.to_thread.run_sync = run_on_worker


def initialize_browser_database():
    db.initialize()


async def browser_request(message):
    arguments = json.loads(message)
    path, method, body, session_token = (arguments[key] for key in ("path", "method", "body", "session"))
    if path in {"/auth/register", "/auth/login"}:
        return json.dumps({"status": 403, "payload": {"detail": "Open the browser demo as a guest."},
                           "session": session_token})

    headers = {}
    if body is not None:
        headers["Content-Type"] = "application/json"
    if session_token:
        headers["Cookie"] = f"{SESSION}={session_token}"
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                 base_url="http://127.0.0.1:5173") as client:
        result = await client.request(method, "/api" + path, content=body, headers=headers)

    cookie = SimpleCookie(result.headers.get("Set-Cookie", ""))
    if SESSION in cookie:
        session_token = cookie[SESSION].value or None
    return json.dumps({"status": result.status_code, "payload": result.json(), "session": session_token},
                      ensure_ascii=False, allow_nan=False)
