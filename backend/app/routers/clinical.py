from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app.database import get_db
from app.deps import get_current_user, require_role
from app.models import Appointment, AuditLog, Doctor, EHREntry, KnowledgeDoc, Patient, User

router = APIRouter(prefix="/api/v1/clinical", tags=["Doctor Command Center & EHR"])

VALID_STATUSES = {
    "Pending",
    "Confirmed",
    "Checked-In",
    "In Consultation",
    "Completed",
    "Cancelled",
    "No-Show",
}

class StatusUpdateRequest(BaseModel):
    status: str

class EHRCreateRequest(BaseModel):
    patient_id: int
    appointment_id: int | None = None
    bp_sys: int | None = None
    bp_dia: int | None = None
    heart_rate: int | None = None
    temp: float | None = None
    spo2: int | None = None
    weight: float | None = None
    height: float | None = None
    icd_code: str | None = None
    diagnosis_description: str
    medication: str | None = None
    dosage: str | None = None
    frequency: str | None = None
    duration: str | None = None
    instructions: str | None = None

@router.get("/doctor/today")
def doctor_today_queue(
    current_user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    doctor = db.query(Doctor).filter(Doctor.user_id == current_user.id).first()
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor profile not found")

    today_start = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    today_end = today_start + timedelta(days=1)

    appts = (
        db.query(Appointment)
        .filter(
            Appointment.doctor_id == doctor.id,
            Appointment.slot_start >= today_start,
            Appointment.slot_start < today_end,
        )
        .order_by(Appointment.slot_start.asc())
        .all()
    )

    now = datetime.now()
    active_overrun_minutes = 0
    for a in appts:
        if a.status == "In Consultation" and now > a.slot_end:
            active_overrun_minutes = int((now - a.slot_end).total_seconds() // 60)

    queue = [
        {
            "appointment_id": a.id,
            "patient_id": a.patient.id,
            "patient_name": a.patient.user.full_name,
            "mrn": a.patient.mrn,
            "blood_group": a.patient.blood_group,
            "allergies": a.patient.allergies,
            "slot_start": a.slot_start.isoformat(),
            "reason": a.reason,
            "channel": a.channel,
            "status": a.status,
            "is_late_standby": a.status == "Confirmed" and now > (a.slot_start + timedelta(minutes=15)),
        }
        for a in appts
    ]

    return {
        "doctor_name": current_user.full_name,
        "specialty": doctor.specialty,
        "estimated_delay_minutes": active_overrun_minutes,
        "stats": {
            "total_today": len(queue),
            "checked_in": sum(1 for q in queue if q["status"] == "Checked-In"),
            "in_consultation": sum(1 for q in queue if q["status"] == "In Consultation"),
            "completed": sum(1 for q in queue if q["status"] == "Completed"),
        },
        "queue": queue,
    }

@router.patch("/appointments/{appointment_id}/status")
def update_appointment_status(
    appointment_id: int,
    payload: StatusUpdateRequest,
    current_user: User = Depends(require_role("doctor", "admin")),
    db: Session = Depends(get_db),
):
    if payload.status not in VALID_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid status. Allowed: {sorted(VALID_STATUSES)}")

    appt = db.query(Appointment).filter(Appointment.id == appointment_id).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")

    old_status = appt.status
    appt.status = payload.status
    db.add(AuditLog(
        actor_email=current_user.email,
        actor_role=current_user.role,
        action="APPOINTMENT_STATUS_UPDATED",
        resource=f"Appointment:{appt.id}",
        details=f"Changed status from {old_status} to {payload.status}",
    ))
    db.commit()
    return {"appointment_id": appt.id, "old_status": old_status, "new_status": appt.status}

@router.post("/ehr", status_code=status.HTTP_201_CREATED)
def create_ehr_entry(
    payload: EHRCreateRequest,
    current_user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    doctor = db.query(Doctor).filter(Doctor.user_id == current_user.id).first()
    patient = db.query(Patient).filter(Patient.id == payload.patient_id).first()
    if not doctor or not patient:
        raise HTTPException(status_code=404, detail="Doctor or Patient not found")

    entry = EHREntry(
        patient_id=patient.id,
        doctor_id=doctor.id,
        appointment_id=payload.appointment_id,
        bp_sys=payload.bp_sys,
        bp_dia=payload.bp_dia,
        heart_rate=payload.heart_rate,
        temp=payload.temp,
        spo2=payload.spo2,
        weight=payload.weight,
        height=payload.height,
        icd_code=payload.icd_code,
        diagnosis_description=payload.diagnosis_description,
        medication=payload.medication,
        dosage=payload.dosage,
        frequency=payload.frequency,
        duration=payload.duration,
        instructions=payload.instructions,
    )
    db.add(entry)

    # FR-EHR-10 & FR-RAG-08: Auto-index physician post-care instructions scoped to this patient
    if payload.instructions:
        db.add(KnowledgeDoc(
            title=f"Post-Care Instructions ({patient.mrn} - {datetime.now().strftime('%Y-%m-%d')})",
            category="Patient Post-Care",
            content=(
                f"Diagnosis: {payload.diagnosis_description}. "
                f"Medication: {payload.medication or 'None'} {payload.dosage or ''} {payload.frequency or ''}. "
                f"Instructions: {payload.instructions}"
            ),
            patient_id=patient.id,
            status="Indexed",
        ))

    if payload.appointment_id:
        appt = db.query(Appointment).filter(Appointment.id == payload.appointment_id).first()
        if appt:
            appt.status = "Completed"

    db.add(AuditLog(
        actor_email=current_user.email,
        actor_role="doctor",
        action="EHR_RECORD_CREATED",
        resource=f"Patient:{patient.mrn}",
        details=f"Recorded diagnosis ({payload.icd_code}) and prescription ({payload.medication})",
    ))
    db.commit()
    db.refresh(entry)
    return {"message": "Verified EHR entry saved and post-care instructions indexed", "ehr_id": entry.id, "mrn": patient.mrn}

@router.get("/ehr/{patient_id}")
def get_patient_ehr(
    patient_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    patient = db.query(Patient).filter(Patient.id == patient_id).first()
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")

    if current_user.role == "patient" and patient.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Patients can only view their own EHR")

    entries = (
        db.query(EHREntry)
        .filter(EHREntry.patient_id == patient.id)
        .order_by(EHREntry.created_at.desc())
        .all()
    )

    return {
        "patient_id": patient.id,
        "mrn": patient.mrn,
        "full_name": patient.user.full_name,
        "blood_group": patient.blood_group,
        "allergies": patient.allergies,
        "records": [
            {
                "id": e.id,
                "date": e.created_at.isoformat(),
                "vitals": {
                    "bp": f"{e.bp_sys}/{e.bp_dia}" if e.bp_sys and e.bp_dia else None,
                    "heart_rate": e.heart_rate,
                    "temp": e.temp,
                    "spo2": e.spo2,
                    "weight": e.weight,
                    "height": e.height,
                },
                "icd_code": e.icd_code,
                "diagnosis_description": e.diagnosis_description,
                "prescription": {
                    "medication": e.medication,
                    "dosage": e.dosage,
                    "frequency": e.frequency,
                    "duration": e.duration,
                },
                "instructions": e.instructions,
            }
            for e in entries
        ],
    }