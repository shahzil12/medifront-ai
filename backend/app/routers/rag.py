from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect, status
from jose import JWTError, jwt
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.adapters.alert_adapter import alert_manager
from app.adapters.audit_adapter import enqueue_audit
from app.database import get_db
from app.deps import ALGORITHM, SECRET_KEY, get_current_user, require_role
from app.models import (
    ChatMessage,
    ChatSession,
    Doctor,
    DocumentChunk,
    EscalationCase,
    KnowledgeDoc,
    Patient,
    Specialty,
    User,
)
from app.services.rag_service import (
    EDUCATIONAL_DISCLAIMER,
    _get_treating_doctor_id,
    answer_post_care_query,
    archive_knowledge_document,
    ingest_knowledge_text,
    ingest_knowledge_upload,
    retrieve_scoped_chunks,
    retry_knowledge_document,
    update_knowledge_document,
)

router = APIRouter(prefix="/api/v1/rag", tags=["RAG & Post-Care AI"])


class KnowledgeCreateRequest(BaseModel):
    title: str
    category: str = "Clinic FAQ"  # Clinic FAQ | Specialty Intake Protocol | Accepted Insurance | Doctor Care-Guideline | Clinic Policy
    content: str
    specialty_id: int | None = None
    doctor_id: int | None = None
    simulate_failure: bool = False


class KnowledgeUpdateRequest(BaseModel):
    title: str | None = None
    category: str | None = None
    content: str | None = None
    specialty_id: int | None = None


class RetrieveRequest(BaseModel):
    query: str
    scope: str = "clinic_general_voice"  # clinic_general_voice | patient_post_care
    specialty_id: int | None = None
    patient_id: int | None = None
    top_k: int = 5
    include_below_threshold: bool = True


class ChatRequest(BaseModel):
    message: str
    model_name: str = "llama3.2"
    session_id: int | None = None


class EscalateCallbackRequest(BaseModel):
    reason: str
    session_id: int | None = None


def _serialize_knowledge_doc(db: Session, doc: KnowledgeDoc) -> dict:
    chunk_count = db.query(func.count(DocumentChunk.chunk_id)).filter(DocumentChunk.doc_id == doc.id).scalar() or 0
    return {
        "id": doc.id,
        "doc_id": doc.id,
        "title": doc.title,
        "category": doc.category,
        "specialty_id": doc.specialty_id,
        "specialty_name": doc.specialty.name if doc.specialty else None,
        "doctor_id": doc.doctor_id,
        "file_path": doc.file_path,
        "status": doc.status,
        "error_message": doc.error_message,
        "is_approved": doc.is_approved,
        "chunk_count": chunk_count,
        "content": doc.content,
        "created_at": (doc.created_at.isoformat() + ("Z" if doc.created_at.tzinfo is None else "")) if doc.created_at else None,
        "updated_at": (doc.updated_at.isoformat() + ("Z" if doc.updated_at.tzinfo is None else "")) if doc.updated_at else None,
    }


