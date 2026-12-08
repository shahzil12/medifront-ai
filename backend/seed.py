from datetime import datetime, timedelta
from passlib.context import CryptContext
from app.adapters.audit_adapter import enqueue_audit
from app.database import Base, SessionLocal, engine
from app.models import Appointment, Doctor, EHREntry, KnowledgeDoc, Patient, PatientVital, User, WorkingHour

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

def run_seed():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()

    if db.query(User).first():
        print("Database already seeded.")
        db.close()
        return

    # 1. Admin User (Rayan's Module)
    admin = User(
        full_name="Rayan Ahmer (Admin)",
        email="admin@medifront.ai",
        phone="+92 300 1112233",
        gender="Male",
        hashed_password=pwd_context.hash("admin123"),
        role="admin",
    )
    db.add(admin)

    # 2. Doctor User (Shahzil's Module)
    doc_user = User(
        full_name="Dr. Sara Ahmed",
        email="dr.sara@medifront.ai",
        phone="+92 300 4445566",
        gender="Female",
        hashed_password=pwd_context.hash("doctor123"),
        role="doctor",
    )
    db.add(doc_user)
    db.flush()

    doctor = Doctor(
        user_id=doc_user.id,
        specialty="Cardiology & General Medicine",
        pmc_license="PMC-88421-P",
        is_verified=True,
    )
    db.add(doctor)
    db.flush()

    # 2b. Medical Staff User
    staff_user = User(
        full_name="Ayesha Khan (Medical Staff)",
        email="staff@medifront.ai",
        phone="+92 300 7778899",
        gender="Female",
        hashed_password=pwd_context.hash("staff123"),
        role="staff",
    )
    db.add(staff_user)

    # 3. Working Hours (Monday=0 to Saturday=5, 09:00 to 17:00)
    for day in range(6):
        db.add(WorkingHour(doctor_id=doctor.id, weekday=day, start_time="09:00", end_time="17:00", slot_minutes=30))

    # 4. Patient User
    pat_user = User(
        full_name="Usman Tariq",
        email="usman@patient.com",
        phone="+92 321 9876543",
        gender="Male",
        hashed_password=pwd_context.hash("patient123"),
        role="patient",
    )
    db.add(pat_user)
    db.flush()

    patient = Patient(
        user_id=pat_user.id,
        mrn="MRN-1001",
        full_name="Usman Tariq",
        blood_group="O+",
        allergies="Penicillin",
    )
    db.add(patient)
    db.flush()

    # 5. Today's Sample Appointment
    today_slot = datetime.now().replace(hour=10, minute=0, second=0, microsecond=0)
    appt = Appointment(
        doctor_id=doctor.id,
        patient_id=patient.id,
        slot_start=today_slot,
        slot_end=today_slot + timedelta(minutes=30),
        channel="Web",
        reason="Blood Pressure & Chest Checkup",
        status="Confirmed",
    )
    db.add(appt)
    db.flush()

    db.add(PatientVital(
        patient_id=patient.id,
        appointment_id=appt.id,
        recorded_by_name="Ayesha Khan (Medical Staff)",
        bp_sys=132,
        bp_dia=86,
        heart_rate=78,
        temp=36.8,
        spo2=98,
        weight=74.0,
        height=175.0,
        notes="Initial intake vitals recorded prior to physician review.",
    ))

    # 6. Initial Verified EHR Entry
    db.add(EHREntry(
        patient_id=patient.id,
        doctor_id=doctor.id,
        appointment_id=appt.id,
        bp_sys=132,
        bp_dia=86,
        heart_rate=78,
        temp=36.8,
        spo2=98,
        weight=74.0,
        height=175.0,
        icd_code="I10",
        diagnosis_description="Essential (primary) hypertension - mild stage",
        medication="Amlodipine",
        dosage="5mg",
        frequency="Once daily after breakfast",
        duration="30 days",
        instructions="Monitor blood pressure every morning, reduce salt intake, and walk 30 minutes daily.",
    ))

    # 7. Clinic RAG Knowledge Base Docs
    db.add_all([
        KnowledgeDoc(
            title="Hypertension Post-Care Protocol",
            category="Cardiology",
            content="Patients prescribed Amlodipine 5mg should take it at the same time each morning. Maintain daily sodium intake below 2000mg. Seek immediate emergency care if chest pain, severe shortness of breath, or dizziness occurs."
        ),
        KnowledgeDoc(
            title="Clinic Hours & Emergency Escalation Policy",
            category="Clinic Policy",
            content="MediFront Clinic operates Monday to Saturday from 09:00 AM to 05:00 PM. For acute chest pain, fainting, or severe allergic reactions, patients must visit the nearest Emergency Room immediately."
        ),
    ])

    db.commit()
    db.close()
    enqueue_audit(
        None,
        "system@medifront.ai",
        "admin",
        "SYSTEM_SEED",
        "Database",
        "Initial demo accounts, EHR, and RAG knowledge protocols seeded.",
    )
    print("Seed completed successfully! Tables created & demo data added.")

if __name__ == "__main__":
    run_seed()