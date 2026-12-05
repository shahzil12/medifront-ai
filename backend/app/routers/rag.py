from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app.adapters.audit_adapter import enqueue_audit
from app.database import get_db
from app.deps import get_current_user, require_role
from app.models import EscalationCase, KnowledgeDoc, Patient, User
from app.services.rag_service import answer_post_care_query

router = APIRouter(prefix="/api/v1/rag", tags=["RAG & Post-Care AI"])

class KnowledgeCreateRequest(BaseModel):
    title: str
    category: str = "Clinic FAQ"  # Clinic FAQ | Doctor Care-Guideline
    content: str

class ChatRequest(BaseModel):
    message: str
    model_name: str = "llama3.2"

class EscalateCallbackRequest(BaseModel):
    reason: str

@router.get("/knowledge")
def list_knowledge_docs(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    docs = db.query(KnowledgeDoc).filter(KnowledgeDoc.patient_id == None).order_by(KnowledgeDoc.created_at.desc()).all()
    return [
        {
            "id": d.id,
            "title": d.title,
            "category": d.category,
            "status": d.status,
            "is_approved": d.is_approved,
            "content": d.content,
            "created_at": d.created_at.isoformat(),
        }
        for d in docs
    ]

@router.post("/knowledge", status_code=status.HTTP_201_CREATED)
def add_knowledge_doc(
    payload: KnowledgeCreateRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("admin", "doctor")),
    db: Session = Depends(get_db),
):
    # FR-ADM-03a: Doctor Care-Guideline requires verified physician approval before RAG activation
    needs_doctor_approval = payload.category.lower() == "doctor care-guideline" and current_user.role != "doctor"
    doc = KnowledgeDoc(
        title=payload.title,
        category=payload.category,
        content=payload.content,
        status="Indexed",
        is_approved=not needs_doctor_approval,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    enqueue_audit(background_tasks, current_user.email, current_user.role, "KNOWLEDGE_DOC_INDEXED", f"Knowledge:{doc.id}", payload.title)
    return {
        "message": "Knowledge document saved" if doc.is_approved else "Saved — awaiting Doctor approval (FR-ADM-03a)",
        "id": doc.id,
        "is_approved": doc.is_approved,
    }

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

@router.post("/escalate", status_code=status.HTTP_201_CREATED)
def request_staff_callback(
    payload: EscalateCallbackRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    patient = db.query(Patient).filter(Patient.user_id == current_user.id).first()
    mrn = patient.mrn if patient else None
    case = EscalationCase(
        patient_email=current_user.email,
        mrn=mrn,
        trigger_type="Staff Callback Request",
        summary=payload.reason,
        status="Open",
    )
    db.add(case)
    db.commit()
    db.refresh(case)
    enqueue_audit(background_tasks, current_user.email, current_user.role, "STAFF_CALLBACK_REQUESTED", f"Escalation:{case.id}", payload.reason)
    return {"message": "Staff callback escalation created", "escalation_id": case.id, "status": case.status}

@router.post("/chat")
def grounded_post_care_chat(
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return answer_post_care_query(db, current_user, payload.message, payload.model_name)