@router.get("/specialties")
def list_specialties(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    specs = db.query(Specialty).order_by(Specialty.name.asc()).all()
    return [
        {
            "id": s.id,
            "name": s.name,
            "intake_protocol": s.intake_protocol,
        }
        for s in specs
    ]


@router.get("/knowledge")
def list_knowledge_docs(
    category: str | None = None,
    specialty_id: int | None = None,
    status_filter: str | None = None,
    include_archived: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(KnowledgeDoc).filter(KnowledgeDoc.patient_id.is_(None))
    if not include_archived:
        q = q.filter(KnowledgeDoc.status != "Archived")
    if category:
        q = q.filter(KnowledgeDoc.category == category)
    if specialty_id is not None:
        q = q.filter(KnowledgeDoc.specialty_id == specialty_id)
    if status_filter:
        q = q.filter(KnowledgeDoc.status == status_filter)

    docs = q.order_by(KnowledgeDoc.created_at.desc()).all()
    return [_serialize_knowledge_doc(db, d) for d in docs]


@router.post("/knowledge", status_code=status.HTTP_201_CREATED)
def add_knowledge_doc(
    payload: KnowledgeCreateRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("admin", "doctor", "staff")),
    db: Session = Depends(get_db),
):
    doctor_id = payload.doctor_id
    if current_user.role == "doctor" and doctor_id is None:
        doc_profile = db.query(Doctor).filter(Doctor.user_id == current_user.id).first()
        doctor_id = doc_profile.id if doc_profile else None

    doc = ingest_knowledge_text(
        db=db,
        title=payload.title,
        category=payload.category,
        content=payload.content,
        actor_role=current_user.role,
        specialty_id=payload.specialty_id,
        doctor_id=doctor_id,
        simulate_failure=payload.simulate_failure,
    )
    enqueue_audit(
        background_tasks,
        current_user.email,
        current_user.role,
        "KNOWLEDGE_DOC_INGESTED",
        f"Knowledge:{doc.id}",
        f"{doc.title} [{doc.status}]",
    )
    serialized = _serialize_knowledge_doc(db, doc)
    serialized["message"] = (
        f"Document {doc.status}"
        if doc.is_approved
        else f"Saved ({doc.status}) — awaiting Doctor approval (FR-ADM-03a)"
    )
    return serialized


@router.post("/knowledge/upload", status_code=status.HTTP_201_CREATED)
async def upload_knowledge_doc(
    background_tasks: BackgroundTasks,
    category: str = Form("Clinic FAQ"),
    title: str | None = Form(None),
    content: str | None = Form(None),
    specialty_id: int | None = Form(None),
    doctor_id: int | None = Form(None),
    simulate_failure: bool = Form(False),
    file: UploadFile | None = File(None),
    current_user: User = Depends(require_role("admin", "doctor", "staff")),
    db: Session = Depends(get_db),
):
    if (file is None or not file.filename) and not (content and content.strip()):
        raise HTTPException(status_code=400, detail="Provide either a file (.pdf, .docx, .txt) or text content.")

    if current_user.role == "doctor" and doctor_id is None:
        doc_profile = db.query(Doctor).filter(Doctor.user_id == current_user.id).first()
        doctor_id = doc_profile.id if doc_profile else None

    doc = await ingest_knowledge_upload(
        db=db,
        file=file,
        title=title,
        category=category,
        content=content,
        actor_role=current_user.role,
        specialty_id=specialty_id if (specialty_id and specialty_id > 0) else None,
        doctor_id=doctor_id,
        simulate_failure=simulate_failure,
    )
    enqueue_audit(
        background_tasks,
        current_user.email,
        current_user.role,
        "KNOWLEDGE_DOC_UPLOADED",
        f"Knowledge:{doc.id}",
        f"{doc.title} [{doc.status}]",
    )
    serialized = _serialize_knowledge_doc(db, doc)
    serialized["message"] = (
        f"Document {doc.status}"
        if doc.is_approved
        else f"Saved ({doc.status}) — awaiting Doctor approval (FR-ADM-03a)"
    )
    return serialized


@router.put("/knowledge/{doc_id}")
def edit_knowledge_doc(
    doc_id: int,
    payload: KnowledgeUpdateRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("admin", "doctor", "staff")),
    db: Session = Depends(get_db),
):
    """FR-RAG-05: Update document metadata/content and atomically replace derived chunks & vectors."""
    doc = db.query(KnowledgeDoc).filter(KnowledgeDoc.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Knowledge document not found")

    updated = update_knowledge_document(
        db=db,
        doc=doc,
        title=payload.title,
        category=payload.category,
        content=payload.content,
        specialty_id=payload.specialty_id,
        actor_role=current_user.role,
    )
    enqueue_audit(
        background_tasks,
        current_user.email,
        current_user.role,
        "KNOWLEDGE_DOC_REINDEXED",
        f"Knowledge:{updated.id}",
        f"{updated.title} [{updated.status}]",
    )
    return _serialize_knowledge_doc(db, updated)


@router.delete("/knowledge/{doc_id}")
def delete_knowledge_doc(
    doc_id: int,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("admin", "doctor", "staff")),
    db: Session = Depends(get_db),
):
    """FR-RAG-05: Purge all indexed chunks/vectors and mark document Archived."""
    doc = db.query(KnowledgeDoc).filter(KnowledgeDoc.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Knowledge document not found")

    purged = archive_knowledge_document(db, doc)
    enqueue_audit(
        background_tasks,
        current_user.email,
        current_user.role,
        "KNOWLEDGE_DOC_ARCHIVED",
        f"Knowledge:{doc.id}",
        f"Purged {purged} vector chunks and archived '{doc.title}'",
    )
    return {"id": doc.id, "doc_id": doc.id, "status": doc.status, "purged_chunks": purged}


@router.post("/knowledge/{doc_id}/retry")
def retry_knowledge_doc(
    doc_id: int,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("admin", "doctor", "staff")),
    db: Session = Depends(get_db),
):
    """FR-RAG-06 / FR-ADM-03b: Retry parsing and embedding for a Failed or Rejected knowledge document."""
    doc = db.query(KnowledgeDoc).filter(KnowledgeDoc.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Knowledge document not found")

    retried = retry_knowledge_document(db, doc)
    enqueue_audit(
        background_tasks,
        current_user.email,
        current_user.role,
        "KNOWLEDGE_DOC_RETRIED",
        f"Knowledge:{retried.id}",
        f"{retried.title} -> {retried.status}",
    )
    return _serialize_knowledge_doc(db, retried)


@router.patch("/knowledge/{doc_id}/approve")
def approve_doctor_guideline(
    doc_id: int,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    """FR-ADM-03a: Verified physician approves Doctor Care-Guideline for RAG retrieval."""
    doc = db.query(KnowledgeDoc).filter(KnowledgeDoc.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Knowledge document not found")
    doc.is_approved = True
    db.commit()
    enqueue_audit(background_tasks, current_user.email, "doctor", "GUIDELINE_APPROVED", f"Knowledge:{doc.id}", doc.title)
    return {"id": doc.id, "is_approved": True}


@router.post("/retrieve")
def retrieve_knowledge(
    payload: RetrieveRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """FR-RAG-03 / FR-RAG-04 / FR-RAG-07: Scoped retrieval enforcing ClinicSetting.cosine_threshold."""
    if payload.scope not in {"clinic_general_voice", "patient_post_care"}:
        raise HTTPException(status_code=400, detail="scope must be 'clinic_general_voice' or 'patient_post_care'")

    patient_id = payload.patient_id
    if current_user.role == "patient":
        patient = db.query(Patient).filter(Patient.user_id == current_user.id).first()
        patient_id = patient.id if patient else None
    elif payload.scope == "clinic_general_voice":
        patient_id = None

    return retrieve_scoped_chunks(
        db=db,
        query=payload.query,
        scope=payload.scope,
        patient_id=patient_id,
        specialty_id=payload.specialty_id if (payload.specialty_id and payload.specialty_id > 0) else None,
        top_k=max(1, min(payload.top_k, 10)),
        include_below_threshold=payload.include_below_threshold,
    )


@router.post("/escalate", status_code=status.HTTP_201_CREATED)
def request_staff_callback(
    payload: EscalateCallbackRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    patient = db.query(Patient).filter(Patient.user_id == current_user.id).first()
    mrn = patient.mrn if patient else None
    treating_doctor_id = _get_treating_doctor_id(db, patient.id if patient else None)
    case = EscalationCase(
        patient_email=current_user.email,
        mrn=mrn,
        patient_id=patient.id if patient else None,
        doctor_id=treating_doctor_id,
        chat_session_id=payload.session_id,
        trigger_type="Staff Callback Request",
        risk_level="Medium",
        summary=payload.reason,
        status="Open",
    )
    db.add(case)
    db.commit()
    db.refresh(case)
    alert_manager.emit_escalation_alert(
        escalation_id=case.id,
        risk_level="Medium",
        trigger_type="Staff Callback Request",
        patient_email=current_user.email,
        mrn=mrn,
        summary=payload.reason,
        doctor_id=treating_doctor_id,
        chat_session_id=payload.session_id,
    )
    enqueue_audit(
        background_tasks,
        current_user.email,
        current_user.role,
        "STAFF_CALLBACK_REQUESTED",
        f"Escalation:{case.id}",
        payload.reason,
    )
    return {"message": "Staff callback escalation created", "escalation_id": case.id, "status": case.status, "risk_level": case.risk_level}


@router.post("/chat")
def grounded_post_care_chat(
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return answer_post_care_query(
        db=db,
        current_user=current_user,
        message=payload.message,
        model_name=payload.model_name,
        session_id=payload.session_id,
    )


@router.post("/chat/sessions/new", status_code=status.HTTP_201_CREATED)
def start_new_chat_session(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a new persisted ChatSession for the authenticated patient."""
    patient = db.query(Patient).filter(Patient.user_id == current_user.id).first()
    if not patient:
        raise HTTPException(status_code=404, detail="Patient profile not found")
    session = ChatSession(patient_id=patient.id)
    db.add(session)
    db.commit()
    db.refresh(session)
    return {"session_id": session.session_id, "started_at": session.started_at.isoformat() + ("Z" if session.started_at.tzinfo is None else "")}


@router.get("/chat/history")
def get_post_care_chat_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """FR-PCG-07: Retrieve persisted chat sessions and messages for the authenticated patient."""
    patient = db.query(Patient).filter(Patient.user_id == current_user.id).first()
    if not patient:
        return []
    sessions = (
        db.query(ChatSession)
        .filter(ChatSession.patient_id == patient.id)
        .order_by(ChatSession.started_at.desc())
        .limit(10)
        .all()
    )
    output = []
    for s in sessions:
        msgs = (
            db.query(ChatMessage)
            .filter(ChatMessage.session_id == s.session_id)
            .order_by(ChatMessage.created_at.asc())
            .all()
        )
        serialized_msgs = []
        for m in msgs:
            citations = list(m.citations or [])
            if not citations and m.source_chunk_ids:
                chunks = db.query(DocumentChunk).filter(DocumentChunk.chunk_id.in_(m.source_chunk_ids)).all()
                for c in chunks:
                    label = f"Source: {c.knowledge_doc.title}" if c.knowledge_doc else f"Verified Post-Care ({patient.mrn})"
                    if label not in citations:
                        citations.append(label)
            is_greeting_msg = (
                m.role == "assistant"
                and m.content.strip().lower().startswith("hi ")
                and m.content.strip().lower().endswith("how can i help you?")
            )
            serialized_msgs.append(
                {
                    "message_id": m.message_id,
                    "role": m.role,
                    "content": m.content,
                    "source_chunk_ids": m.source_chunk_ids or [],
                    "citations": citations,
                    "grounded": m.grounded,
                    "greeting": is_greeting_msg,
                    "disclaimer": EDUCATIONAL_DISCLAIMER if (m.role == "assistant" and not is_greeting_msg) else None,
                    "created_at": m.created_at.isoformat() + ("Z" if m.created_at.tzinfo is None else ""),
                }
            )
        output.append(
            {
                "session_id": s.session_id,
                "started_at": s.started_at.isoformat() + ("Z" if s.started_at.tzinfo is None else ""),
                "ended_at": (s.ended_at.isoformat() + ("Z" if s.ended_at.tzinfo is None else "")) if s.ended_at else None,
                "messages": serialized_msgs,
            }
        )
    return output


@router.websocket("/ws/alerts")
async def escalation_alerts_ws(
    websocket: WebSocket,
    token: str = Query(...),
    db: Session = Depends(get_db),
):
    """FR-PCG-05b: Real-time WebSocket stream pushing escalation alerts to staff, admins, and doctors."""
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email = payload.get("sub")
        if not email:
            await websocket.close(code=1008)
            return
    except JWTError:
        await websocket.close(code=1008)
        return

    user = db.query(User).filter(User.email == email).first()
    if not user or not user.is_active or user.role not in {"admin", "doctor", "staff"}:
        await websocket.close(code=1008)
        return

    doctor_id = user.doctor_profile.id if user.doctor_profile else None
    await alert_manager.connect(websocket, role=user.role, doctor_id=doctor_id)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        alert_manager.disconnect(websocket)
    except Exception:
        alert_manager.disconnect(websocket)
