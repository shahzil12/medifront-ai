from datetime import datetime, timedelta
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app.adapters.audit_adapter import enqueue_audit
from app.database import get_db
from app.deps import require_role
from app.models import Appointment, AuditLog, ClinicSetting, Doctor, EscalationCase, KnowledgeDoc, Patient, User

router = APIRouter(prefix="/api/v1/admin", tags=["Admin & Monitoring Dashboard"])

class EscalationResolveRequest(BaseModel):
    resolution_note: str

class ClinicSettingsUpdateRequest(BaseModel):
    clinic_name: str
    min_notice_minutes: int
    late_grace_minutes: int
    cosine_threshold: float

@router.get("/overview")
def admin_overview(current_user: User = Depends(require_role("admin")), db: Session = Depends(get_db)):
    today_start = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    today_end = today_start + timedelta(days=1)

    metrics = {
        "total_patients": db.query(Patient).count(),
        "total_doctors": db.query(Doctor).count(),
        "today_appointments": db.query(Appointment).filter(Appointment.slot_start >= today_start, Appointment.slot_start < today_end).count(),
        "indexed_knowledge_docs": db.query(KnowledgeDoc).count(),
        "open_escalations": db.query(EscalationCase).filter(EscalationCase.status == "Open").count(),
    }
    return {**metrics, "metrics": metrics}

@router.get("/doctors")
def admin_doctors_directory(current_user: User = Depends(require_role("admin")), db: Session = Depends(get_db)):
    doctors = db.query(Doctor).all()
    return [
        {
            "doctor_id": d.id,
            "user_id": d.user.id,
            "full_name": d.user.full_name,
            "email": d.user.email,
            "specialty": d.specialty,
            "pmc_license": d.pmc_license,
            "is_verified": d.is_verified,
            "is_active": d.user.is_active,
        }
        for d in doctors
    ]

@router.patch("/doctors/{doctor_id}/verify")
def toggle_doctor_verification(
    doctor_id: int,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    doctor = db.query(Doctor).filter(Doctor.id == doctor_id).first()
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor not found")

    doctor.is_verified = not doctor.is_verified
    db.commit()
    enqueue_audit(background_tasks, current_user.email, "admin", "DOCTOR_LICENSE_VERIFIED", f"Doctor:{doctor.pmc_license}", f"is_verified={doctor.is_verified}")
    return {"doctor_id": doctor.id, "is_verified": doctor.is_verified}

@router.patch("/users/{user_id}/toggle-active")
def toggle_user_active_status(
    user_id: int,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    """FR-ADM-02a: Protects last active Administrator and flags deactivated Doctor's future appointments."""
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    if target.role == "admin" and target.is_active:
        active_admins = db.query(User).filter(User.role == "admin", User.is_active == True).count()
        if active_admins <= 1:
            raise HTTPException(status_code=400, detail="Cannot deactivate the last active Administrator (FR-ADM-02a)")

    target.is_active = not target.is_active
    flagged_count = 0

    if target.role == "doctor" and not target.is_active and target.doctor_profile:
        future_appts = (
            db.query(Appointment)
            .filter(
                Appointment.doctor_id == target.doctor_profile.id,
                Appointment.slot_start >= datetime.now(),
                Appointment.status == "Confirmed",
            )
            .all()
        )
        for appt in future_appts:
            appt.notice_message = "Physician unavailable — awaiting clinic staff reassignment or cancellation (FR-ADM-02a)."
            flagged_count += 1

    db.commit()
    enqueue_audit(background_tasks, current_user.email, "admin", "USER_STATUS_TOGGLED", f"User:{target.email}", f"is_active={target.is_active}, flagged_appts={flagged_count}")
    return {"user_id": target.id, "is_active": target.is_active, "flagged_future_appointments": flagged_count}

@router.get("/escalations")
def list_escalations(current_user: User = Depends(require_role("admin", "doctor")), db: Session = Depends(get_db)):
    cases = db.query(EscalationCase).order_by(EscalationCase.created_at.desc()).all()
    return [
        {
            "id": c.id,
            "patient_email": c.patient_email,
            "patient_name": c.patient_email,
            "mrn": c.mrn,
            "trigger_type": c.trigger_type,
            "summary": c.summary,
            "reason": c.summary,
            "status": c.status,
            "resolution_note": c.resolution_note,
            "created_at": c.created_at.isoformat(),
        }
        for c in cases
    ]

@router.patch("/escalations/{escalation_id}/resolve")
def resolve_escalation(
    escalation_id: int,
    payload: EscalationResolveRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("admin", "doctor")),
    db: Session = Depends(get_db),
):
    case = db.query(EscalationCase).filter(EscalationCase.id == escalation_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Escalation case not found")

    case.status = "Resolved"
    case.resolution_note = payload.resolution_note
    db.commit()
    enqueue_audit(background_tasks, current_user.email, current_user.role, "ESCALATION_RESOLVED", f"Escalation:{case.id}", payload.resolution_note)
    return {"message": "Escalation resolved", "id": case.id, "status": case.status}

@router.get("/settings")
def get_clinic_settings(current_user: User = Depends(require_role("admin")), db: Session = Depends(get_db)):
    settings = db.query(ClinicSetting).first()
    if not settings:
        settings = ClinicSetting()
        db.add(settings)
        db.commit()
        db.refresh(settings)
    return settings

@router.put("/settings")
def update_clinic_settings(
    payload: ClinicSettingsUpdateRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    settings = db.query(ClinicSetting).first()
    if not settings:
        settings = ClinicSetting()
        db.add(settings)

    settings.clinic_name = payload.clinic_name
    settings.min_notice_minutes = payload.min_notice_minutes
    settings.late_grace_minutes = payload.late_grace_minutes
    settings.cosine_threshold = payload.cosine_threshold
    db.commit()
    db.refresh(settings)
    enqueue_audit(background_tasks, current_user.email, "admin", "CLINIC_SETTINGS_UPDATED", "ClinicSettings", f"min_notice={payload.min_notice_minutes}m")
    return {"message": "Clinic settings updated", "settings": settings}

@router.get("/audit-logs")
def admin_audit_logs(limit: int = 50, current_user: User = Depends(require_role("admin")), db: Session = Depends(get_db)):
    logs = db.query(AuditLog).order_by(AuditLog.id.desc()).limit(limit).all()
    return [
        {
            "id": log.id,
            "actor_email": log.actor_email,
            "actor": log.actor_email,
            "actor_role": log.actor_role,
            "role": log.actor_role,
            "action": log.action,
            "resource": log.resource,
            "details": log.details,
            "prev_hash": log.prev_hash,
            "entry_hash": log.entry_hash,
            "timestamp": log.timestamp.isoformat(),
        }
        for log in logs
    ]