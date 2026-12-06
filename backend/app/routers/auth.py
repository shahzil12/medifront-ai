from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from passlib.context import CryptContext
from pydantic import BaseModel, EmailStr
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.adapters.audit_adapter import enqueue_audit
from app.database import get_db
from app.deps import create_access_token, get_current_user
from app.models import Patient, User

router = APIRouter(prefix="/api/v1/auth", tags=["Authentication"])
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class RegisterPatientRequest(BaseModel):
    full_name: str
    email: EmailStr
    password: str
    phone: str | None = None
    gender: str | None = None
    blood_group: str | None = None
    allergies: str | None = None


def _build_user_payload(user: User) -> dict:
    payload = {
        "id": user.id,
        "full_name": user.full_name,
        "email": user.email,
        "role": user.role,
        "phone": user.phone,
        "gender": user.gender,
        "is_active": user.is_active,
    }
    if user.patient_profile:
        payload["patient_id"] = user.patient_profile.id
        payload["mrn"] = user.patient_profile.mrn
    if user.doctor_profile:
        payload["doctor_id"] = user.doctor_profile.id
    return payload


@router.post("/login")
def login(payload: LoginRequest, background_tasks: BackgroundTasks, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email).first()
    if not user or not pwd_context.verify(payload.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is deactivated. Contact clinic administrator.")

    token = create_access_token({"sub": user.email, "role": user.role, "user_id": user.id})
    enqueue_audit(background_tasks, user.email, user.role, "USER_LOGIN", "Auth", f"{user.full_name} logged in.")

    return {
        "access_token": token,
        "token_type": "bearer",
        "user": _build_user_payload(user),
    }

@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_patient(payload: RegisterPatientRequest, background_tasks: BackgroundTasks, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    user = User(
        full_name=payload.full_name,
        email=payload.email,
        phone=payload.phone,
        gender=payload.gender,
        hashed_password=pwd_context.hash(payload.password),
        role="patient",
    )
    db.add(user)
    db.flush()

    max_patient_id = db.query(func.max(Patient.id)).scalar() or 0
    mrn = f"MRN-{1001 + max_patient_id}"

    patient = Patient(
        user_id=user.id,
        mrn=mrn,
        full_name=payload.full_name,
        blood_group=payload.blood_group,
        allergies=payload.allergies,
    )
    db.add(patient)
    db.commit()
    db.refresh(user)

    enqueue_audit(background_tasks, user.email, "patient", "PATIENT_REGISTERED", f"Patient:{mrn}", f"Self-registered patient with {mrn}")

    token = create_access_token({"sub": user.email, "role": user.role, "user_id": user.id})
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": _build_user_payload(user),
    }

@router.get("/me")
def get_me(current_user: User = Depends(get_current_user)):
    return _build_user_payload(current_user)