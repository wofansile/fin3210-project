"""Production entry point serving the browser build and API on one origin."""
import os
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .main import app as api, hosted_mode, hosted_origin

DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
INDEX = DIST / "index.html"
ROUTES = ("/", "/dashboard", "/advisor", "/analysis", "/validation", "/sandbox", "/assistant",
          "/challenge", "/rewards", "/membership", "/profile")

if not hosted_mode() or not os.getenv("FINPILOT_DB"):
    raise RuntimeError("Hosted FinPilot requires FINPILOT_HOSTED=1 and a separate FINPILOT_DB path.")
origin = urlsplit(hosted_origin())
if (origin.scheme != "https" or not origin.hostname or
        origin.path or origin.query or origin.fragment or origin.username or origin.password):
    raise RuntimeError("RENDER_EXTERNAL_URL must contain the deployed HTTPS origin.")
if not INDEX.is_file():
    raise RuntimeError("Build the frontend before starting the hosted app.")

app = FastAPI(title="FinPilot AI", docs_url=None, redoc_url=None, openapi_url=None,
              lifespan=api.router.lifespan_context)
app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="frontend-assets")


def index():
    return FileResponse(INDEX, headers={"Cache-Control": "no-cache"})


@app.get("/finpilot.svg", include_in_schema=False)
def favicon():
    return FileResponse(DIST / "finpilot.svg", media_type="image/svg+xml")


for route in ROUTES:
    app.add_api_route(route, index, include_in_schema=False, methods=["GET", "HEAD"])

app.mount("/", api)
