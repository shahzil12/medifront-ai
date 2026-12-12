from datetime import datetime, timedelta
from fastapi import HTTPException, status
from sqlalchemy.orm import Session
from app.models import Appointment, ClinicSetting, Doctor, EscalationCase, Patient, User, WorkingHour

def get_clinic_settings(db: Session) -> ClinicSetting:
    settings = db.query(ClinicSetting).first()
    if not settings:
        settings = ClinicSetting()
        db.add(settings)
        db.commit()
        db.refresh(settings)
    return settings

LUNCH_START_HOUR = 13  # 1:00 PM
LUNCH_END_HOUR = 14    # 2:00 PM


def _overlaps_lunch_break(start_dt: datetime, end_dt: datetime) -> bool:
    """Return True if [start_dt, end_dt) overlaps the fixed 1:00 PM - 2:00 PM clinic lunch break."""
    lunch_start = start_dt.replace(hour=LUNCH_START_HOUR, minute=0, second=0, microsecond=0)
    lunch_end = start_dt.replace(hour=LUNCH_END_HOUR, minute=0, second=0, microsecond=0)
    return start_dt < lunch_end and end_dt > lunch_start


def compute_available_slots(db: Session, doctor_id: int, date_str: str) -> dict:
    try:
        target_date = datetime.strptime(date_str, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD")

    doctor = db.query(Doctor).filter(Doctor.id == doctor_id, Doctor.is_verified == True).first()
    if not doctor:
        return {"doctor_id": doctor_id, "date": date_str, "slots": []}

    settings = get_clinic_settings(db)
    min_allowed_time = datetime.now() + timedelta(minutes=settings.min_notice_minutes)

    wh_list = (
        db.query(WorkingHour)
        .filter(WorkingHour.doctor_id == doctor_id, WorkingHour.weekday == target_date.weekday())
        .order_by(WorkingHour.start_time.asc())
        .all()
    )
    if not wh_list:
        return {"doctor_id": doctor_id, "date": date_str, "slots": []}

    day_start = datetime.combine(target_date, datetime.min.time())
    day_end = day_start + timedelta(days=1)

    booked = (
        db.query(Appointment)
        .filter(
            Appointment.doctor_id == doctor_id,
            Appointment.slot_start >= day_start,
            Appointment.slot_start < day_end,
            Appointment.status.notin_(["Cancelled", "No-Show"]),
        )
        .all()
    )
    booked_starts = {a.slot_start.strftime("%H:%M") for a in booked}

    slots = []
    seen_starts: set[str] = set()
    for wh in wh_list:
        start_h, start_m = map(int, wh.start_time.split(":"))
        end_h, end_m = map(int, wh.end_time.split(":"))
        slot_mins = wh.slot_minutes if wh.slot_minutes and wh.slot_minutes > 0 else 30
        cursor = datetime.combine(target_date, datetime.min.time()).replace(hour=start_h, minute=start_m)
        end_dt = datetime.combine(target_date, datetime.min.time()).replace(hour=end_h, minute=end_m)

        while cursor + timedelta(minutes=slot_mins) <= end_dt:
            slot_end = cursor + timedelta(minutes=slot_mins)
            if not _overlaps_lunch_break(cursor, slot_end):
                time_label = cursor.strftime("%H:%M")
                if time_label not in seen_starts:
                    seen_starts.add(time_label)
                    is_free = (time_label not in booked_starts) and (cursor >= min_allowed_time)
                    slots.append({
                        "slot_start": cursor.isoformat(),
                        "slot_end": slot_end.isoformat(),
                        "label": time_label,
                        "is_available": is_free,
                    })
            cursor = slot_end

    slots.sort(key=lambda s: s["slot_start"])

    return {
        "doctor_id": doctor_id,
        "date": date_str,
        "min_notice_minutes": settings.min_notice_minutes,
        "slots": slots,
    }

def _to_naive_local(dt: datetime) -> datetime:
    if dt.tzinfo is not None:
        return dt.astimezone().replace(tzinfo=None)
    return dt


def _get_slot_minutes(db: Session, doctor_id: int, weekday: int) -> int:
    wh = (
        db.query(WorkingHour)
        .filter(WorkingHour.doctor_id == doctor_id, WorkingHour.weekday == weekday)
        .first()
    )
    return wh.slot_minutes if wh and wh.slot_minutes else 30


def book_appointment_atomic(
    db: Session,
    current_user: User,
    doctor_id: int,
    slot_start: datetime,
    reason: str,
    channel: str = "Web",
) -> Appointment:
    slot_start = _to_naive_local(slot_start)
    settings = get_clinic_settings(db)
    if slot_start < datetime.now() + timedelta(minutes=settings.min_notice_minutes):
        raise HTTPException(
            status_code=400,
            detail=f"Appointments must be booked at least {settings.min_notice_minutes} minutes in advance.",
        )

    patient = db.query(Patient).filter(Patient.user_id == current_user.id).first()
    doctor = db.query(Doctor).filter(Doctor.id == doctor_id, Doctor.is_verified == True).first()
    if not patient or not doctor:
        raise HTTPException(status_code=404, detail="Verified doctor or patient profile not found")

    conflict = (
        db.query(Appointment)
        .filter(
            Appointment.doctor_id == doctor_id,
            Appointment.slot_start == slot_start,
            Appointment.status.notin_(["Cancelled", "No-Show"]),
        )
        .with_for_update()
        .first()
    )
    if conflict:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This time slot is already booked")

    slot_minutes = _get_slot_minutes(db, doctor.id, slot_start.weekday())
    if _overlaps_lunch_break(slot_start, slot_start + timedelta(minutes=slot_minutes)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="1:00 PM - 2:00 PM is reserved for the clinic lunch break.",
        )

    appt = Appointment(
        doctor_id=doctor.id,
        patient_id=patient.id,
        slot_start=slot_start,
        slot_end=slot_start + timedelta(minutes=slot_minutes),
        channel=channel,
        reason=reason,
        status="Pending",
    )
    db.add(appt)
    db.commit()
    db.refresh(appt)
    return appt

def doctor_resolve_conflict_appointment(
    db: Session,
    doctor_user: User,
    appointment_id: int,
    action: str,
    reason: str,
    new_slot_start: datetime | None = None,
) -> Appointment:
    doctor = db.query(Doctor).filter(Doctor.user_id == doctor_user.id).first()
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor profile not found")
    appt = db.query(Appointment).filter(Appointment.id == appointment_id, Appointment.doctor_id == doctor.id).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found for this physician")

    if action == "cancel":
        appt.status = "Cancelled"
        appt.notice_message = f"Cancelled by Dr. {doctor_user.full_name}: {reason}"
    elif action == "move" and new_slot_start:
        normalized_start = _to_naive_local(new_slot_start)
        slot_minutes = _get_slot_minutes(db, doctor.id, normalized_start.weekday())
        appt.slot_start = normalized_start
        appt.slot_end = normalized_start + timedelta(minutes=slot_minutes)
        appt.notice_message = f"Rescheduled to {normalized_start.strftime('%Y-%m-%d %H:%M')} by Dr. {doctor_user.full_name}: {reason}"
    else:
        raise HTTPException(status_code=400, detail="Provide action='cancel' or action='move' with new_slot_start")

    if appt.patient.user_id is None:
        db.add(EscalationCase(
            patient_email="guest-phone-caller@clinic.local",
            mrn=appt.patient.mrn,
            trigger_type="Doctor Schedule Conflict Callback",
            summary=f"Guest patient {appt.patient.mrn} appointment #{appt.id} was {action}ed ({reason}). Please call patient.",
            status="Open",
        ))

    db.commit()
    db.refresh(appt)
    return appt