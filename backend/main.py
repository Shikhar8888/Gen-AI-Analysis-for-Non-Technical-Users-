"""
============================================================
Generative AI Analysis Platform — FastAPI Entry Point
============================================================
"""

from contextlib import asynccontextmanager
import asyncio
import ctypes
import gc
import logging
import os
import re
import sys
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.exc import OperationalError, SQLAlchemyError

from core.config import settings
from database.session import engine, Base
from database import models  # noqa: F401 — registers models with Base

from api.datasets import router as datasets_router
from api.queries import router as queries_router
from api.voice import router as voice_router
from api.multi_query import router as multi_query_router
from auth.router import router as auth_router
from api.saved_queries import router as saved_queries_router
from api.alerts import router as alerts_router
from api.reports import router as reports_router
from api.compare import router as compare_router
from api.connections import router as connections_router
from api.studio import router as studio_router
from api.chat import router as chat_router
from api.scenario import router as scenario_router


# ── Lifespan: runs on startup and shutdown ─────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    for attempt in range(4):
        try:
            Base.metadata.create_all(bind=engine)
            break
        except OperationalError:
            if attempt == 3 or engine.dialect.name != "postgresql":
                raise
            logging.getLogger(__name__).warning("Database not ready. Retrying startup.")
            await asyncio.sleep(2 ** attempt)
    from threading import Event, Thread
    from services.worker import loop
    stop = Event()
    if os.getenv("EMBEDDED_WORKER", "1") == "1":
        Thread(target=loop, args=(stop,), daemon=True).start()
    try:
        yield
    finally:
        stop.set()


# ── FastAPI Application ───────────────────────────────────
app = FastAPI(
    title="Aether AI · Data Analytics Platform",
    description="Natural-language data analysis for non-technical business users",
    version="1.0.0",
    lifespan=lifespan,
)

# ── CORS Middleware ───────────────────────────────────────
_allowed_origins = [
    settings.FRONTEND_URL,
    "https://aether-data-studio.onrender.com",
    "http://localhost:5173",
    "http://localhost:3000",
    "https://aether-frontend-f0tf.onrender.com",
]
# Remove empty strings and duplicates
_allowed_origins = list(set(o for o in _allowed_origins if o))

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Each request below loads a whole dataset (~125 MB working memory for 300k rows). Running them
# one at a time keeps a 512 MB instance alive when a page fires several at once; they queue instead.
_dataset_job = asyncio.Semaphore(1)
_libc = ctypes.CDLL("libc.so.6") if sys.platform == "linux" else None
_DATASET_ROUTE = re.compile(
    r"(GET|POST) /api/(datasets/(upload|[^/]+/(schema|profile|full-profile))|studio/overview/.+|"
    r"queries/(ask|clean|forecast)|scenario/what-if|compare|multi-query/.+|chat|reports/(generate|schedule))"
    r"|POST /api/alerts(/check/.+)?")


@app.middleware("http")
async def one_dataset_job_at_a_time(request, call_next):
    if not _DATASET_ROUTE.fullmatch(f"{request.method} {request.url.path}"):
        return await call_next(request)
    async with _dataset_job:
        try:
            return await call_next(request)
        finally:
            await asyncio.to_thread(_release_memory)


def _release_memory():
    gc.collect()
    if _libc:  # glibc keeps freed heap pages; hand them back so the next large file starts lower
        _libc.malloc_trim(0)


def _memory_mb():
    """Current and peak resident memory on Linux (Render), from /proc."""
    try:
        status = Path("/proc/self/status").read_text()
    except OSError:
        return None
    return {key: int(re.search(rf"{key}:\s+(\d+)", status)[1]) // 1024 for key in ("VmRSS", "VmHWM")}

# ── Mount Routers ─────────────────────────────────────────
app.include_router(connections_router, prefix="/api/connect")
app.include_router(studio_router, prefix="/api/studio")
app.include_router(auth_router,           prefix="/api/auth",           tags=["Authentication"])
app.include_router(datasets_router,       prefix="/api/datasets",       tags=["Datasets"])
app.include_router(queries_router,        prefix="/api/queries",        tags=["Queries"])
app.include_router(voice_router,          prefix="/api/voice",          tags=["Voice"])
app.include_router(multi_query_router,    prefix="/api/multi-query",    tags=["Multi-Dataset Query"])
app.include_router(saved_queries_router,  prefix="/api/saved-queries",  tags=["Saved Queries"])
app.include_router(alerts_router,         prefix="/api/alerts",         tags=["Smart Alerts"])
app.include_router(reports_router,        prefix="/api/reports",        tags=["Reports"])
app.include_router(compare_router,        prefix="/api/compare",        tags=["Compare"])
app.include_router(chat_router,           prefix="/api/chat",           tags=["Chat"])
app.include_router(scenario_router,       prefix="/api/scenario",       tags=["Scenario"])


@app.get("/health", tags=["Root"])
def root():
    """
    Health-check endpoint.
    Returns live status of LLM engine and database dialect.
    """
    from llm.llm_engine import llm_engine
    from database.session import _is_sqlite

    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError:
        raise HTTPException(503, "Database unavailable")

    return {
        "status":    "ok",
        "commit":    os.getenv("RENDER_GIT_COMMIT"),
        "message":   "Generative AI Analysis Platform is running",
        "llm_mode":  "stub" if llm_engine.is_stub else "gemini",
        "llm_model": getattr(llm_engine, "model_name", None),
        "db_mode":   "sqlite" if _is_sqlite else "postgresql",
        "memory_mb": _memory_mb(),
    }


if os.environ.get("FRONTEND_DIST"):
    site = Path(os.environ["FRONTEND_DIST"])
    # Preserve bookmarked sample downloads from the old static site.
    from api.studio import download as download_sample
    app.add_api_route("/samples/{index}.csv", download_sample, methods=["GET"], include_in_schema=False)
    app.mount("/assets", StaticFiles(directory=site / "assets"), name="assets")

    if (site / "fonts").is_dir():
        app.mount("/fonts", StaticFiles(directory=site / "fonts"), name="fonts")

    from fastapi.responses import HTMLResponse
    guides = {"ai-excel-analyzer", "free-csv-visualizer", "chat-with-excel",
              "ai-graph-generator", "automatic-dashboard-generator", "sales-data-analyzer",
              "ai-data-cleaning", "excel-to-pdf-report", "demo"}

    @app.get("/", include_in_schema=False)
    @app.get("/{page}", include_in_schema=False)
    def frontend(page: str = ""):
        if page in {"api", "assets"} or "." in page:
            raise HTTPException(404)
        if page in guides:
            title = page.replace("-", " ").title().replace("Ai ", "AI ").replace("Csv", "CSV").replace("Pdf","PDF")
            html = (site / "index.html").read_text(encoding="utf8").replace(
                "Aether AI · Data Analytics Platform", f"{title} · Aether AI · Data Analytics Platform").replace(
                "Explore spreadsheets, ask questions, build charts and forecast trends with Aether AI.",
                f"Try {title} with Aether AI and an interactive sample spreadsheet. Filter, chart and print a report.")
            return HTMLResponse(html, headers={"Cache-Control":"no-cache"})
        return FileResponse(site / "index.html", headers={"Cache-Control": "no-cache"})
else:
    app.add_api_route("/", root, methods=["GET"], tags=["Root"])
