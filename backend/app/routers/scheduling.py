from datetime import datetime, timedelta
import re
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app.adapters.audit_adapter import enqueue_audit
from app.database import get_db
from app.deps import get_current_user, require_role
from app.models import Appointment, Doctor, Patient, User, WorkingHour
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


class DoctorEditAppointmentRequest(BaseModel):
    slot_start: datetime | None = None
    reason: str | None = None
    status: str | None = None
    notice_message: str | None = None


class WorkingHourCreateRequest(BaseModel):
    weekday: int | None = None
    weekdays: list[int] | None = None
    start_time: str
    end_time: str
    slot_minutes: int = 30


class WorkingHourUpdateRequest(BaseModel):
    weekday: int | None = None
    start_time: str | None = None
    end_time: str | None = None
    slot_minutes: int | None = None


def _parse_hhmm(value: str) -> str:
    clean = (value or "").strip()
    if not re.match(r"^\d{2}:\d{2}$", clean):
        raise HTTPException(status_code=400, detail="Time must be in HH:MM 24-hour format.")
    hh, mm = map(int, clean.split(":"))
    if hh < 0 or hh > 23 or mm < 0 or mm > 59:
        raise HTTPException(status_code=400, detail="Invalid hour or minute in time field.")
    return f"{hh:02d}:{mm:02d}"


def _validate_wh_fields(weekday: int, start_time: str, end_time: str, slot_minutes: int) -> tuple[int, str, str, int]:
    if weekday < 0 or weekday > 6:
        raise HTTPException(status_code=400, detail="Weekday must be between 0 (Monday) and 6 (Sunday).")
    start_clean = _parse_hhmm(start_time)
    end_clean = _parse_hhmm(end_time)
    if end_clean <= start_clean:
        raise HTTPException(status_code=400, detail="End time must be after start time.")
    if slot_minutes not in {10, 15, 20, 30, 45, 60}:
        raise HTTPException(status_code=400, detail="Slot duration must be 10, 15, 20, 30, 45, or 60 minutes.")
    return weekday, start_clean, end_clean, slot_minutes


def _serialize_working_hour(wh: WorkingHour) -> dict:
    return {
        "id": wh.id,
        "doctor_id": wh.doctor_id,
        "weekday": wh.weekday,
        "start_time": wh.start_time,
        "end_time": wh.end_time,
        "slot_minutes": wh.slot_minutes or 30,
    }


