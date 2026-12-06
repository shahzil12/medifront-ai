from datetime import datetime, timedelta
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app.adapters.audit_adapter import enqueue_audit
from app.database import get_db
from app.deps import get_current_user, require_role
from app.models import Appointment, Doctor, EHREntry, Patient, User
from app.services.rag_service import upsert_post_care_instruction_chunks
from app.services.scheduling_service import get_clinic_settings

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
    settings = get_clinic_settings(db)
    active_overrun_minutes = 0
    for a in appts:
        if a.status == "In Consultation" and now > a.slot_end:
            active_overrun_minutes = int((now - a.slot_end).total_seconds() // 60)

    queue = [
        {
            "appointment_id": a.id,
            "id": a.id,
            "patient_id": a.patient.id,
            "patient_name": a.patient.full_name or (a.patient.user.full_name if a.patient.user else "Guest Caller"),
            "mrn": a.patient.mrn,
            "blood_group": a.patient.blood_group,
            "allergies": a.patient.allergies,
            "slot_start": a.slot_start.isoformat(),
            "slot_end": a.slot_end.isoformat(),
            "reason": a.reason,
            "channel": a.channel,
            "status": a.status,
            "is_late_standby": a.status == "Confirmed" and now > (a.slot_start + timedelta(minutes=settings.late_grace_minutes)),
        }
        for a in appts
    ]

    total_today = len(queue)
    checked_in = sum(1 for q in queue if q["status"] == "Checked-In")
    in_consultation = sum(1 for q in queue if q["status"] == "In Consultation")
    completed = sum(1 for q in queue if q["status"] == "Completed")

    return {
        "doctor_name": current_user.full_name,
        "specialty": doctor.specialty,
        "estimated_delay_minutes": active_overrun_minutes,
        "total_today": total_today,
        "checked_in": checked_in,
        "in_consultation": in_consultation,
        "completed": completed,
        "stats": {
            "total_today": total_today,
            "checked_in": checked_in,
            "in_consultation": in_consultation,
            "completed": completed,
        },
        "queue": queue,
    }

@router.patch("/appointments/{appointment_id}/status")
def update_appointment_status(
    appointment_id: int,
    payload: StatusUpdateRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("doctor", "admin")),
    db: Session = Depends(get_db),
):
    if payload.status not in VALID_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid status. Allowed: {sorted(VALID_STATUSES)}")

    appt = db.query(Appointment).filter(Appointment.id == appointment_id).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")

    if current_user.role == "doctor":
        if not appt.doctor or appt.doctor.user_id != current_user.id:
            raise HTTPException(status_code=403, detail="You can only update appointments assigned to you")

    old_status = appt.status
    appt.status = payload.status
    db.commit()
    enqueue_audit(
        background_tasks,
        current_user.email,
        current_user.role,
        "APPOINTMENT_STATUS_UPDATED",
        f"Appointment:{appt.id}",
        f"Changed status from {old_status} to {payload.status}",
    )
    return {"appointment_id": appt.id, "old_status": old_status, "new_status": appt.status}

