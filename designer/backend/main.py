from __future__ import annotations

import os
import sys
import webbrowser
from contextlib import asynccontextmanager
from pathlib import Path
from threading import Timer

import uvicorn
from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.api.routes import router

FRONTEND_DIR = ROOT_DIR / "frontend"
DEFAULT_URL = "http://127.0.0.1:8000"


@asynccontextmanager
async def lifespan(_: FastAPI):
    if os.environ.get("NEUTRON_SIM_NO_BROWSER") != "1":
        target_url = os.environ.get("NEUTRON_SIM_URL", DEFAULT_URL)
        Timer(1.2, lambda: webbrowser.open(target_url)).start()
    yield


app = FastAPI(
    title="Los Alamos, 1945 — Neutron Diffusion Simulator",
    description="Interactive one-speed neutron diffusion simulator with FastAPI and Three.js.",
    version="0.1.0",
    lifespan=lifespan,
)
app.include_router(router)
app.mount("/frontend", StaticFiles(directory=str(FRONTEND_DIR)), name="frontend")


@app.get("/")
def index() -> FileResponse:
    return FileResponse(FRONTEND_DIR / "index.html")


@app.api_route("/favicon.ico", methods=["GET", "HEAD"], include_in_schema=False)
def favicon() -> FileResponse:
    return FileResponse(FRONTEND_DIR / "favicon.svg", media_type="image/svg+xml")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


if __name__ == "__main__":
    uvicorn.run(
        app,
        host=os.environ.get("HOST", "127.0.0.1"),
        port=int(os.environ.get("PORT", "8000")),
        reload=False,
    )
