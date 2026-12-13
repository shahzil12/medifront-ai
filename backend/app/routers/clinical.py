from datetime import datetime, timedelta
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app.adapters.audit_adapter import enqueue_audit
from app.database import get_db
from app.deps import get_current_user, require_role
from app.models import Appointment, Doctor, EHREntry, Patient, PatientVital, User
from app.services.rag_service import upsert_post_care_instruction_chunks
from app.services.scheduling_service import get_clinic_settings

router = APIRouter(prefix="/api/v1/clinical", tags=["Doctor Command Center & EHR"])

VALID_STATUSES = {
    "Pending",
    "Confirmed",
    "Cancelled",
}

class StatusUpdateRequest(BaseModel):
    status: str


class ConsultationCompleteRequest(BaseModel):
    completed: bool = True


class VitalsCreateRequest(BaseModel):
    patient_id: int
    appointment_id: int | None = None
    bp_sys: int
    bp_dia: int
    heart_rate: int
    temp: float
    spo2: int
    weight: float | None = None
    height: float | None = None
    notes: str | None = None


def _utc_iso(dt) -> str | None:
    if not dt:
        return None
    return dt.isoformat() + ("Z" if dt.tzinfo is None else "")


def _serialize_vital(v: PatientVital) -> dict:
    return {
        "id": v.id,
        "patient_id": v.patient_id,
        "appointment_id": v.appointment_id,
        "bp": f"{v.bp_sys}/{v.bp_dia}",
        "bp_sys": v.bp_sys,
        "bp_dia": v.bp_dia,
        "heart_rate": v.heart_rate,
        "temp": v.temp,
        "spo2": v.spo2,
        "weight": v.weight,
        "height": v.height,
        "notes": v.notes,
        "recorded_by_name": v.recorded_by_name or "Medical Staff",
        "recorded_at": _utc_iso(v.recorded_at),
        "created_at": _utc_iso(v.recorded_at),
    }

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
        if a.status == "Confirmed" and not a.consultation_completed and now > a.slot_end and now >= a.slot_start:
            active_overrun_minutes = max(active_overrun_minutes, int((now - a.slot_end).total_seconds() // 60))

    patient_ids = {a.patient.id for a in appts if a.patient}
    latest_vitals_map: dict[int, dict] = {}
    if patient_ids:
        all_vitals = (
            db.query(PatientVital)
            .filter(PatientVital.patient_id.in_(patient_ids))
            .order_by(PatientVital.recorded_at.desc())
            .all()
        )
        for v in all_vitals:
            if v.patient_id not in latest_vitals_map:
                latest_vitals_map[v.patient_id] = _serialize_vital(v)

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
            "consultation_completed": bool(a.consultation_completed),
            "latest_vitals": latest_vitals_map.get(a.patient.id),
            "is_late_standby": a.status == "Confirmed" and not a.consultation_completed and now > (a.slot_start + timedelta(minutes=settings.late_grace_minutes)),
        }
        for a in appts
    ]

    active_queue = [q for q in queue if q["status"] != "Cancelled"]
    total_today = len(active_queue)
    pending = sum(1 for q in active_queue if q["status"] == "Pending")
    confirmed = sum(1 for q in active_queue if q["status"] == "Confirmed")
    completed = sum(1 for q in active_queue if q["consultation_completed"])
    left = sum(1 for q in active_queue if not q["consultation_completed"])

    return {
        "doctor_name": current_user.full_name,
        "specialty": doctor.specialty,
        "estimated_delay_minutes": active_overrun_minutes,
        "total_today": total_today,
        "pending": pending,
        "confirmed": confirmed,
        "completed": completed,
        "left": left,
        "checked_in": confirmed,
        "in_consultation": left,
        "stats": {
            "total_today": total_today,
            "pending": pending,
            "confirmed": confirmed,
            "completed": completed,
            "left": left,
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
    if payload.status == "Cancelled":
        appt.consultation_completed = False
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


@router.patch("/appointments/{appointment_id}/complete")
def toggle_consultation_completed(
    appointment_id: int,
    payload: ConsultationCompleteRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    """Doctor marks a queue visit as completed (without changing appointment status beyond Pending/Confirmed/Cancelled)."""
    doctor = db.query(Doctor).filter(Doctor.user_id == current_user.id).first()
    appt = db.query(Appointment).filter(Appointment.id == appointment_id).first()
    if not doctor or not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    if appt.doctor_id != doctor.id:
        raise HTTPException(status_code=403, detail="You can only update your own queue appointments")
    if appt.status == "Cancelled":
        raise HTTPException(status_code=400, detail="Cancelled appointments cannot be marked completed")

    appt.consultation_completed = payload.completed
    if payload.completed and appt.status == "Pending":
        appt.status = "Confirmed"
    db.commit()
    enqueue_audit(
        background_tasks,
        current_user.email,
        "doctor",
        "CONSULTATION_COMPLETED" if payload.completed else "CONSULTATION_REOPENED",
        f"Appointment:{appt.id}",
        f"consultation_completed={payload.completed}",
    )
    return {
        "appointment_id": appt.id,
        "status": appt.status,
        "consultation_completed": bool(appt.consultation_completed),
    }


@router.get("/staff/overview")
def staff_clinical_overview(
    current_user: User = Depends(require_role("staff", "admin")),
    db: Session = Depends(get_db),
):
    """Medical Staff workspace data: clinic appointments + patient directory with vitals (no diagnoses/Rx per SRDS)."""
    appts = db.query(Appointment).order_by(Appointment.slot_start.desc()).all()
    patients = db.query(Patient).order_by(Patient.id.asc()).all()
    all_vitals = db.query(PatientVital).order_by(PatientVital.recorded_at.desc()).all()

    vitals_by_patient: dict[int, list[dict]] = {}
    for v in all_vitals:
        vitals_by_patient.setdefault(v.patient_id, []).append(_serialize_vital(v))

    # Fallback to legacy EHR vitals if a patient has no PatientVital rows yet
    for e in db.query(EHREntry).order_by(EHREntry.created_at.desc()).all():
        if e.patient_id not in vitals_by_patient and (e.bp_sys is not None or e.heart_rate is not None or e.temp is not None or e.spo2 is not None):
            vitals_by_patient.setdefault(e.patient_id, []).append({
                "id": f"ehr-{e.id}",
                "patient_id": e.patient_id,
                "appointment_id": e.appointment_id,
                "bp": f"{e.bp_sys}/{e.bp_dia}" if e.bp_sys and e.bp_dia else None,
                "bp_sys": e.bp_sys,
                "bp_dia": e.bp_dia,
                "heart_rate": e.heart_rate,
                "temp": e.temp,
                "spo2": e.spo2,
                "weight": e.weight,
                "height": e.height,
                "notes": None,
                "recorded_by_name": "Recorded in EHR",
                "recorded_at": _utc_iso(e.created_at),
            })

    return {
        "appointments": [
            {
                "id": a.id,
                "appointment_id": a.id,
                "patient_id": a.patient_id,
                "patient_name": a.patient.full_name or (a.patient.user.full_name if a.patient and a.patient.user else "Guest Caller"),
                "mrn": a.patient.mrn if a.patient else None,
                "doctor_id": a.doctor_id,
                "doctor_name": a.doctor.user.full_name if (a.doctor and a.doctor.user) else f"Doctor #{a.doctor_id}",
                "specialty": a.doctor.specialty if a.doctor else None,
                "slot_start": a.slot_start.isoformat(),
                "slot_end": a.slot_end.isoformat(),
                "reason": a.reason,
                "channel": a.channel,
                "status": a.status,
                "consultation_completed": bool(a.consultation_completed),
                "latest_vitals": (vitals_by_patient.get(a.patient_id) or [None])[0],
            }
            for a in appts
        ],
        "patients": [
            {
                "patient_id": p.id,
                "mrn": p.mrn,
                "full_name": p.full_name or (p.user.full_name if p.user else "Guest Caller"),
                "phone": p.user.phone if p.user else None,
                "gender": p.user.gender if p.user else None,
                "blood_group": p.blood_group,
                "allergies": p.allergies,
                "latest_vitals": (vitals_by_patient.get(p.id) or [None])[0],
                "vitals_history": vitals_by_patient.get(p.id, [])[:8],
            }
            for p in patients
        ],
    }


@router.post("/vitals", status_code=status.HTTP_201_CREATED)
def staff_record_vitals(
    payload: VitalsCreateRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("staff")),
    db: Session = Depends(get_db),
):
    """Medical Staff only: record patient vital signs (BP, HR, Temp, SpO2, weight/height)."""
    patient = db.query(Patient).filter(Patient.id == payload.patient_id).first()
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")

    if payload.bp_sys <= 0 or payload.bp_dia <= 0 or payload.heart_rate <= 0 or payload.temp <= 0 or not (0 < payload.spo2 <= 100):
        raise HTTPException(status_code=400, detail="Enter valid positive vital sign measurements (SpO2 must be 1–100%).")

    if payload.appointment_id is not None:
        appt = db.query(Appointment).filter(Appointment.id == payload.appointment_id, Appointment.patient_id == patient.id).first()
        if not appt:
            raise HTTPException(status_code=404, detail="Linked appointment not found for this patient")

    vital = PatientVital(
        patient_id=patient.id,
        appointment_id=payload.appointment_id,
        recorded_by_user_id=current_user.id,
        recorded_by_name=current_user.full_name,
        bp_sys=payload.bp_sys,
        bp_dia=payload.bp_dia,
        heart_rate=payload.heart_rate,
        temp=payload.temp,
        spo2=payload.spo2,
        weight=payload.weight,
        height=payload.height,
        notes=payload.notes.strip() if payload.notes and payload.notes.strip() else None,
    )
    db.add(vital)
    db.commit()
    db.refresh(vital)

    enqueue_audit(
        background_tasks,
        current_user.email,
        "staff",
        "VITALS_RECORDED_BY_STAFF",
        f"Patient:{patient.mrn}",
        f"Recorded vitals BP {payload.bp_sys}/{payload.bp_dia}, HR {payload.heart_rate}, Temp {payload.temp}, SpO2 {payload.spo2}%",
    )
    return _serialize_vital(vital)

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
            if appt.status == "Pending":
                appt.status = "Confirmed"
            appt.consultation_completed = True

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
    if current_user.role == "staff":
        raise HTTPException(status_code=403, detail="Medical Staff has vitals-only access and cannot open clinical diagnoses/prescriptions.")

    entries = (
        db.query(EHREntry)
        .filter(EHREntry.patient_id == patient.id)
        .order_by(EHREntry.created_at.desc())
        .all()
    )
    staff_vitals = (
        db.query(PatientVital)
        .filter(PatientVital.patient_id == patient.id)
        .order_by(PatientVital.recorded_at.desc())
        .all()
    )

    vitals_list = [_serialize_vital(v) for v in staff_vitals]
    for e in entries:
        if e.bp_sys is not None or e.heart_rate is not None or e.temp is not None or e.spo2 is not None:
            vitals_list.append(
                {
                    "id": e.id,
                    "bp": f"{e.bp_sys}/{e.bp_dia}" if e.bp_sys and e.bp_dia else None,
                    "bp_sys": e.bp_sys,
                    "bp_dia": e.bp_dia,
                    "heart_rate": e.heart_rate,
                    "temp": e.temp,
                    "spo2": e.spo2,
                    "weight": e.weight,
                    "height": e.height,
                    "recorded_by_name": "Historical EHR",
                    "recorded_at": _utc_iso(e.created_at),
                    "created_at": _utc_iso(e.created_at),
                }
            )
    vitals_list.sort(key=lambda item: item.get("recorded_at") or "", reverse=True)

    patient_name = patient.full_name or (patient.user.full_name if patient.user else "Guest Caller")

    return {
        "patient_id": patient.id,
        "mrn": patient.mrn,
        "full_name": patient_name,
        "phone": patient.user.phone if patient.user else None,
        "gender": patient.user.gender if patient.user else None,
        "blood_group": patient.blood_group,
        "allergies": patient.allergies,
        "vitals": vitals_list,
        "latest_vitals": vitals_list[0] if vitals_list else None,
        "entries": [
            {
                "id": e.id,
                "appointment_id": e.appointment_id,
                "created_at": _utc_iso(e.created_at),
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
                "date": _utc_iso(e.created_at),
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