@router.post("/ehr", status_code=status.HTTP_201_CREATED)
def create_ehr_entry(
    payload: EHRCreateRequest,
    background_tasks: BackgroundTasks,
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
    db.flush()

    instruction_record = None
    # FR-EHR-10 & FR-RAG-08: Auto-chunk, embed, and upsert patient-scoped post-care vectors
    if payload.instructions and payload.instructions.strip():
        instruction_record = upsert_post_care_instruction_chunks(
            db=db,
            patient=patient,
            doctor=doctor,
            instruction_text=payload.instructions.strip(),
            diagnosis_description=payload.diagnosis_description,
            medication=payload.medication,
            dosage=payload.dosage,
            frequency=payload.frequency,
            appointment_id=payload.appointment_id,
            ehr_entry_id=entry.id,
        )

    if payload.appointment_id:
        appt = db.query(Appointment).filter(
            Appointment.id == payload.appointment_id,
            Appointment.doctor_id == doctor.id,
            Appointment.patient_id == patient.id,
        ).first()
        if appt:
            appt.status = "Completed"

    db.commit()
    db.refresh(entry)
    enqueue_audit(
        background_tasks,
        current_user.email,
        "doctor",
        "EHR_RECORD_CREATED",
        f"Patient:{patient.mrn}",
        f"Recorded diagnosis ({payload.icd_code}) and prescription ({payload.medication})",
    )
    return {
        "message": "Verified EHR entry saved and post-care instructions indexed",
        "ehr_id": entry.id,
        "mrn": patient.mrn,
        "instruction_id": instruction_record.id if instruction_record else None,
        "indexing_status": instruction_record.indexing_status if instruction_record else None,
    }


@router.put("/ehr/{ehr_id}")
def update_ehr_entry(
    ehr_id: int,
    payload: EHRCreateRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    """FR-RAG-05 & FR-RAG-08: Update verified EHR entry and atomically replace post-care chunks/vectors."""
    doctor = db.query(Doctor).filter(Doctor.user_id == current_user.id).first()
    entry = db.query(EHREntry).filter(EHREntry.id == ehr_id).first()
    if not doctor or not entry:
        raise HTTPException(status_code=404, detail="Doctor or EHR entry not found")
    if entry.doctor_id != doctor.id:
        raise HTTPException(status_code=403, detail="Only the treating doctor may modify this EHR entry")

    patient = db.query(Patient).filter(Patient.id == entry.patient_id).first()
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")

    entry.bp_sys = payload.bp_sys
    entry.bp_dia = payload.bp_dia
    entry.heart_rate = payload.heart_rate
    entry.temp = payload.temp
    entry.spo2 = payload.spo2
    entry.weight = payload.weight
    entry.height = payload.height
    entry.icd_code = payload.icd_code
    entry.diagnosis_description = payload.diagnosis_description
    entry.medication = payload.medication
    entry.dosage = payload.dosage
    entry.frequency = payload.frequency
    entry.duration = payload.duration
    entry.instructions = payload.instructions

    instruction_record = None
    if payload.instructions and payload.instructions.strip():
        instruction_record = upsert_post_care_instruction_chunks(
            db=db,
            patient=patient,
            doctor=doctor,
            instruction_text=payload.instructions.strip(),
            diagnosis_description=payload.diagnosis_description,
            medication=payload.medication,
            dosage=payload.dosage,
            frequency=payload.frequency,
            appointment_id=entry.appointment_id,
            ehr_entry_id=entry.id,
        )

    db.commit()
    db.refresh(entry)
    enqueue_audit(
        background_tasks,
        current_user.email,
        "doctor",
        "EHR_RECORD_UPDATED",
        f"Patient:{patient.mrn}",
        f"Updated EHR #{entry.id} ({payload.icd_code}) and re-indexed post-care instructions",
    )
    return {
        "message": "Verified EHR entry updated and post-care instructions re-indexed",
        "ehr_id": entry.id,
        "mrn": patient.mrn,
        "instruction_id": instruction_record.id if instruction_record else None,
        "indexing_status": instruction_record.indexing_status if instruction_record else None,
    }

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

    patient_name = patient.full_name or (patient.user.full_name if patient.user else "Guest Caller")

    return {
        "patient_id": patient.id,
        "mrn": patient.mrn,
        "full_name": patient_name,
        "phone": patient.user.phone if patient.user else None,
        "gender": patient.user.gender if patient.user else None,
        "blood_group": patient.blood_group,
        "allergies": patient.allergies,
        "entries": [
            {
                "id": e.id,
                "appointment_id": e.appointment_id,
                "created_at": e.created_at.isoformat(),
                "bp_sys": e.bp_sys,
                "bp_dia": e.bp_dia,
                "heart_rate": e.heart_rate,
                "temp": e.temp,
                "spo2": e.spo2,
                "weight": e.weight,
                "height": e.height,
                "icd_code": e.icd_code,
                "diagnosis_description": e.diagnosis_description,
                "medication": e.medication,
                "dosage": e.dosage,
                "frequency": e.frequency,
                "duration": e.duration,
                "instructions": e.instructions,
            }
            for e in entries
        ],
        "records": [
            {
                "id": e.id,
                "date": e.created_at.isoformat(),
                "vitals": {
                    "bp": f"{e.bp_sys}/{e.bp_dia}" if e.bp_sys and e.bp_dia else None,
                    "bp_sys": e.bp_sys,
                    "bp_dia": e.bp_dia,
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