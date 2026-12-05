from datetime import datetime
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship
from app.database import Base

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(120), unique=True, index=True, nullable=False)
    phone = Column(String(30), nullable=True)
    gender = Column(String(20), nullable=True)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, default="patient")  # admin | doctor | staff | patient
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    doctor_profile = relationship("Doctor", back_populates="user", uselist=False)
    patient_profile = relationship("Patient", back_populates="user", uselist=False)


class Doctor(Base):
    __tablename__ = "doctors"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), unique=True, nullable=False)
    specialty = Column(String(100), nullable=False, default="General Medicine")
    pmc_license = Column(String(50), unique=True, nullable=False)
    is_verified = Column(Boolean, default=True)

    user = relationship("User", back_populates="doctor_profile")
    working_hours = relationship("WorkingHour", back_populates="doctor")
    appointments = relationship("Appointment", back_populates="doctor")


class Patient(Base):
    __tablename__ = "patients"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), unique=True, nullable=True)  # Nullable for phone guests
    mrn = Column(String(30), unique=True, index=True, nullable=False)
    full_name = Column(String(120), nullable=True)  # Authoritative patient name (Table 48)
    blood_group = Column(String(10), nullable=True)
    allergies = Column(Text, nullable=True)
    potential_duplicate_flag = Column(Boolean, default=False)  # UC-18: Never auto-link phone guests

    user = relationship("User", back_populates="patient_profile")
    appointments = relationship("Appointment", back_populates="patient")
    ehr_entries = relationship("EHREntry", back_populates="patient")


class WorkingHour(Base):
    __tablename__ = "working_hours"

    id = Column(Integer, primary_key=True, index=True)
    doctor_id = Column(Integer, ForeignKey("doctors.id"), nullable=False)
    weekday = Column(Integer, nullable=False)
    start_time = Column(String(10), nullable=False)
    end_time = Column(String(10), nullable=False)
    slot_minutes = Column(Integer, default=30)

    doctor = relationship("Doctor", back_populates="working_hours")


class Appointment(Base):
    __tablename__ = "appointments"

    id = Column(Integer, primary_key=True, index=True)
    doctor_id = Column(Integer, ForeignKey("doctors.id"), nullable=False)
    patient_id = Column(Integer, ForeignKey("patients.id"), nullable=False)
    slot_start = Column(DateTime, nullable=False, index=True)
    slot_end = Column(DateTime, nullable=False)
    channel = Column(String(20), default="Web")
    reason = Column(String(255), default="General Consultation")
    status = Column(String(30), default="Confirmed")
    notice_message = Column(Text, nullable=True)  # FR-SCH-11: In-portal notice if moved/cancelled by doctor
    created_at = Column(DateTime, default=datetime.utcnow)

    doctor = relationship("Doctor", back_populates="appointments")
    patient = relationship("Patient", back_populates="appointments")


class EHREntry(Base):
    __tablename__ = "ehr_entries"

    id = Column(Integer, primary_key=True, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id"), nullable=False)
    doctor_id = Column(Integer, ForeignKey("doctors.id"), nullable=False)
    appointment_id = Column(Integer, ForeignKey("appointments.id"), nullable=True)

    bp_sys = Column(Integer, nullable=True)
    bp_dia = Column(Integer, nullable=True)
    heart_rate = Column(Integer, nullable=True)
    temp = Column(Float, nullable=True)
    spo2 = Column(Integer, nullable=True)
    weight = Column(Float, nullable=True)
    height = Column(Float, nullable=True)

    icd_code = Column(String(30), nullable=True)
    diagnosis_description = Column(Text, nullable=False)
    medication = Column(String(150), nullable=True)
    dosage = Column(String(80), nullable=True)
    frequency = Column(String(80), nullable=True)
    duration = Column(String(80), nullable=True)
    instructions = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    patient = relationship("Patient", back_populates="ehr_entries")


class KnowledgeDoc(Base):
    __tablename__ = "knowledge_docs"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    category = Column(String(80), default="General Protocol")  # Clinic FAQ | Doctor Care-Guideline | Patient Post-Care
    content = Column(Text, nullable=False)
    patient_id = Column(Integer, ForeignKey("patients.id"), nullable=True)
    status = Column(String(30), default="Indexed")
    is_approved = Column(Boolean, default=True)  # FR-ADM-03a: Doctor care-guidelines require physician approval
    created_at = Column(DateTime, default=datetime.utcnow)


class EscalationCase(Base):
    __tablename__ = "escalation_cases"

    id = Column(Integer, primary_key=True, index=True)
    patient_email = Column(String(120), nullable=False)
    mrn = Column(String(30), nullable=True)
    trigger_type = Column(String(50), nullable=False)
    summary = Column(Text, nullable=False)
    status = Column(String(30), default="Open")
    resolution_note = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class ClinicSetting(Base):
    __tablename__ = "clinic_settings"

    id = Column(Integer, primary_key=True, index=True)
    clinic_name = Column(String(150), default="MediFront AI Clinic")
    min_notice_minutes = Column(Integer, default=60)
    late_grace_minutes = Column(Integer, default=15)
    cosine_threshold = Column(Float, default=0.70)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    actor_email = Column(String(120), nullable=False)
    actor_role = Column(String(20), nullable=False)
    action = Column(String(100), nullable=False)
    resource = Column(String(120), nullable=False)
    details = Column(Text, nullable=True)
    prev_hash = Column(String(64), nullable=True)   # NFR-SEC-05: SHA-256 hash chaining
    entry_hash = Column(String(64), nullable=True)  # NFR-SEC-05: Tamper-evident hash
    timestamp = Column(DateTime, default=datetime.utcnow)