@router.get("/doctors")
def list_doctors(db: Session = Depends(get_db)):
    doctors = (
        db.query(Doctor)
        .join(Doctor.user)
        .filter(Doctor.is_verified == True, User.is_active == True)
        .all()
    )
    return [
        {
            "doctor_id": d.id,
            "full_name": d.user.full_name,
            "email": d.user.email,
            "gender": d.user.gender,
            "avatar_url": d.user.avatar_url,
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
            "doctor_gender": a.doctor.user.gender,
            "doctor_avatar_url": a.doctor.user.avatar_url,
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
            "consultation_completed": bool(a.consultation_completed),
            "notice_message": a.notice_message,
            "is_late_standby": a.status == "Confirmed" and not a.consultation_completed and now > (a.slot_start + timedelta(minutes=settings.late_grace_minutes)),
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


@router.get("/doctor/upcoming")
def doctor_upcoming_appointments(
    days: int = Query(14, ge=1, le=60),
    current_user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    """Return the logged-in doctor's appointments over the next `days` days (default 2 weeks)."""
    doctor = db.query(Doctor).filter(Doctor.user_id == current_user.id).first()
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor profile not found")

    settings = get_clinic_settings(db)
    now = datetime.now()
    window_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    window_end = window_start + timedelta(days=days + 1)

    appts = (
        db.query(Appointment)
        .filter(
            Appointment.doctor_id == doctor.id,
            Appointment.slot_start >= window_start,
            Appointment.slot_start < window_end,
        )
        .order_by(Appointment.slot_start.asc())
        .all()
    )
    return [
        {
            "appointment_id": a.id,
            "id": a.id,
            "patient_id": a.patient_id,
            "patient_name": a.patient.full_name or (a.patient.user.full_name if a.patient.user else "Guest Caller"),
            "mrn": a.patient.mrn,
            "slot_start": a.slot_start.isoformat(),
            "slot_end": a.slot_end.isoformat(),
            "reason": a.reason,
            "channel": a.channel,
            "status": a.status,
            "consultation_completed": bool(a.consultation_completed),
            "notice_message": a.notice_message,
            "is_late_standby": a.status == "Confirmed" and not a.consultation_completed and now > (a.slot_start + timedelta(minutes=settings.late_grace_minutes)),
        }
        for a in appts
    ]


@router.patch("/{appointment_id}/doctor-edit")
def doctor_edit_appointment(
    appointment_id: int,
    payload: DoctorEditAppointmentRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    """Allow a doctor to edit date/time, reason, status, or patient notice on their scheduled appointment."""
    doctor = db.query(Doctor).filter(Doctor.user_id == current_user.id).first()
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor profile not found")

    appt = db.query(Appointment).filter(Appointment.id == appointment_id).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    if appt.doctor_id != doctor.id:
        raise HTTPException(status_code=403, detail="You can only edit appointments assigned to you.")

    allowed_statuses = {"Pending", "Confirmed", "Cancelled"}
    changes: list[str] = []

    if payload.slot_start is not None:
        new_start = payload.slot_start.replace(tzinfo=None) if payload.slot_start.tzinfo else payload.slot_start
        duration = appt.slot_end - appt.slot_start
        if duration.total_seconds() <= 0:
            duration = timedelta(minutes=30)
        new_end = new_start + duration

        conflict = (
            db.query(Appointment)
            .filter(
                Appointment.doctor_id == doctor.id,
                Appointment.id != appt.id,
                Appointment.status != "Cancelled",
                Appointment.slot_start < new_end,
                Appointment.slot_end > new_start,
            )
            .first()
        )
        if conflict:
            raise HTTPException(
                status_code=409,
                detail="Selected time overlaps another active appointment in your schedule.",
            )
        if appt.slot_start != new_start:
            appt.slot_start = new_start
            appt.slot_end = new_end
            changes.append(f"slot={new_start.isoformat()}")

    if payload.reason is not None and payload.reason.strip():
        appt.reason = payload.reason.strip()
        changes.append("reason")

    if payload.status is not None:
        if payload.status not in allowed_statuses:
            raise HTTPException(status_code=400, detail=f"Invalid status. Allowed: {sorted(allowed_statuses)}")
        appt.status = payload.status
        changes.append(f"status={payload.status}")

    if payload.notice_message is not None:
        appt.notice_message = payload.notice_message.strip() or None
        changes.append("notice")

    db.commit()
    db.refresh(appt)

    enqueue_audit(
        background_tasks,
        current_user.email,
        "doctor",
        "APPOINTMENT_EDITED_BY_DOCTOR",
        f"Appointment:{appt.id}",
        f"Doctor updated appointment ({', '.join(changes) if changes else 'no-op'}).",
    )
    return {
        "appointment_id": appt.id,
        "id": appt.id,
        "slot_start": appt.slot_start.isoformat(),
        "slot_end": appt.slot_end.isoformat(),
        "reason": appt.reason,
        "status": appt.status,
        "consultation_completed": bool(appt.consultation_completed),
        "notice_message": appt.notice_message,
    }


@router.get("/doctor/working-hours")
def get_doctor_working_hours(
    current_user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    """Return the logged-in doctor's configured weekly slot availability rules."""
    doctor = db.query(Doctor).filter(Doctor.user_id == current_user.id).first()
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor profile not found")

    rows = (
        db.query(WorkingHour)
        .filter(WorkingHour.doctor_id == doctor.id)
        .order_by(WorkingHour.weekday.asc(), WorkingHour.start_time.asc())
        .all()
    )
    return [_serialize_working_hour(w) for w in rows]


@router.post("/doctor/working-hours", status_code=status.HTTP_201_CREATED)
def create_doctor_working_hours(
    payload: WorkingHourCreateRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    """Add one or more weekly slot availability blocks for the logged-in doctor."""
    doctor = db.query(Doctor).filter(Doctor.user_id == current_user.id).first()
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor profile not found")

    target_days = payload.weekdays if payload.weekdays else ([payload.weekday] if payload.weekday is not None else [])
    if not target_days:
        raise HTTPException(status_code=400, detail="Select at least one weekday.")

    unique_days = sorted({int(d) for d in target_days})
    created: list[WorkingHour] = []
    for day in unique_days:
        wd, st, et, sm = _validate_wh_fields(day, payload.start_time, payload.end_time, payload.slot_minutes)
        overlap = (
            db.query(WorkingHour)
            .filter(
                WorkingHour.doctor_id == doctor.id,
                WorkingHour.weekday == wd,
                WorkingHour.start_time < et,
                WorkingHour.end_time > st,
            )
            .first()
        )
        if overlap:
            raise HTTPException(
                status_code=409,
                detail=f"Schedule overlaps an existing slot block on weekday {wd} ({overlap.start_time}-{overlap.end_time}).",
            )
        wh = WorkingHour(
            doctor_id=doctor.id,
            weekday=wd,
            start_time=st,
            end_time=et,
            slot_minutes=sm,
        )
        db.add(wh)
        created.append(wh)

    db.commit()
    for wh in created:
        db.refresh(wh)

    enqueue_audit(
        background_tasks,
        current_user.email,
        "doctor",
        "DOCTOR_WORKING_HOURS_ADDED",
        f"Doctor:{doctor.id}",
        f"Added {len(created)} slot availability rule(s) ({payload.start_time}-{payload.end_time}, {payload.slot_minutes}m).",
    )
    return [_serialize_working_hour(w) for w in created]


@router.patch("/doctor/working-hours/{wh_id}")
def update_doctor_working_hour(
    wh_id: int,
    payload: WorkingHourUpdateRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    """Edit a doctor's own weekly slot availability rule."""
    doctor = db.query(Doctor).filter(Doctor.user_id == current_user.id).first()
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor profile not found")

    wh = db.query(WorkingHour).filter(WorkingHour.id == wh_id).first()
    if not wh:
        raise HTTPException(status_code=404, detail="Working hour entry not found")
    if wh.doctor_id != doctor.id:
        raise HTTPException(status_code=403, detail="You can only edit your own slot availability.")

    wd = payload.weekday if payload.weekday is not None else wh.weekday
    st = payload.start_time if payload.start_time is not None else wh.start_time
    et = payload.end_time if payload.end_time is not None else wh.end_time
    sm = payload.slot_minutes if payload.slot_minutes is not None else (wh.slot_minutes or 30)

    wd, st, et, sm = _validate_wh_fields(wd, st, et, sm)
    overlap = (
        db.query(WorkingHour)
        .filter(
            WorkingHour.doctor_id == doctor.id,
            WorkingHour.id != wh.id,
            WorkingHour.weekday == wd,
            WorkingHour.start_time < et,
            WorkingHour.end_time > st,
        )
        .first()
    )
    if overlap:
        raise HTTPException(
            status_code=409,
            detail=f"Updated schedule overlaps another block ({overlap.start_time}-{overlap.end_time}).",
        )

    wh.weekday = wd
    wh.start_time = st
    wh.end_time = et
    wh.slot_minutes = sm
    db.commit()
    db.refresh(wh)

    enqueue_audit(
        background_tasks,
        current_user.email,
        "doctor",
        "DOCTOR_WORKING_HOUR_UPDATED",
        f"WorkingHour:{wh.id}",
        f"Updated weekday={wd} {st}-{et} ({sm}m).",
    )
    return _serialize_working_hour(wh)


@router.delete("/doctor/working-hours/{wh_id}")
def delete_doctor_working_hour(
    wh_id: int,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    """Delete a doctor's own weekly slot availability rule."""
    doctor = db.query(Doctor).filter(Doctor.user_id == current_user.id).first()
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor profile not found")

    wh = db.query(WorkingHour).filter(WorkingHour.id == wh_id).first()
    if not wh:
        raise HTTPException(status_code=404, detail="Working hour entry not found")
    if wh.doctor_id != doctor.id:
        raise HTTPException(status_code=403, detail="You can only delete your own slot availability.")

    summary = f"weekday={wh.weekday} {wh.start_time}-{wh.end_time}"
    db.delete(wh)
    db.commit()

    enqueue_audit(
        background_tasks,
        current_user.email,
        "doctor",
        "DOCTOR_WORKING_HOUR_DELETED",
        f"WorkingHour:{wh_id}",
        f"Deleted slot availability ({summary}).",
    )
    return {"message": "Slot availability deleted", "id": wh_id}