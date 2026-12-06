from datetime import datetime, timedelta
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app.adapters.audit_adapter import enqueue_audit
from app.database import get_db
from app.deps import get_current_user, require_role
from app.models import Appointment, Doctor, Patient, User
from app.services.scheduling_service import (
    book_appointment_atomic,
    compute_available_slots,
    doctor_resolve_conflict_appointment,
    get_clinic_settings,
)

router = APIRouter(prefix="/api/v1/scheduling", tags=["Scheduling Engine"])

class BookAppointmentRequest(BaseModel):
    doctor_id: int
    slot_start: datetime
    reason: str = "General Consultation"
    channel: str = "Web"

class DoctorConflictResolveRequest(BaseModel):
    action: str  # "cancel" | "move"
    reason: str
    new_slot_start: datetime | None = None

@router.get("/doctors")
def list_doctors(db: Session = Depends(get_db)):
    doctors = db.query(Doctor).filter(Doctor.is_verified == True).all()
    return [
        {
            "doctor_id": d.id,
            "full_name": d.user.full_name,
            "email": d.user.email,
            "specialty": d.specialty,
            "pmc_license": d.pmc_license,
        }
        for d in doctors
    ]

@router.get("/slots")
def get_available_slots(
    doctor_id: int = Query(...),
    date: str = Query(..., description="YYYY-MM-DD"),
    db: Session = Depends(get_db),
):
    return compute_available_slots(db, doctor_id, date)

@router.post("/book", status_code=status.HTTP_201_CREATED)
def book_appointment(
    payload: BookAppointmentRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("patient")),
    db: Session = Depends(get_db),
):
    appt = book_appointment_atomic(db, current_user, payload.doctor_id, payload.slot_start, payload.reason, payload.channel)
    enqueue_audit(
        background_tasks,
        current_user.email,
        current_user.role,
        "APPOINTMENT_BOOKED",
        f"Appointment:{appt.id}",
        f"Booked slot {payload.slot_start.isoformat()} with Doctor:{payload.doctor_id}",
    )
    return {
        "message": "Appointment confirmed",
        "appointment_id": appt.id,
        "mrn": appt.patient.mrn,
        "doctor": appt.doctor.user.full_name,
        "slot_start": appt.slot_start.isoformat(),
        "status": appt.status,
    }

@router.get("/my-appointments")
def my_appointments(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    settings = get_clinic_settings(db)
    now = datetime.now()

    if current_user.role == "patient":
        patient = db.query(Patient).filter(Patient.user_id == current_user.id).first()
        appts = db.query(Appointment).filter(Appointment.patient_id == patient.id).order_by(Appointment.slot_start.desc()).all() if patient else []
    elif current_user.role == "doctor":
        doctor = db.query(Doctor).filter(Doctor.user_id == current_user.id).first()
        appts = db.query(Appointment).filter(Appointment.doctor_id == doctor.id).order_by(Appointment.slot_start.desc()).all() if doctor else []
    else:
        appts = db.query(Appointment).order_by(Appointment.slot_start.desc()).all()

    return [
        {
            "id": a.id,
            "appointment_id": a.id,
            "doctor_id": a.doctor_id,
            "doctor_name": a.doctor.user.full_name,
            "specialty": a.doctor.specialty,
            "doctor_specialty": a.doctor.specialty,
            "patient_id": a.patient_id,
            "patient_name": a.patient.full_name or (a.patient.user.full_name if a.patient.user else "Guest Caller"),
            "mrn": a.patient.mrn,
            "slot_start": a.slot_start.isoformat(),
            "slot_end": a.slot_end.isoformat(),
            "reason": a.reason,
            "channel": a.channel,
            "status": a.status,
            "notice_message": a.notice_message,
            "is_late_standby": a.status == "Confirmed" and now > (a.slot_start + timedelta(minutes=settings.late_grace_minutes)),
        }
        for a in appts
    ]

@router.patch("/{appointment_id}/cancel")
def cancel_appointment(
    appointment_id: int,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    appt = db.query(Appointment).filter(Appointment.id == appointment_id).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")

    if current_user.role == "patient":
        if not appt.patient or appt.patient.user_id != current_user.id:
            raise HTTPException(status_code=403, detail="You can only cancel your own appointments")
    elif current_user.role == "doctor":
        if not appt.doctor or appt.doctor.user_id != current_user.id:
            raise HTTPException(status_code=403, detail="You can only cancel appointments assigned to you")
    elif current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Access denied")

    appt.status = "Cancelled"
    db.commit()
    enqueue_audit(background_tasks, current_user.email, current_user.role, "APPOINTMENT_CANCELLED", f"Appointment:{appt.id}", "Cancelled via portal")
    return {"message": "Appointment cancelled", "appointment_id": appt.id, "status": appt.status}

@router.patch("/{appointment_id}/doctor-resolve")
def doctor_resolve_appointment(
    appointment_id: int,
    payload: DoctorConflictResolveRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    """FR-SCH-11: Physician moves or cancels an upcoming appointment to resolve schedule conflicts."""
    appt = doctor_resolve_conflict_appointment(db, current_user, appointment_id, payload.action, payload.reason, payload.new_slot_start)
    enqueue_audit(
        background_tasks,
        current_user.email,
        "doctor",
        "DOCTOR_RESOLVED_SCHEDULE_CONFLICT",
        f"Appointment:{appt.id}",
        f"Action={payload.action}; Reason={payload.reason}",
    )
    return {"message": "Appointment updated", "appointment_id": appt.id, "status": appt.status, "notice_message": appt.notice_message}