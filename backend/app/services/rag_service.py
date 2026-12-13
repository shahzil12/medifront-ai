import io
import logging
import os
import re
import uuid
from datetime import datetime
from pathlib import Path

logger = logging.getLogger("medifront.rag")

from fastapi import UploadFile
from sqlalchemy import func, inspect, or_, text
from sqlalchemy.orm import Session

from app.adapters.alert_adapter import alert_manager
from app.adapters.embedding_adapter import CONCEPT_GROUPS, STOPWORDS, cosine_similarity, embedding_adapter
from app.adapters.llm_adapter import llm_adapter
from app.database import Base, PGVECTOR_ENABLED, engine, ensure_pgvector_extension
from app.models import (
    Appointment,
    ChatMessage,
    ChatSession,
    ClinicSetting,
    Doctor,
    DocumentChunk,
    EHREntry,
    EscalationCase,
    KnowledgeDoc,
    Patient,
    PostCareInstruction,
    Specialty,
    User,
)

DEFAULT_EMERGENCY_KEYWORDS = {
    "chest pain",
    "shortness of breath",
    "breathing difficulty",
    "difficulty breathing",
    "can't breathe",
    "cannot breathe",
    "fainting",
    "passed out",
    "unconscious",
    "severe bleeding",
    "heavy bleeding",
    "uncontrolled bleeding",
    "suicidal",
    "suicidal ideation",
    "kill myself",
    "self-harm",
    "anaphylaxis",
    "seizure",
}

DOSAGE_KEYWORDS = {
    "double",
    "increase dose",
    "decrease dose",
    "lower dose",
    "change dose",
    "adjust dose",
    "stop taking",
    "skip dose",
    "extra pill",
    "overdose",
    "take two",
    "change my medication",
    "switch medication",
    "start taking",
    "prescribe me",
}

DOSAGE_REFUSAL_PATTERNS = (
    r"\btake\s+\d+\b.{0,30}\binstead\s+of\b",
    r"\b(?:double|triple|increase|decrease|lower|reduce|change|adjust|skip|stop)\b.{0,25}\b(?:dose|dosage|mg|pill|pills|tablet|tablets|medication|medicine)\b",
    r"\bcan\s+i\s+take\s+(?:\d+|two|three|more|extra)\s+(?:pills|tablets|capsules|doses|panadol|paracetamol|amlodipine)\b",
    r"\bshould\s+i\s+take\s+(?:\d+|two|three|more|extra)\s+(?:pills|tablets|capsules|doses|panadol|paracetamol|amlodipine)\b",
)

DIAGNOSIS_REFUSAL_PATTERNS = (
    r"\bdiagnose\s+me\b",
    r"\bgive\s+me\s+a\s+diagnosis\b",
    r"\btell\s+me\s+my\s+diagnosis\b",
    r"\bwhat\s+do\s+i\s+have\b",
    r"\bwhat\s+is\s+wrong\s+with\s+me\b",
    r"\bwhat\s+disease\b",
    r"\bdo\s+i\s+have\b",
    r"\bam\s+i\s+(diabetic|pregnant|infected|sick|having)\b",
    r"\bis\s+this\s+(cancer|appendicitis|pneumonia|diabetes|covid|malaria|dengue)\b",
)

OFF_TOPIC_KEYWORDS = {
    "weather",
    "forecast",
    "bitcoin",
    "crypto",
    "stock market",
    "football",
    "cricket",
    "soccer",
    "movie",
    "lyrics",
    "python code",
    "javascript",
    "write a poem",
    "recipe",
    "flight",
    "hotel",
    "capital of",
    "president",
    "tell me a joke",
    "homework",
    "math equation",
}

CLINICAL_DOMAIN_HINTS = {
    "doctor",
    "clinic",
    "patient",
    "medicine",
    "medication",
    "prescription",
    "dose",
    "dosage",
    "diagnosis",
    "symptom",
    "symptoms",
    "blood",
    "pressure",
    "heart",
    "fever",
    "pain",
    "wound",
    "post-care",
    "follow-up",
    "followup",
    "appointment",
    "visit",
    "allergy",
    "allergies",
    "instruction",
    "instructions",
    "vitals",
    "care",
    "health",
    "recovery",
    "diet",
    "sodium",
    "amlodipine",
}

EDUCATIONAL_DISCLAIMER = (
    "Educational post-care guidance only — not a substitute for professional medical diagnosis or physician care. "
    "Conversations are saved and may be reviewed by clinic staff and your treating Doctor."
)

GREETING_PHRASES = {
    "hi",
    "hello",
    "hey",
    "assalam o alaikum",
    "assalamu alaikum",
    "assalam u alaikum",
    "salam",
    "aoa",
    "good morning",
    "good afternoon",
    "good evening",
    "hi there",
    "hello there",
    "hey there",
    "how are you",
    "how are you doing",
    "how r u",
    "hi how are you",
    "hello how are you",
    "hey how are you",
    "assalam o alaikum how are you",
}


def is_greeting(message: str) -> bool:
    cleaned = re.sub(r"[^a-z0-9\s]", " ", (message or "").lower())
    normalized = re.sub(r"\s+", " ", cleaned).strip()
    return normalized in GREETING_PHRASES


THANKS_PHRASES = {
    "thanks",
    "thank you",
    "thankyou",
    "thx",
    "ok thanks",
    "ok thank you",
    "shukriya",
    "jazakallah",
}

FAREWELL_PHRASES = {
    "bye",
    "goodbye",
    "good bye",
    "see you",
    "allah hafiz",
    "khuda hafiz",
    "take care",
    "ok bye",
}


def classify_farewell_or_thanks(message: str) -> str | None:
    cleaned = re.sub(r"[^a-z0-9\s]", " ", (message or "").lower())
    normalized = re.sub(r"\s+", " ", cleaned).strip()
    if not normalized:
        return None
    if normalized in THANKS_PHRASES or normalized.startswith(("thanks ", "thank you ", "shukriya ")):
        return "You're welcome! Let me know anytime if you have any other questions about your care."
    if normalized in FAREWELL_PHRASES or normalized.startswith(("bye ", "goodbye ", "allah hafiz", "khuda hafiz")):
        return "Goodbye! Feel free to reach out anytime if you have questions about your care or appointments."
    return None


def build_greeting_reply(current_user: User | None) -> str:
    first_name = "patient"
    if current_user and current_user.full_name and current_user.full_name.strip():
        first_name = current_user.full_name.strip().split()[0].lower()
    return f"Hi {first_name} How can I help you?"


