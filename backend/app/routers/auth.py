import os
import re
import uuid
import base64
from pathlib import Path
from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile, status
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


def validate_strong_password(password: str) -> None:
    """Enforce at least 8 chars, 1 uppercase, 1 lowercase, 1 digit, and 1 special symbol."""
    errors = []
    if len(password or "") < 8:
        errors.append("at least 8 characters")
    if not any(c.isupper() for c in password):
        errors.append("1 uppercase letter (A-Z)")
    if not any(c.islower() for c in password):
        errors.append("1 lowercase letter (a-z)")
    if not any(c.isdigit() for c in password):
        errors.append("1 number (0-9)")
    if not re.search(r"[^A-Za-z0-9]", password):
        errors.append("1 special symbol (e.g. !@#$%)")
    if errors:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Password must include {', '.join(errors)}.",
        )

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


class ProfileUpdateRequest(BaseModel):
    full_name: str | None = None
    phone: str | None = None
    gender: str | None = None
    blood_group: str | None = None
    allergies: str | None = None
    specialty: str | None = None
    pmc_license: str | None = None


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


def _build_user_payload(user: User) -> dict:
    payload = {
        "id": user.id,
        "full_name": user.full_name,
        "email": user.email,
        "role": user.role,
        "phone": user.phone,
        "gender": user.gender,
        "avatar_url": user.avatar_url,
        "is_active": user.is_active,
    }
    if user.patient_profile:
        payload["patient_id"] = user.patient_profile.id
        payload["mrn"] = user.patient_profile.mrn
        payload["blood_group"] = user.patient_profile.blood_group
        payload["allergies"] = user.patient_profile.allergies
    if user.doctor_profile:
        payload["doctor_id"] = user.doctor_profile.id
        payload["specialty"] = user.doctor_profile.specialty
        payload["pmc_license"] = user.doctor_profile.pmc_license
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
    validate_strong_password(payload.password)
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


@router.get("/profile")
def get_profile(current_user: User = Depends(get_current_user)):
    return _build_user_payload(current_user)


@router.patch("/profile")
def update_profile(
    payload: ProfileUpdateRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.full_name is not None and payload.full_name.strip():
        current_user.full_name = payload.full_name.strip()
        if current_user.patient_profile:
            current_user.patient_profile.full_name = current_user.full_name
    if payload.phone is not None:
        current_user.phone = payload.phone.strip() or None
    if payload.gender is not None:
        current_user.gender = payload.gender.strip() or None

    if current_user.patient_profile:
        if payload.blood_group is not None:
            current_user.patient_profile.blood_group = payload.blood_group.strip() or None
        if payload.allergies is not None:
            current_user.patient_profile.allergies = payload.allergies.strip() or None

    if current_user.doctor_profile:
        if payload.specialty is not None and payload.specialty.strip():
            current_user.doctor_profile.specialty = payload.specialty.strip()
        if payload.pmc_license is not None and payload.pmc_license.strip():
            current_user.doctor_profile.pmc_license = payload.pmc_license.strip()

    db.commit()
    db.refresh(current_user)

    resource = f"Patient:{current_user.patient_profile.mrn}" if current_user.patient_profile else f"User:{current_user.id}"
    enqueue_audit(
        background_tasks,
        current_user.email,
        current_user.role,
        "PROFILE_UPDATED",
        resource,
        f"Updated profile details for {current_user.full_name}.",
    )
    return _build_user_payload(current_user)


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not pwd_context.verify(payload.current_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from your current password.",
        )
    validate_strong_password(payload.new_password)
    current_user.hashed_password = pwd_context.hash(payload.new_password)
    db.commit()

    enqueue_audit(
        background_tasks,
        current_user.email,
        current_user.role,
        "PASSWORD_CHANGED",
        f"User:{current_user.id}",
        f"{current_user.full_name} changed their account password.",
    )
    return {"message": "Password updated successfully."}


ALLOWED_AVATAR_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
MAX_AVATAR_BYTES = 5 * 1024 * 1024


@router.post("/profile/avatar")
async def upload_profile_avatar(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_AVATAR_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid image format. Please upload a .jpg, .png, or .webp image.",
        )
    content = await file.read()
    if not content:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded image file is empty.")
    if len(content) > MAX_AVATAR_BYTES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Image size must be 5 MB or smaller.")

    mime = (file.content_type or "").lower()
    if mime not in {"image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"}:
        mime = "image/jpeg" if ext in {".jpg", ".jpeg"} else f"image/{ext.lstrip('.') or 'jpeg'}"

    b64_data = base64.b64encode(content).decode("utf-8")
    filename = f"user_{current_user.id}_{uuid.uuid4().hex[:10]}{ext or '.jpg'}"
    current_user.avatar_url = f"data:{mime};base64,{b64_data}"
    db.commit()
    db.refresh(current_user)

    enqueue_audit(
        background_tasks,
        current_user.email,
        current_user.role,
        "AVATAR_UPDATED",
        f"User:{current_user.id}",
        f"Uploaded new profile photo ({filename}).",
    )
    return _build_user_payload(current_user)