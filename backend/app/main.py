import asyncio
import os
import threading
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from app.adapters.alert_adapter import alert_manager
from app.adapters.llm_adapter import llm_adapter
from app.database import SessionLocal
from app.routers import admin, auth, clinical, rag, scheduling
from app.services.rag_service import init_rag_schema_and_backfill

UPLOADS_DIR = Path("/tmp/uploads") if os.getenv("VERCEL") else (Path(__file__).resolve().parent.parent / "uploads")
(UPLOADS_DIR / "avatars").mkdir(parents=True, exist_ok=True)
init_rag_schema_and_backfill(SessionLocal)


@asynccontextmanager
async def lifespan(app: FastAPI):
    alert_manager.set_event_loop(asyncio.get_running_loop())
    threading.Thread(target=llm_adapter.warmup, daemon=True).start()
    yield


app = FastAPI(
    title="MediFront AI Ã¢â‚¬â€ Clinical & Autonomous Front Desk API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")

app.include_router(auth.router)
app.include_router(scheduling.router)
app.include_router(clinical.router)
app.include_router(rag.router)
app.include_router(admin.router)

@app.get("/")
def health_check():
    return {"status": "online", "service": "MediFront AI Backend"}