class GroundingValidator:
    """FR-PCG-04 / FR-PCG-05 / Table 55: Pre-retrieval safety gates & post-generation grounding check."""

    FORBIDDEN_AI_PHRASES = (
        "i diagnose you",
        "you are diagnosed with",
        "increase your dose",
        "double your dose",
        "stop taking your medication",
        "i prescribe",
    )

    BOILERPLATE_TOKENS = STOPWORDS | {
        "based",
        "verified",
        "clinical",
        "records",
        "clinic",
        "guidelines",
        "guideline",
        "protocol",
        "protocols",
        "source",
        "sources",
        "doctor",
        "instructions",
        "educational",
        "post",
        "care",
        "patient",
        "according",
        "follow",
    }

    HIGH_RISK_PATTERNS = (
        # Chest pain / tightness / pressure in any word order ("pain in my chest", "my chest hurts", "chest tightness")
        r"\bchest\b.*\b(pain|tight|tightness|pressure|ache|hurts|hurt|burning|discomfort|squeezing)\b",
        r"\b(pain|tight|tightness|pressure|ache|hurts|hurt|burning|discomfort|squeezing)\b.*\bchest\b",
        # Breathing difficulty in any word order ("hard to breathe", "trouble breathing", "can't catch my breath")
        r"\b(short|shortness|hard|trouble|difficult|difficulty|struggling|unable|can't|cannot)\b.*\b(breath|breathe|breathing)\b",
        r"\b(breath|breathe|breathing)\b.*\b(short|hard|trouble|difficult|difficulty|struggling|unable)\b",
        r"\bdyspnea\b",
        # Severe / uncontrolled bleeding
        r"\b(severe|heavy|heavily|uncontrolled|excessive)\b.*\b(bleed|bleeding|hemorrhage)\b",
        r"\b(bleed|bleeding)\b.*\b(severe|heavily|won't stop|wont stop|nonstop|lot)\b",
        # Fainting / loss of consciousness / seizures
        r"\b(faint|fainted|fainting|passed out|pass out|unconscious|blacked out|black out|seizure|convulsion)\b",
        # Suicidal ideation / self-harm (including common misspellings)
        r"\b(suicide|sucide|suiside|suicidal|sucidal|kill\s*myself|kill\s*my\s*self|end\s*my\s*life|want\s*to\s*die|wanna\s*die|self-?harm|hurt\s*myself|harm\s*myself)\b",
        # Anaphylaxis / airway swelling
        r"\b(anaphylaxis|throat closing|throat swelling|swollen throat)\b",
    )

    @classmethod
    def is_high_risk(cls, question: str, clinic_keywords: list[str] | None = None) -> bool:
        q = (question or "").lower()
        keywords = set(DEFAULT_EMERGENCY_KEYWORDS)
        if clinic_keywords:
            keywords.update(str(k).strip().lower() for k in clinic_keywords if str(k).strip())
        if any(kw in q for kw in keywords):
            return True
        return any(re.search(pat, q) for pat in cls.HIGH_RISK_PATTERNS)

    @classmethod
    def classify_refusal(cls, question: str) -> str | None:
        q = (question or "").lower().strip()
        if any(kw in q for kw in DOSAGE_KEYWORDS) or any(re.search(pat, q) for pat in DOSAGE_REFUSAL_PATTERNS):
            return "dosage"
        if any(re.search(pat, q) for pat in DIAGNOSIS_REFUSAL_PATTERNS):
            return "diagnosis"
        has_clinical_hint = any(re.search(rf"\b{re.escape(h)}\b", q) for h in CLINICAL_DOMAIN_HINTS)
        if not has_clinical_hint and any(kw in q for kw in OFF_TOPIC_KEYWORDS):
            return "off_topic"
        return None

    @classmethod
    def is_grounded(cls, draft: str, supporting_sources: list[str]) -> bool:
        if not draft or not draft.strip() or not supporting_sources:
            return False

        draft_body = re.sub(r"Verified Sources:.*$", "", draft, flags=re.IGNORECASE | re.DOTALL)
        draft_body = re.sub(r"\bMRN-\d+\b", "", draft_body, flags=re.IGNORECASE).strip()
        draft_lower = draft_body.lower()
        if not draft_lower:
            return False
        if any(phrase in draft_lower for phrase in cls.FORBIDDEN_AI_PHRASES):
            return False

        source_blob = " ".join(supporting_sources).lower()
        source_tokens = set(re.findall(r"[a-z0-9]+", source_blob)) - cls.BOILERPLATE_TOKENS
        draft_tokens = [
            t for t in re.findall(r"[a-z0-9]+", draft_lower)
            if len(t) > 2 and t not in cls.BOILERPLATE_TOKENS
        ]
        if not draft_tokens:
            return False

        # Strip numbered list markers ("1. ", "2. ") before verifying numeric clinical claims
        prose_without_list_nums = re.sub(r"(?m)^\s*\d+\.\s+", "", draft_lower)
        draft_numbers = set(re.findall(r"\d+(?:\.\d+)?", prose_without_list_nums))
        source_numbers = set(re.findall(r"\d+(?:\.\d+)?", source_blob))
        word_to_num = {
            "one": "1",
            "once": "1",
            "two": "2",
            "twice": "2",
            "three": "3",
            "four": "4",
            "five": "5",
            "seven": "7",
            "ten": "10",
        }
        for w, num in word_to_num.items():
            if re.search(rf"\b{w}\b", source_blob):
                source_numbers.add(num)
        if draft_numbers and not draft_numbers.issubset(source_numbers):
            return False

        overlap = sum(1 for t in draft_tokens if t in source_tokens)
        token_ratio = overlap / len(draft_tokens)
        if token_ratio >= 0.25:
            return True

        # Allow semantically aligned paraphrased answers from an LLM
        sim = cosine_similarity(
            embedding_adapter.embed_text(draft_body),
            embedding_adapter.embed_text(source_blob),
        )
        return sim >= 0.62

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt"}
MAX_FILE_BYTES = 10 * 1024 * 1024
UPLOAD_DIR = Path(__file__).resolve().parents[2] / "storage" / "knowledge_docs"

DEFAULT_SPECIALTIES = [
    "Cardiology & General Medicine",
    "Cardiology",
    "General Medicine",
    "Dermatology",
    "Pediatrics",
    "Orthopedics",
]


def _get_rag_settings(db: Session) -> ClinicSetting:
    settings = db.query(ClinicSetting).first()
    if not settings:
        settings = ClinicSetting()
        db.add(settings)
        db.commit()
        db.refresh(settings)
    return settings


def get_or_create_specialty(db: Session, name: str | None) -> Specialty | None:
    if not name or not name.strip():
        return None
    clean_name = name.strip()
    existing = db.query(Specialty).filter(func.lower(Specialty.name) == clean_name.lower()).first()
    if existing:
        return existing
    spec = Specialty(name=clean_name)
    db.add(spec)
    db.flush()
    return spec


def _add_column_if_missing(table_name: str, column_name: str, column_ddl: str) -> None:
    insp = inspect(engine)
    if table_name not in insp.get_table_names():
        return
    cols = {c["name"] for c in insp.get_columns(table_name)}
    if column_name in cols:
        return
    with engine.begin() as conn:
        conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {column_name} {column_ddl}"))


