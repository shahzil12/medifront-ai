import json
import os
from dotenv import load_dotenv
from sqlalchemy import JSON, Text, TypeDecorator, create_engine, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import declarative_base, sessionmaker

try:
    from pgvector.sqlalchemy import Vector as PgVectorType
except ImportError:  # pragma: no cover
    PgVectorType = None

load_dotenv(override=True)

EMBEDDING_DIM = 384

raw_url = os.getenv("DATABASE_URL") or os.getenv("POSTGRES_URL") or "sqlite:///./medifront.db"
raw_url = raw_url.strip().strip('"').strip("'")

if raw_url.startswith("POSTGRES_URL="):
    raw_url = raw_url.split("=", 1)[1].strip().strip('"').strip("'")

if raw_url.startswith("postgres://"):
    raw_url = "postgresql+psycopg://" + raw_url[len("postgres://"):]
elif raw_url.startswith("postgresql://"):
    raw_url = "postgresql+psycopg://" + raw_url[len("postgresql://"):]

DATABASE_URL = raw_url

if DATABASE_URL.startswith("sqlite"):
    connect_args = {"check_same_thread": False}
else:
    connect_args = {}
    if "supabase.com" in DATABASE_URL and "sslmode=" not in DATABASE_URL:
        connect_args["sslmode"] = "require"
    if ":6543" in DATABASE_URL:
        # Disable server-side prepared statements when using Supabase Transaction Pooler
        connect_args["prepare_threshold"] = None

engine = create_engine(DATABASE_URL, connect_args=connect_args, pool_pre_ping=True)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

PGVECTOR_ENABLED = False


def ensure_pgvector_extension() -> bool:
    """Attempt to enable pgvector on PostgreSQL; fall back gracefully when unavailable."""
    global PGVECTOR_ENABLED
    if engine.dialect.name != "postgresql" or PgVectorType is None:
        PGVECTOR_ENABLED = False
        return False

    try:
        with engine.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
            installed = conn.execute(
                text("SELECT 1 FROM pg_extension WHERE extname = 'vector'")
            ).scalar()
            PGVECTOR_ENABLED = bool(installed)
            return PGVECTOR_ENABLED
    except Exception:
        try:
            with engine.connect() as conn:
                installed = conn.execute(
                    text("SELECT 1 FROM pg_extension WHERE extname = 'vector'")
                ).scalar()
                PGVECTOR_ENABLED = bool(installed)
                return PGVECTOR_ENABLED
        except Exception:
            PGVECTOR_ENABLED = False
            return False


class EmbeddingVector(TypeDecorator):
    """Uses pgvector Vector(dim) when enabled on PostgreSQL, else JSON-encoded Text fallback."""

    impl = Text
    cache_ok = True

    def __init__(self, dim: int = EMBEDDING_DIM):
        super().__init__()
        self.dim = dim

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql" and PGVECTOR_ENABLED and PgVectorType is not None:
            return dialect.type_descriptor(PgVectorType(self.dim))
        return dialect.type_descriptor(Text())

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        if dialect.name == "postgresql" and PGVECTOR_ENABLED and PgVectorType is not None:
            return [float(x) for x in value]
        return json.dumps([float(x) for x in value])

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        if isinstance(value, str):
            stripped = value.strip()
            if stripped.startswith("["):
                return [float(x) for x in json.loads(stripped)]
        return [float(x) for x in value]


JSONBCompat = JSON().with_variant(JSONB, "postgresql")


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()