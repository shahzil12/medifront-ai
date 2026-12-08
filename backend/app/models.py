from datetime import datetime
from sqlalchemy import Boolean, CheckConstraint, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship
from app.database import Base, EMBEDDING_DIM, EmbeddingVector, JSONBCompat

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(120), unique=True, index=True, nullable=False)
    phone = Column(String(30), nullable=True)
    gender = Column(String(20), nullable=True)
    avatar_url = Column(String(500), nullable=True)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, default="patient")  # admin | doctor | staff | patient
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    doctor_profile = relationship("Doctor", back_populates="user", uselist=False)
    patient_profile = relationship("Patient", back_populates="user", uselist=False)


class Specialty(Base):
    __tablename__ = "specialties"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), unique=True, nullable=False, index=True)
    intake_protocol = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class Doctor(Base):
    __tablename__ = "doctors"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), unique=True, nullable=False)
    specialty = Column(String(100), nullable=False, default="General Medicine")
    specialty_id = Column(Integer, ForeignKey("specialties.id", ondelete="SET NULL"), nullable=True)
    pmc_license = Column(String(50), unique=True, nullable=False)
    is_verified = Column(Boolean, default=True)

    user = relationship("User", back_populates="doctor_profile")
    specialty_ref = relationship("Specialty")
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
    vitals_records = relationship("PatientVital", back_populates="patient", order_by="PatientVital.recorded_at.desc()")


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
    status = Column(String(30), default="Pending")  # Pending | Confirmed | Cancelled
    consultation_completed = Column(Boolean, default=False)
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


class PatientVital(Base):
    """Vitals recorded by Medical Staff (read-only to physicians and patients)."""
    __tablename__ = "patient_vitals"

    id = Column(Integer, primary_key=True, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id", ondelete="CASCADE"), nullable=False, index=True)
    appointment_id = Column(Integer, ForeignKey("appointments.id", ondelete="SET NULL"), nullable=True)
    recorded_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    recorded_by_name = Column(String(120), nullable=True)

    bp_sys = Column(Integer, nullable=False)
    bp_dia = Column(Integer, nullable=False)
    heart_rate = Column(Integer, nullable=False)
    temp = Column(Float, nullable=False)
    spo2 = Column(Integer, nullable=False)
    weight = Column(Float, nullable=True)
    height = Column(Float, nullable=True)
    notes = Column(Text, nullable=True)
    recorded_at = Column(DateTime, default=datetime.utcnow)

    patient = relationship("Patient", back_populates="vitals_records")


class KnowledgeDoc(Base):
    __tablename__ = "knowledge_docs"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    category = Column(String(80), default="Clinic FAQ")  # Clinic FAQ | Specialty Intake Protocol | Accepted Insurance | Doctor Care-Guideline | Clinic Policy | Patient Post-Care
    content = Column(Text, nullable=False)
    patient_id = Column(Integer, ForeignKey("patients.id"), nullable=True)
    specialty_id = Column(Integer, ForeignKey("specialties.id", ondelete="SET NULL"), nullable=True)
    doctor_id = Column(Integer, ForeignKey("doctors.id", ondelete="SET NULL"), nullable=True)
    file_path = Column(String(500), nullable=True)
    error_message = Column(Text, nullable=True)
    status = Column(String(30), default="Uploaded")  # Uploaded | Validating | Parsing | Embedding | Indexed | Rejected | Failed | Archived
    is_approved = Column(Boolean, default=True)  # FR-ADM-03a: Doctor care-guidelines require physician approval
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    specialty = relationship("Specialty")
    doctor = relationship("Doctor")
    chunks = relationship("DocumentChunk", back_populates="knowledge_doc", cascade="all, delete-orphan")

    @property
    def doc_id(self) -> int:
        return self.id


KnowledgeDocument = KnowledgeDoc


class PostCareInstruction(Base):
    __tablename__ = "post_care_instructions"

    id = Column(Integer, primary_key=True, index=True)
    appointment_id = Column(Integer, ForeignKey("appointments.id", ondelete="SET NULL"), nullable=True)
    ehr_entry_id = Column(Integer, ForeignKey("ehr_entries.id", ondelete="CASCADE"), nullable=True)
    doctor_id = Column(Integer, ForeignKey("doctors.id"), nullable=False)
    patient_id = Column(Integer, ForeignKey("patients.id"), nullable=False)
    instruction_text = Column(Text, nullable=False)
    indexing_status = Column(String(30), default="Pending")  # Pending | Indexed | Failed
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    chunks = relationship("DocumentChunk", back_populates="post_care_instruction", cascade="all, delete-orphan")

    @property
    def instruction_id(self) -> int:
        return self.id


class DocumentChunk(Base):
    __tablename__ = "document_chunks"
    __table_args__ = (
        CheckConstraint(
            "(doc_id IS NOT NULL AND instruction_id IS NULL) OR (doc_id IS NULL AND instruction_id IS NOT NULL)",
            name="ck_document_chunks_exclusive_arc",
        ),
    )

    chunk_id = Column(Integer, primary_key=True, index=True)
    doc_id = Column(Integer, ForeignKey("knowledge_docs.id", ondelete="CASCADE"), nullable=True, index=True)
    instruction_id = Column(Integer, ForeignKey("post_care_instructions.id", ondelete="CASCADE"), nullable=True, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id", ondelete="CASCADE"), nullable=True, index=True)
    specialty_id = Column(Integer, ForeignKey("specialties.id", ondelete="SET NULL"), nullable=True, index=True)
    chunk_index = Column(Integer, nullable=False, default=0)
    chunk_text = Column(Text, nullable=False)
    embedding = Column(EmbeddingVector(EMBEDDING_DIM), nullable=True)
    metadata_json = Column(JSONBCompat, nullable=False, default=dict)
    created_at = Column(DateTime, default=datetime.utcnow)

    knowledge_doc = relationship("KnowledgeDoc", back_populates="chunks")
    post_care_instruction = relationship("PostCareInstruction", back_populates="chunks")
    specialty = relationship("Specialty")


class ChatSession(Base):
    __tablename__ = "chat_sessions"

    session_id = Column(Integer, primary_key=True, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id", ondelete="CASCADE"), nullable=False, index=True)
    started_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    ended_at = Column(DateTime, nullable=True)

    messages = relationship("ChatMessage", back_populates="session", cascade="all, delete-orphan")


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    message_id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("chat_sessions.session_id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(20), nullable=False)  # user | assistant
    content = Column(Text, nullable=False)
    source_chunk_ids = Column(JSONBCompat, nullable=False, default=list)
    citations = Column(JSONBCompat, nullable=False, default=list)
    grounded = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    session = relationship("ChatSession", back_populates="messages")


class EscalationCase(Base):
    __tablename__ = "escalation_cases"

    id = Column(Integer, primary_key=True, index=True)
    patient_email = Column(String(120), nullable=False)
    mrn = Column(String(30), nullable=True)
    patient_id = Column(Integer, ForeignKey("patients.id", ondelete="SET NULL"), nullable=True)
    doctor_id = Column(Integer, ForeignKey("doctors.id", ondelete="SET NULL"), nullable=True)
    chat_session_id = Column(Integer, ForeignKey("chat_sessions.session_id", ondelete="SET NULL"), nullable=True)
    trigger_type = Column(String(50), nullable=False)
    risk_level = Column(String(20), default="Medium")  # Low | Medium | High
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
    escalation_keywords = Column(JSONBCompat, nullable=True)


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