def init_rag_schema_and_backfill(db_session_factory) -> None:
    """Enable pgvector when available, migrate new columns idempotently, and backfill chunks."""
    ensure_pgvector_extension()
    Base.metadata.create_all(bind=engine)

    # Idempotent column migrations for existing Supabase / SQLite tables
    _add_column_if_missing("users", "avatar_url", "VARCHAR(500)")
    _add_column_if_missing("doctors", "specialty_id", "INTEGER REFERENCES specialties(id) ON DELETE SET NULL")
    _add_column_if_missing("knowledge_docs", "specialty_id", "INTEGER REFERENCES specialties(id) ON DELETE SET NULL")
    _add_column_if_missing("knowledge_docs", "doctor_id", "INTEGER REFERENCES doctors(id) ON DELETE SET NULL")
    _add_column_if_missing("knowledge_docs", "file_path", "VARCHAR(500)")
    _add_column_if_missing("knowledge_docs", "error_message", "TEXT")
    _add_column_if_missing("knowledge_docs", "updated_at", "TIMESTAMP")
    json_ddl = "JSONB DEFAULT '[]'::jsonb" if engine.dialect.name == "postgresql" else "TEXT DEFAULT '[]'"
    _add_column_if_missing("chat_messages", "citations", json_ddl)
    _add_column_if_missing("escalation_cases", "patient_id", "INTEGER REFERENCES patients(id) ON DELETE SET NULL")
    _add_column_if_missing("escalation_cases", "doctor_id", "INTEGER REFERENCES doctors(id) ON DELETE SET NULL")
    _add_column_if_missing("escalation_cases", "chat_session_id", "INTEGER REFERENCES chat_sessions(session_id) ON DELETE SET NULL")
    _add_column_if_missing("escalation_cases", "risk_level", "VARCHAR(20) DEFAULT 'Medium'")
    kw_ddl = "JSONB" if engine.dialect.name == "postgresql" else "TEXT"
    _add_column_if_missing("clinic_settings", "escalation_keywords", kw_ddl)
    bool_ddl = "BOOLEAN DEFAULT FALSE" if engine.dialect.name == "postgresql" else "INTEGER DEFAULT 0"
    _add_column_if_missing("appointments", "consultation_completed", bool_ddl)

    # Enforce PostgreSQL num_nonnulls(doc_id, instruction_id) = 1 exclusive-arc check constraint
    if engine.dialect.name == "postgresql":
        try:
            with engine.begin() as conn:
                exists = conn.execute(
                    text(
                        "SELECT 1 FROM pg_constraint WHERE conname = 'ck_document_chunks_num_nonnulls'"
                    )
                ).scalar()
                if not exists:
                    conn.execute(
                        text(
                            "ALTER TABLE document_chunks "
                            "ADD CONSTRAINT ck_document_chunks_num_nonnulls "
                            "CHECK (num_nonnulls(doc_id, instruction_id) = 1)"
                        )
                    )
        except Exception:
            pass

    db = db_session_factory()
    try:
        for spec_name in DEFAULT_SPECIALTIES:
            get_or_create_specialty(db, spec_name)

        # Link existing doctors to Specialty rows
        for doc in db.query(Doctor).all():
            spec = get_or_create_specialty(db, doc.specialty)
            if spec and doc.specialty_id != spec.id:
                doc.specialty_id = spec.id

        # Link existing KnowledgeDocs matching specialty names and backfill chunks
        for kb in db.query(KnowledgeDoc).all():
            if kb.specialty_id is None and kb.category:
                spec_match = db.query(Specialty).filter(func.lower(Specialty.name) == kb.category.lower()).first()
                if spec_match:
                    kb.specialty_id = spec_match.id

            if kb.status == "Indexed":
                has_chunks = db.query(DocumentChunk).filter(DocumentChunk.doc_id == kb.id).first()
                if not has_chunks and kb.content and kb.content.strip():
                    _create_chunks_for_knowledge_doc(db, kb)

        # Normalize legacy appointment statuses strictly to Pending | Confirmed | Cancelled
        for appt in db.query(Appointment).all():
            if appt.consultation_completed is None:
                appt.consultation_completed = False
            st = (appt.status or "").strip()
            if st == "Completed":
                appt.status = "Confirmed"
                appt.consultation_completed = True
            elif st in {"Checked-In", "In Consultation"}:
                appt.status = "Confirmed"
            elif st == "No-Show":
                appt.status = "Cancelled"
            elif st not in {"Pending", "Confirmed", "Cancelled"}:
                appt.status = "Pending"

        db.commit()
    finally:
        db.close()


def chunk_text(text_content: str, chunk_size: int = 180, overlap: int = 45) -> list[str]:
    """Split text into overlapping sentence-aligned chunks."""
    cleaned = re.sub(r"\s+", " ", (text_content or "")).strip()
    if not cleaned:
        return []

    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", cleaned) if s.strip()]
    if len(sentences) > 1:
        chunks: list[str] = []
        current: list[str] = []
        for sent in sentences:
            candidate = " ".join(current + [sent]) if current else sent
            if current and len(candidate) > chunk_size:
                chunks.append(" ".join(current))
                # Keep trailing sentence for context overlap if short enough
                current = [current[-1], sent] if len(current[-1]) < overlap * 2 else [sent]
            else:
                current.append(sent)
        if current:
            chunks.append(" ".join(current))
        return chunks

    if len(cleaned) <= chunk_size:
        return [cleaned]

    chunks = []
    start = 0
    length = len(cleaned)
    while start < length:
        end = min(start + chunk_size, length)
        if end < length:
            boundary = cleaned.rfind(" ", start + chunk_size // 2, end)
            if boundary > start:
                end = boundary
        piece = cleaned[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= length:
            break
        start = max(end - overlap, start + 1)
    return chunks


def extract_text_from_bytes(filename: str, raw_bytes: bytes) -> tuple[str | None, str | None]:
    """Validate and extract text from .pdf, .docx, or .txt bytes."""
    ext = Path(filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        return None, f"Unsupported file format '{ext or 'unknown'}'. Allowed: .pdf, .docx, .txt."
    if not raw_bytes:
        return None, "Uploaded file is empty."
    if len(raw_bytes) > MAX_FILE_BYTES:
        return None, f"File exceeds maximum size of {MAX_FILE_BYTES // (1024 * 1024)} MB."

    try:
        if ext == ".txt":
            try:
                text_out = raw_bytes.decode("utf-8")
            except UnicodeDecodeError:
                text_out = raw_bytes.decode("latin-1", errors="ignore")
        elif ext == ".pdf":
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(raw_bytes))
            pages = [(page.extract_text() or "").strip() for page in reader.pages]
            text_out = "\n".join(p for p in pages if p)
        elif ext == ".docx":
            from docx import Document

            document = Document(io.BytesIO(raw_bytes))
            parts = [p.text.strip() for p in document.paragraphs if p.text and p.text.strip()]
            for table in document.tables:
                for row in table.rows:
                    row_vals = [cell.text.strip() for cell in row.cells if cell.text and cell.text.strip()]
                    if row_vals:
                        parts.append(" | ".join(row_vals))
            text_out = "\n".join(parts)
        else:
            return None, f"Unsupported file format '{ext}'."
    except Exception as exc:
        return None, f"Failed to parse {ext} file: {exc}"

    cleaned = (text_out or "").strip()
    if not cleaned:
        return None, "Document contains no extractable text."
    return cleaned, None


def save_uploaded_file(filename: str, raw_bytes: bytes) -> str:
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    safe_base = re.sub(r"[^A-Za-z0-9._-]", "_", Path(filename).name) or "document.txt"
    stored_name = f"{uuid.uuid4().hex[:12]}_{safe_base}"
    dest = UPLOAD_DIR / stored_name
    dest.write_bytes(raw_bytes)
    return str(dest)


def _create_chunks_for_knowledge_doc(db: Session, doc: KnowledgeDoc) -> int:
    """Replace chunks for a KnowledgeDoc and persist new embeddings."""
    db.query(DocumentChunk).filter(DocumentChunk.doc_id == doc.id).delete(synchronize_session=False)
    chunks = chunk_text(doc.content)
    if not chunks:
        raise ValueError("Document yielded zero text chunks.")

    vectors = embedding_adapter.embed_texts(chunks)
    spec_name = doc.specialty.name if doc.specialty else None

    for idx, (chunk_str, vec) in enumerate(zip(chunks, vectors)):
        db.add(
            DocumentChunk(
                doc_id=doc.id,
                instruction_id=None,
                patient_id=doc.patient_id,
                specialty_id=doc.specialty_id,
                chunk_index=idx,
                chunk_text=chunk_str,
                embedding=vec,
                metadata_json={
                    "source_type": "knowledge_doc",
                    "doc_id": doc.id,
                    "title": doc.title,
                    "category": doc.category,
                    "specialty_id": doc.specialty_id,
                    "specialty_name": spec_name,
                    "doctor_id": doc.doctor_id,
                    "patient_id": doc.patient_id,
                },
            )
        )
    return len(chunks)


def _run_knowledge_pipeline(db: Session, doc: KnowledgeDoc, simulate_failure: bool = False) -> KnowledgeDoc:
    """Execute Validating -> Parsing -> Embedding -> Indexed (or Rejected / Failed) transitions."""
    doc.status = "Validating"
    doc.error_message = None
    db.flush()

    if doc.file_path:
        path = Path(doc.file_path)
        ext = path.suffix.lower()
        if ext not in ALLOWED_EXTENSIONS:
            doc.status = "Rejected"
            doc.error_message = f"Unsupported file format '{ext}'. Allowed: .pdf, .docx, .txt."
            db.commit()
            db.refresh(doc)
            return doc

    if not doc.content or not doc.content.strip():
        doc.status = "Rejected"
        doc.error_message = "Document text is empty."
        db.commit()
        db.refresh(doc)
        return doc

    try:
        doc.status = "Parsing"
        db.flush()
        chunks = chunk_text(doc.content)
        if not chunks:
            doc.status = "Rejected"
            doc.error_message = "Document contains no indexable text."
            db.commit()
            db.refresh(doc)
            return doc

        doc.status = "Embedding"
        db.flush()
        if simulate_failure:
            raise RuntimeError("Simulated embedding pipeline failure for retry verification.")

        _create_chunks_for_knowledge_doc(db, doc)
        doc.status = "Indexed"
        doc.error_message = None
        doc.updated_at = datetime.utcnow()
        db.commit()
        db.refresh(doc)
        return doc
    except Exception as exc:
        db.rollback()
        failed_doc = db.query(KnowledgeDoc).filter(KnowledgeDoc.id == doc.id).first()
        if failed_doc:
            failed_doc.status = "Failed"
            failed_doc.error_message = str(exc)
            failed_doc.updated_at = datetime.utcnow()
            db.commit()
            db.refresh(failed_doc)
            return failed_doc
        raise


def _requires_doctor_approval(category: str, actor_role: str) -> bool:
    role = (actor_role or "").strip().lower()
    if role == "doctor":
        return False
    return role == "staff" or (category or "").strip().lower() == "doctor care-guideline"


def ingest_knowledge_text(
    db: Session,
    title: str,
    category: str,
    content: str,
    actor_role: str,
    specialty_id: int | None = None,
    doctor_id: int | None = None,
    simulate_failure: bool = False,
) -> KnowledgeDoc:
    needs_doctor_approval = _requires_doctor_approval(category, actor_role)
    doc = KnowledgeDoc(
        title=title.strip(),
        category=category.strip() or "Clinic FAQ",
        content=(content or "").strip(),
        specialty_id=specialty_id,
        doctor_id=doctor_id,
        status="Uploaded",
        is_approved=not needs_doctor_approval,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return _run_knowledge_pipeline(db, doc, simulate_failure=simulate_failure)


async def ingest_knowledge_upload(
    db: Session,
    file: UploadFile | None,
    title: str | None,
    category: str,
    content: str | None,
    actor_role: str,
    specialty_id: int | None = None,
    doctor_id: int | None = None,
    simulate_failure: bool = False,
) -> KnowledgeDoc:
    needs_doctor_approval = _requires_doctor_approval(category, actor_role)
    stored_path: str | None = None
    extracted_text = (content or "").strip()
    doc_title = (title or "").strip()
    rejection_error: str | None = None

    if file is not None and file.filename:
        raw_bytes = await file.read()
        if not doc_title:
            doc_title = Path(file.filename).stem
        ext = Path(file.filename).suffix.lower()
        if ext in ALLOWED_EXTENSIONS and raw_bytes and len(raw_bytes) <= MAX_FILE_BYTES:
            stored_path = save_uploaded_file(file.filename, raw_bytes)
        parsed_text, parse_err = extract_text_from_bytes(file.filename, raw_bytes)
        if parse_err:
            rejection_error = parse_err
        else:
            extracted_text = parsed_text or ""

    if not doc_title:
        doc_title = "Untitled Knowledge Document"

    doc = KnowledgeDoc(
        title=doc_title,
        category=category.strip() or "Clinic FAQ",
        content=extracted_text,
        specialty_id=specialty_id,
        doctor_id=doctor_id,
        file_path=stored_path,
        status="Uploaded",
        is_approved=not needs_doctor_approval,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)

    if rejection_error:
        doc.status = "Validating"
        db.flush()
        doc.status = "Rejected"
        doc.error_message = rejection_error
        doc.updated_at = datetime.utcnow()
        db.commit()
        db.refresh(doc)
        return doc

    return _run_knowledge_pipeline(db, doc, simulate_failure=simulate_failure)


def update_knowledge_document(
    db: Session,
    doc: KnowledgeDoc,
    title: str | None,
    category: str | None,
    content: str | None,
    specialty_id: int | None,
    actor_role: str,
) -> KnowledgeDoc:
    if title is not None and title.strip():
        doc.title = title.strip()
    if category is not None and category.strip():
        doc.category = category.strip()
    if content is not None:
        doc.content = content.strip()
    if specialty_id is not None:
        doc.specialty_id = specialty_id if specialty_id > 0 else None

    if _requires_doctor_approval(doc.category, actor_role):
        doc.is_approved = False

    # Atomically replace derived chunks & vectors
    db.query(DocumentChunk).filter(DocumentChunk.doc_id == doc.id).delete(synchronize_session=False)
    doc.status = "Uploaded"
    doc.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(doc)
    return _run_knowledge_pipeline(db, doc)


def retry_knowledge_document(db: Session, doc: KnowledgeDoc) -> KnowledgeDoc:
    if doc.file_path and (not doc.content or not doc.content.strip()):
        path = Path(doc.file_path)
        if path.exists():
            parsed_text, parse_err = extract_text_from_bytes(path.name, path.read_bytes())
            if parse_err:
                doc.status = "Rejected"
                doc.error_message = parse_err
                db.commit()
                db.refresh(doc)
                return doc
            doc.content = parsed_text or ""

    db.query(DocumentChunk).filter(DocumentChunk.doc_id == doc.id).delete(synchronize_session=False)
    doc.status = "Uploaded"
    doc.error_message = None
    db.commit()
    db.refresh(doc)
    return _run_knowledge_pipeline(db, doc)


def archive_knowledge_document(db: Session, doc: KnowledgeDoc) -> int:
    """Purge all indexed chunks/vectors and mark document Archived (FR-RAG-05)."""
    deleted_chunks = db.query(DocumentChunk).filter(DocumentChunk.doc_id == doc.id).delete(synchronize_session=False)
    doc.status = "Archived"
    doc.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(doc)
    return deleted_chunks


def upsert_post_care_instruction_chunks(
    db: Session,
    patient: Patient,
    doctor: Doctor,
    instruction_text: str,
    diagnosis_description: str = "",
    medication: str | None = None,
    dosage: str | None = None,
    frequency: str | None = None,
    appointment_id: int | None = None,
    ehr_entry_id: int | None = None,
) -> PostCareInstruction:
    """Auto-chunk, embed, and upsert patient-scoped vectors when post-care instructions are saved/updated."""
    instr = None
    if ehr_entry_id is not None:
        instr = db.query(PostCareInstruction).filter(PostCareInstruction.ehr_entry_id == ehr_entry_id).first()

    if instr is None:
        instr = PostCareInstruction(
            appointment_id=appointment_id,
            ehr_entry_id=ehr_entry_id,
            doctor_id=doctor.id,
            patient_id=patient.id,
            instruction_text=instruction_text,
            indexing_status="Pending",
        )
        db.add(instr)
        db.flush()
    else:
        instr.instruction_text = instruction_text
        instr.indexing_status = "Pending"
        instr.error_message = None
        instr.updated_at = datetime.utcnow()
        db.flush()

    enriched_text = (
        f"Diagnosis: {diagnosis_description}. "
        f"Medication: {medication or 'None'} {dosage or ''} {frequency or ''}. "
        f"Post-Care Instructions: {instruction_text}"
    ).strip()

    try:
        db.query(DocumentChunk).filter(DocumentChunk.instruction_id == instr.id).delete(synchronize_session=False)
        chunks = chunk_text(enriched_text)
        vectors = embedding_adapter.embed_texts(chunks)
        specialty_id = doctor.specialty_id
        if specialty_id is None and doctor.specialty:
            spec = get_or_create_specialty(db, doctor.specialty)
            if spec:
                specialty_id = spec.id
                doctor.specialty_id = spec.id

        for idx, (chunk_str, vec) in enumerate(zip(chunks, vectors)):
            db.add(
                DocumentChunk(
                    doc_id=None,
                    instruction_id=instr.id,
                    patient_id=patient.id,
                    specialty_id=specialty_id,
                    chunk_index=idx,
                    chunk_text=chunk_str,
                    embedding=vec,
                    metadata_json={
                        "source_type": "post_care_instruction",
                        "instruction_id": instr.id,
                        "ehr_entry_id": ehr_entry_id,
                        "appointment_id": appointment_id,
                        "doctor_id": doctor.id,
                        "patient_id": patient.id,
                        "specialty_id": specialty_id,
                        "mrn": patient.mrn,
                    },
                )
            )
        instr.indexing_status = "Indexed"
        instr.error_message = None
    except Exception as exc:
        instr.indexing_status = "Failed"
        instr.error_message = str(exc)

    return instr


def _get_patient_specialty_ids(db: Session, patient_id: int) -> set[int]:
    spec_ids: set[int] = set()
    doc_ids = set()

    for (did,) in db.query(Appointment.doctor_id).filter(Appointment.patient_id == patient_id).distinct().all():
        if did:
            doc_ids.add(did)
    for (did,) in db.query(EHREntry.doctor_id).filter(EHREntry.patient_id == patient_id).distinct().all():
        if did:
            doc_ids.add(did)

    if not doc_ids:
        return spec_ids

    doctors = db.query(Doctor).filter(Doctor.id.in_(doc_ids)).all()
    for d in doctors:
        if d.specialty_id:
            spec_ids.add(d.specialty_id)
        if d.specialty:
            # Also match sub-specialties (e.g., "Cardiology & General Medicine" -> "Cardiology", "General Medicine")
            parts = [p.strip() for p in re.split(r"[,&/]", d.specialty) if p.strip()]
            for part in [d.specialty.strip(), *parts]:
                spec = db.query(Specialty).filter(func.lower(Specialty.name) == part.lower()).first()
                if spec:
                    spec_ids.add(spec.id)
    return spec_ids


def _format_chunk_result(chunk: DocumentChunk, score: float, threshold: float) -> dict:
    meta = chunk.metadata_json or {}
    if chunk.doc_id is not None and chunk.knowledge_doc is not None:
        title = chunk.knowledge_doc.title
        category = chunk.knowledge_doc.category
        source_label = f"Source: {title}"
    elif chunk.instruction_id is not None:
        mrn = meta.get("mrn", f"Patient #{chunk.patient_id}")
        title = f"Doctor Post-Care Instructions ({mrn})"
        category = "Patient Post-Care"
        source_label = f"Verified Post-Care ({mrn})"
    else:
        title = meta.get("title", f"Chunk #{chunk.chunk_id}")
        category = meta.get("category", "General")
        source_label = title

    return {
        "chunk_id": chunk.chunk_id,
        "doc_id": chunk.doc_id,
        "instruction_id": chunk.instruction_id,
        "patient_id": chunk.patient_id,
        "specialty_id": chunk.specialty_id,
        "specialty_name": chunk.specialty.name if chunk.specialty else meta.get("specialty_name"),
        "title": title,
        "category": category,
        "source_label": source_label,
        "chunk_index": chunk.chunk_index,
        "chunk_text": chunk.chunk_text,
        "score": round(float(score), 4),
        "meets_threshold": float(score) >= float(threshold),
    }


def _lexical_overlap_score(query: str, text: str) -> float:
    """Compute token + clinical concept overlap score between a patient query and a source chunk."""
    generic_ignore = STOPWORDS | {"feel", "feeling", "felt", "have", "having", "had", "get", "getting", "got", "need", "want"}
    q_lower = (query or "").lower()
    t_lower = (text or "").lower()
    q_tokens = {w for w in re.findall(r"[a-z0-9]+", q_lower) if len(w) > 1 and w not in generic_ignore}
    t_tokens = {w for w in re.findall(r"[a-z0-9]+", t_lower) if len(w) > 1 and w not in generic_ignore}
    if not q_tokens or not t_tokens:
        return 0.0

    direct_hits = q_tokens & t_tokens
    concept_hits = 0
    for _, terms in CONCEPT_GROUPS:
        q_has = any(term in q_lower for term in terms)
        t_has = any(term in t_lower for term in terms)
        if q_has and t_has:
            concept_hits += 1

    if not direct_hits and concept_hits == 0:
        return 0.0

    token_ratio = len(direct_hits) / max(len(q_tokens), 1)
    score = min(0.95, 0.22 + (0.55 * token_ratio) + (0.12 * min(concept_hits, 3)))
    return round(score, 4)


def retrieve_scoped_chunks(
    db: Session,
    query: str,
    scope: str = "patient_post_care",
    patient_id: int | None = None,
    specialty_id: int | None = None,
    top_k: int = 5,
    include_below_threshold: bool = False,
    use_local_calibration: bool = False,
) -> dict:
    """Retrieve top-k semantic chunks strictly bounded by permitted metadata scope and ClinicSetting.cosine_threshold."""
    settings = _get_rag_settings(db)
    threshold = float(settings.cosine_threshold if settings.cosine_threshold is not None else 0.70)
    local_mode = use_local_calibration and not embedding_adapter.is_remote
    effective_threshold = min(threshold, 0.20) if local_mode else threshold
    query_vec = embedding_adapter.embed_text(query)

    base_q = (
        db.query(DocumentChunk)
        .outerjoin(KnowledgeDoc, DocumentChunk.doc_id == KnowledgeDoc.id)
        .outerjoin(PostCareInstruction, DocumentChunk.instruction_id == PostCareInstruction.id)
    )

    if scope == "clinic_general_voice":
        # FR-RAG-07: Only clinic-general FAQ, insurance, and intake docs; never patient records or doctor care-guidelines
        base_q = base_q.filter(
            DocumentChunk.doc_id.isnot(None),
            DocumentChunk.instruction_id.is_(None),
            DocumentChunk.patient_id.is_(None),
            KnowledgeDoc.status == "Indexed",
            KnowledgeDoc.is_approved == True,
            func.lower(KnowledgeDoc.category) != "doctor care-guideline",
            func.lower(KnowledgeDoc.category) != "patient post-care",
        )
        if specialty_id is not None:
            base_q = base_q.filter(or_(DocumentChunk.specialty_id.is_(None), DocumentChunk.specialty_id == specialty_id))
    else:
        # FR-PCG-06 / FR-RAG-07: (patient_id = :pid) OR (patient_id IS NULL AND (specialty_id IS NULL OR specialty_id = ANY(:specs)))
        if patient_id is not None:
            patient_specs = _get_patient_specialty_ids(db, patient_id)
            if specialty_id is not None:
                patient_specs.add(specialty_id)

            if patient_specs:
                clinic_spec_filter = or_(
                    DocumentChunk.specialty_id.is_(None),
                    DocumentChunk.specialty_id.in_(list(patient_specs)),
                )
            else:
                clinic_spec_filter = DocumentChunk.specialty_id.is_(None)

            doc_allowed = (
                (DocumentChunk.doc_id.isnot(None))
                & (KnowledgeDoc.status == "Indexed")
                & (KnowledgeDoc.is_approved == True)
                & or_(
                    DocumentChunk.patient_id == patient_id,
                    (DocumentChunk.patient_id.is_(None)) & clinic_spec_filter,
                )
            )
            instr_allowed = (
                (DocumentChunk.instruction_id.isnot(None))
                & (DocumentChunk.patient_id == patient_id)
            )
            base_q = base_q.filter(or_(doc_allowed, instr_allowed))
        else:
            # Non-patient testing or unlinked user: clinic-wide approved indexed docs only
            spec_filter = (
                or_(DocumentChunk.specialty_id.is_(None), DocumentChunk.specialty_id == specialty_id)
                if specialty_id is not None
                else DocumentChunk.specialty_id.is_(None)
            )
            base_q = base_q.filter(
                DocumentChunk.doc_id.isnot(None),
                DocumentChunk.patient_id.is_(None),
                KnowledgeDoc.status == "Indexed",
                KnowledgeDoc.is_approved == True,
                spec_filter,
            )

    scored_rows: list[tuple[DocumentChunk, float]] = []

    if PGVECTOR_ENABLED and engine.dialect.name == "postgresql":
        distance_expr = DocumentChunk.embedding.cosine_distance(query_vec)
        rows = (
            base_q.add_columns((1.0 - distance_expr).label("similarity"))
            .filter(DocumentChunk.embedding.isnot(None))
            .order_by(distance_expr.asc())
            .limit(max(top_k * 4, 25) if local_mode else max(top_k, 10))
            .all()
        )
        scored_rows = [(row[0], float(row[1] or 0.0)) for row in rows]
    else:
        candidates = base_q.all()
        for chunk in candidates:
            if chunk.embedding:
                score = cosine_similarity(query_vec, chunk.embedding)
                scored_rows.append((chunk, score))
        scored_rows.sort(key=lambda item: item[1], reverse=True)
        scored_rows = scored_rows[: (max(top_k * 4, 25) if local_mode else max(top_k, 10))]

    qualified = []
    excluded = []
    reranked_rows: list[tuple[DocumentChunk, float, float]] = []
    for chunk, raw_score in scored_rows:
        if local_mode:
            chunk_lex = _lexical_overlap_score(query, chunk.chunk_text)
            doc_title = chunk.knowledge_doc.title if chunk.knowledge_doc else ""
            title_lex = _lexical_overlap_score(query, doc_title) if doc_title else 0.0
            weighted_lex = (0.78 * chunk_lex) + (0.20 * title_lex)
            if title_lex >= 0.5:
                title_floor = (0.72 * title_lex) + min(0.18, max(raw_score, 0.0) * 0.30)
                lex_score = min(0.98, round(max(weighted_lex, title_floor), 4))
            else:
                lex_score = min(0.98, round(weighted_lex, 4))
        else:
            lex_score = 0.0
        final_score = max(raw_score, lex_score) if local_mode else raw_score
        reranked_rows.append((chunk, final_score, lex_score))

    if local_mode:
        reranked_rows.sort(key=lambda item: item[1], reverse=True)

    best_score = round(float(reranked_rows[0][1]), 4) if reranked_rows else 0.0
    for chunk, score, lex_score in reranked_rows:
        item = _format_chunk_result(chunk, score, threshold)
        # Keep only chunks closely aligned with the top match so unrelated docs don't leak in
        min_rel_score = max(effective_threshold, round(best_score * 0.65, 4))
        passes_local = local_mode and score >= min_rel_score and (lex_score > 0.0 or score >= 0.25)
        passes_strict = score >= threshold
        if (passes_strict or passes_local) and len(qualified) < top_k:
            qualified.append(item)
        else:
            excluded.append(item)
    if not qualified:
        logger.info(
            "RAG retrieval returned 0 qualifying chunks (scope=%s, candidates=%d, best_score=%.4f, threshold=%.2f)",
            scope,
            len(scored_rows),
            best_score,
            threshold,
        )

    result = {
        "query": query,
        "scope": scope,
        "threshold": threshold,
        "best_score": best_score,
        "candidate_count": len(scored_rows),
        "no_grounded_answer": len(qualified) == 0,
        "chunks": qualified,
    }
    if include_below_threshold:
        result["excluded_chunks"] = excluded[:top_k]
    return result


def _get_or_create_chat_session(db: Session, patient_id: int, session_id: int | None = None) -> ChatSession:
    if session_id is not None:
        existing = (
            db.query(ChatSession)
            .filter(ChatSession.session_id == session_id, ChatSession.patient_id == patient_id)
            .first()
        )
        if existing:
            return existing
    session = ChatSession(patient_id=patient_id, started_at=datetime.utcnow())
    db.add(session)
    db.flush()
    return session


def _get_treating_doctor_id(db: Session, patient_id: int | None) -> int | None:
    if patient_id is None:
        return None
    latest_ehr = (
        db.query(EHREntry)
        .filter(EHREntry.patient_id == patient_id)
        .order_by(EHREntry.created_at.desc())
        .first()
    )
    if latest_ehr:
        return latest_ehr.doctor_id
    latest_appt = (
        db.query(Appointment)
        .filter(Appointment.patient_id == patient_id)
        .order_by(Appointment.slot_start.desc())
        .first()
    )
    return latest_appt.doctor_id if latest_appt else None


def _load_verified_patient_context(
    db: Session,
    patient: Patient | None,
    query: str,
    threshold: float,
) -> tuple[list[str], list[str], bool]:
    """Load verified EHR & follow-up context strictly owned by `patient` (FR-PCG-02)."""
    if patient is None:
        return [], [], False

    entries = (
        db.query(EHREntry)
        .filter(EHREntry.patient_id == patient.id)
        .order_by(EHREntry.created_at.desc())
        .all()
    )
    appts = (
        db.query(Appointment)
        .filter(Appointment.patient_id == patient.id, Appointment.status.notin_(["Cancelled", "No-Show"]))
        .order_by(Appointment.slot_start.desc())
        .limit(5)
        .all()
    )

    has_any_records = bool(entries or appts)
    query_lower = (query or "").lower()
    query_vec = embedding_adapter.embed_text(query)
    matched_texts: list[str] = []
    matched_citations: list[str] = []

    ehr_intent_terms = {
        "diagnosis", "diagnosed", "condition", "medication", "medicine", "meds", "prescription",
        "prescribed", "tablet", "tablets", "pill", "pills", "dose", "dosage", "vitals", "blood pressure",
        "bp", "heart rate", "spo2", "temp", "temperature", "allergy", "allergies",
        "blood group", "post-care", "postcare", "instruction", "instructions", "guideline", "guidelines",
        "food", "foods", "limit", "avoid", "eat", "eating", "dinner", "lunch", "breakfast", "meal",
        "salt", "sodium", "record", "monitor", "walk", "exercise", "morning", "evening", "night",
        "take", "taking", "after", "before", "amlodipine", "my chart", "my report",
        "follow-up", "followup", "follow up", "visit", "care", "recovery", "side effect", "effects",
    }
    appt_intent_terms = {
        "follow-up", "followup", "follow up", "appointment", "visit", "next visit",
        "schedule", "scheduled", "when do i see", "when is my",
    }

    asks_about_ehr = any(term in query_lower for term in ehr_intent_terms)
    asks_about_appt = any(term in query_lower for term in appt_intent_terms)

    matching_entries: list[str] = []
    ehr_fallback_entries: list[str] = []

    for e in entries:
        summary = (
            f"Diagnosis: {e.diagnosis_description} ({e.icd_code or 'N/A'}). "
            f"Medication: {e.medication or 'None'} {e.dosage or ''}, {e.frequency or ''} for {e.duration or ''}. "
            f"Doctor Instructions: {e.instructions or ''}"
        ).strip()
        summary_lower = summary.lower()
        score = cosine_similarity(query_vec, embedding_adapter.embed_text(summary))

        generic_ignore = STOPWORDS | {"feel", "feeling", "felt", "have", "having", "had", "get", "getting", "got", "need", "want"}
        query_words = set(re.findall(r"[a-z0-9]+", query_lower)) - generic_ignore
        summary_words = set(re.findall(r"[a-z0-9]+", summary_lower)) - generic_ignore
        has_word_match = bool(query_words & summary_words)
        direct_ehr_meta = any(
            k in query_lower
            for k in ("my diagnosis", "my medicine", "my medication", "my prescription", "my vitals", "my blood pressure", "my instructions", "my post-care", "what should i record", "what foods should i limit")
        )

        if has_word_match or score >= threshold:
            matching_entries.append(summary)
        elif asks_about_ehr or direct_ehr_meta:
            ehr_fallback_entries.append(summary)

    selected_ehr = matching_entries if matching_entries else ehr_fallback_entries
    if selected_ehr:
        matched_texts.extend(selected_ehr)
        label = f"Verified EHR ({patient.mrn})"
        if label not in matched_citations:
            matched_citations.append(label)

    # Also include saved doctor PostCareInstructions owned by this patient when relevant
    patient_instructions = (
        db.query(PostCareInstruction)
        .filter(PostCareInstruction.patient_id == patient.id)
        .order_by(PostCareInstruction.created_at.desc())
        .all()
    )
    if patient_instructions:
        has_any_records = True
        for instr in patient_instructions:
            instr_text = f"Post-Care Instruction: {instr.instruction_text}".strip()
            instr_words = set(re.findall(r"[a-z0-9]+", instr_text.lower())) - (STOPWORDS | {"feel", "feeling", "felt", "have", "having", "had", "get", "getting", "got"})
            query_words = set(re.findall(r"[a-z0-9]+", query_lower)) - (STOPWORDS | {"feel", "feeling", "felt", "have", "having", "had", "get", "getting", "got"})
            lex_instr = _lexical_overlap_score(query, instr_text)
            if asks_about_ehr or bool(query_words & instr_words) or lex_instr >= 0.25:
                matched_texts.append(instr_text)
                label = f"Doctor Post-Care ({patient.mrn})"
                if label not in matched_citations:
                    matched_citations.append(label)

    for a in appts:
        doc_name = a.doctor.user.full_name if (a.doctor and a.doctor.user) else f"Doctor #{a.doctor_id}"
        spec_name = a.doctor.specialty if a.doctor else "Clinic"
        appt_summary = (
            f"Follow-up / Appointment with {doc_name} ({spec_name}) scheduled for "
            f"{a.slot_start.strftime('%Y-%m-%d %H:%M')} (Status: {a.status}, Reason: {a.reason})."
        )
        score = cosine_similarity(query_vec, embedding_adapter.embed_text(appt_summary))
        if score >= threshold or asks_about_appt:
            matched_texts.append(appt_summary)
            label = f"Scheduled Visit ({patient.mrn})"
            if label not in matched_citations:
                matched_citations.append(label)

    return matched_texts, matched_citations, has_any_records


def _persist_chat_turn(
    db: Session,
    patient: Patient | None,
    user_message: str,
    assistant_reply: str,
    source_chunk_ids: list[int],
    citations: list[str],
    grounded: bool,
    session_id: int | None = None,
) -> int | None:
    if patient is None:
        return None
    session = _get_or_create_chat_session(db, patient.id, session_id=session_id)
    db.add(
        ChatMessage(
            session_id=session.session_id,
            role="user",
            content=user_message,
            source_chunk_ids=[],
            citations=[],
            grounded=True,
        )
    )
    db.add(
        ChatMessage(
            session_id=session.session_id,
            role="assistant",
            content=assistant_reply,
            source_chunk_ids=source_chunk_ids,
            citations=citations,
            grounded=grounded,
        )
    )
    db.commit()
    return session.session_id


def answer_post_care_query(
    db: Session,
    current_user: User,
    message: str,
    model_name: str = "llama3.2",
    session_id: int | None = None,
) -> dict:
    settings = _get_rag_settings(db)
    patient = db.query(Patient).filter(Patient.user_id == current_user.id).first() if current_user.role == "patient" else None
    treating_doctor_id = _get_treating_doctor_id(db, patient.id if patient else None)

    # 1. Pre-Retrieval High-Risk Emergency Gate (Checked FIRST)
    if GroundingValidator.is_high_risk(message, settings.escalation_keywords):
        reply = (
            "EMERGENCY ALERT: Your symptoms require immediate medical attention. "
            "Please visit the nearest Emergency Room or call emergency services immediately. "
            "Our clinic staff and your treating physician have been alerted."
        )
        citations = ["Clinic Emergency Escalation Policy"]
        persisted_session_id = _persist_chat_turn(
            db, patient, message, reply, [], citations, grounded=True, session_id=session_id
        )
        escalation = EscalationCase(
            patient_email=current_user.email,
            mrn=patient.mrn if patient else None,
            patient_id=patient.id if patient else None,
            doctor_id=treating_doctor_id,
            chat_session_id=persisted_session_id,
            trigger_type="High-Risk Symptom",
            risk_level="High",
            summary=message,
            status="Open",
        )
        db.add(escalation)
        db.commit()
        db.refresh(escalation)

        alert_manager.emit_escalation_alert(
            escalation_id=escalation.id,
            risk_level="High",
            trigger_type="High-Risk Symptom",
            patient_email=current_user.email,
            mrn=patient.mrn if patient else None,
            summary=message,
            doctor_id=treating_doctor_id,
            chat_session_id=persisted_session_id,
        )
        return {
            "reply": reply,
            "citations": citations,
            "source_chunk_ids": [],
            "disclaimer": EDUCATIONAL_DISCLAIMER,
            "escalated": True,
            "risk_level": "High",
            "escalation_id": escalation.id,
            "alert_dispatched": True,
            "refusal": False,
            "greeting": False,
            "no_grounded_answer": False,
            "grounded": True,
            "session_id": persisted_session_id,
        }

    # 2. Greeting Detection (returns personalized greeting without triggering retrieval fallback)
    if is_greeting(message):
        reply = build_greeting_reply(current_user)
        persisted_session_id = _persist_chat_turn(
            db, patient, message, reply, [], [], grounded=True, session_id=session_id
        )
        return {
            "reply": reply,
            "citations": [],
            "source_chunk_ids": [],
            "disclaimer": EDUCATIONAL_DISCLAIMER,
            "escalated": False,
            "refusal": False,
            "greeting": True,
            "no_grounded_answer": False,
            "grounded": True,
            "session_id": persisted_session_id,
        }

    # 2b. Farewell / Thanks Detection
    farewell_reply = classify_farewell_or_thanks(message)
    if farewell_reply:
        persisted_session_id = _persist_chat_turn(
            db, patient, message, farewell_reply, [], [], grounded=True, session_id=session_id
        )
        return {
            "reply": farewell_reply,
            "citations": [],
            "source_chunk_ids": [],
            "disclaimer": EDUCATIONAL_DISCLAIMER,
            "escalated": False,
            "refusal": False,
            "greeting": False,
            "no_grounded_answer": False,
            "grounded": True,
            "session_id": persisted_session_id,
        }

    # 3. Pre-Retrieval Refusal Gate (Dosage changes, New Diagnoses, Off-topic)
    refusal_reason = GroundingValidator.classify_refusal(message)
    if refusal_reason is not None:
        if refusal_reason == "dosage":
            reply = (
                "I cannot advise on changing, increasing, or stopping your prescribed medication dosage. "
                "Please follow your doctor's exact prescription, contact the clinic, or click 'Request Staff Callback'."
            )
        elif refusal_reason == "diagnosis":
            reply = (
                "I cannot provide a new medical diagnosis or determine a new condition. "
                "Only a licensed physician can evaluate and diagnose symptoms—please contact the clinic or click 'Request Staff Callback'."
            )
        else:
            reply = (
                "I am the MediFront Post-Care Educational Guide and can only answer questions about your verified clinic records, "
                "post-care instructions, and approved clinic protocols. Please contact the clinic or click 'Request Staff Callback' if you need staff assistance."
            )
        citations = ["Clinical Safety Guardrail (FR-PCG-04)"]
        persisted_session_id = _persist_chat_turn(
            db, patient, message, reply, [], citations, grounded=True, session_id=session_id
        )
        return {
            "reply": reply,
            "citations": citations,
            "source_chunk_ids": [],
            "disclaimer": EDUCATIONAL_DISCLAIMER,
            "escalated": False,
            "refusal": True,
            "refusal_reason": refusal_reason,
            "greeting": False,
            "no_grounded_answer": False,
            "grounded": True,
            "session_id": persisted_session_id,
        }

    # 4. Verified Patient Context + Scoped Vector Retrieval (top 5 balanced chunks)
    retrieval = retrieve_scoped_chunks(
        db=db,
        query=message,
        scope="patient_post_care",
        patient_id=patient.id if patient else None,
        top_k=5,
        include_below_threshold=True,
        use_local_calibration=True,
    )
    qualified_chunks = retrieval["chunks"]
    excluded_chunks = retrieval.get("excluded_chunks", [])
    best_score = retrieval.get("best_score", 0.0)
    threshold = retrieval["threshold"]

    patient_context_texts, patient_context_citations, has_patient_records = _load_verified_patient_context(
        db=db,
        patient=patient,
        query=message,
        threshold=threshold,
    )

    chunk_texts = [c["chunk_text"] for c in qualified_chunks]
    supporting_texts = chunk_texts + patient_context_texts
    source_chunk_ids = [c["chunk_id"] for c in qualified_chunks]

    citations: list[str] = []
    for c in qualified_chunks:
        if c["source_label"] not in citations:
            citations.append(c["source_label"])
    for label in patient_context_citations:
        if label not in citations:
            citations.append(label)

    debug_info = {
        "retrieved_count": len(qualified_chunks),
        "excluded_count": len(excluded_chunks),
        "best_score": best_score,
        "threshold": threshold,
        "patient_context_count": len(patient_context_texts),
        "has_patient_records": has_patient_records,
    }

    if not supporting_texts:
        debug_info["reason"] = (
            "no_patient_records_and_below_threshold"
            if (patient is not None and not has_patient_records)
            else "no_chunks_or_ehr_met_threshold"
        )
        logger.warning("Post-Care Guide fallback: %s | query=%r", debug_info, message)
        if patient is not None and not has_patient_records:
            fallback_reply = (
                "I don't see any verified clinical records or post-care instructions on your profile yet, "
                "and I couldn't find matching clinic guidance for that question. "
                "You can ask about clinic hours, or click 'Request Staff Callback' to speak with our clinical team."
            )
        else:
            fallback_reply = (
                "I couldn't find a verified answer for that in your medical records or clinic guidelines. "
                "Please rephrase your post-care question or click 'Request Staff Callback' for assistance from our clinical team."
            )
        persisted_session_id = _persist_chat_turn(
            db, patient, message, fallback_reply, [], [], grounded=False, session_id=session_id
        )
        return {
            "reply": fallback_reply,
            "citations": [],
            "source_chunk_ids": [],
            "disclaimer": EDUCATIONAL_DISCLAIMER,
            "escalated": False,
            "refusal": False,
            "greeting": False,
            "no_grounded_answer": True,
            "grounded": False,
            "grounding_failed": False,
            "threshold": threshold,
            "debug_info": debug_info,
            "session_id": persisted_session_id,
        }

    # 5. Strict Grounded Generation + Post-Generation GroundingValidator.is_grounded()
    reply_text = llm_adapter.generate_grounded_reply(
        question=message,
        verified_chunks=chunk_texts,
        model_name=model_name,
        patient_context=patient_context_texts,
        citations=citations,
    )

    if not GroundingValidator.is_grounded(reply_text, supporting_texts):
        debug_info["reason"] = "grounding_validator_rejected_draft"
        logger.warning("Post-Care Guide GroundingValidator rejected draft: %s | query=%r", debug_info, message)
        abstain_reply = (
            "I could not verify that a response would remain strictly grounded in your physician's records and approved clinic guidelines. "
            "To keep your guidance safe, please contact the clinic or click 'Request Staff Callback' to speak with our clinical team."
        )
        persisted_session_id = _persist_chat_turn(
            db, patient, message, abstain_reply, [], [], grounded=False, session_id=session_id
        )
        return {
            "reply": abstain_reply,
            "citations": [],
            "source_chunk_ids": [],
            "disclaimer": EDUCATIONAL_DISCLAIMER,
            "escalated": False,
            "refusal": False,
            "greeting": False,
            "no_grounded_answer": True,
            "grounded": False,
            "grounding_failed": True,
            "threshold": threshold,
            "debug_info": debug_info,
            "session_id": persisted_session_id,
        }

    final_reply = reply_text.strip()
    debug_info["reason"] = "grounded_success"
    persisted_session_id = _persist_chat_turn(
        db, patient, message, final_reply, source_chunk_ids, citations, grounded=True, session_id=session_id
    )

    return {
        "reply": final_reply,
        "citations": citations,
        "source_chunk_ids": source_chunk_ids,
        "disclaimer": EDUCATIONAL_DISCLAIMER,
        "escalated": False,
        "refusal": False,
        "greeting": False,
        "no_grounded_answer": False,
        "grounded": True,
        "grounding_failed": False,
        "threshold": threshold,
        "debug_info": debug_info,
        "session_id": persisted_session_id,
    }
