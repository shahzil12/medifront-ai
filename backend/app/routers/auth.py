from fastapi import APIRouter, Depends, HTTPException, status
from passlib.context import CryptContext
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session
from app.database import get_db
from app.deps import create_access_token, get_current_user
from app.models import AuditLog, Patient, User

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

@router.post("/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email).first()
    if not user or not pwd_context.verify(payload.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")

    token = create_access_token({"sub": user.email, "role": user.role, "user_id": user.id})

    db.add(AuditLog(
        actor_email=user.email,
        actor_role=user.role,
        action="USER_LOGIN",
        resource="Auth",
        details=f"{user.full_name} logged in.",
    ))
    db.commit()

    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "role": user.role,
        },
    }

@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_patient(payload: RegisterPatientRequest, db: Session = Depends(get_db)):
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

    next_num = 1001 + db.query(Patient).count()
    mrn = f"MRN-{next_num}"

    patient = Patient(
        user_id=user.id,
        mrn=mrn,
        blood_group=payload.blood_group,
        allergies=payload.allergies,
    )
    db.add(patient)
    db.add(AuditLog(
        actor_email=user.email,
        actor_role="patient",
        action="PATIENT_REGISTERED",
        resource=f"Patient:{mrn}",
        details=f"Self-registered patient with {mrn}",
    ))
    db.commit()

    token = create_access_token({"sub": user.email, "role": user.role, "user_id": user.id})
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "role": user.role,
            "mrn": mrn,
        },
    }

@router.get("/me")
def get_me(current_user: User = Depends(get_current_user)):
    return {
        "id": current_user.id,
        "full_name": current_user.full_name,
        "email": current_user.email,
        "role": current_user.role,
        "phone": current_user.phone,
        "gender": current_user.gender,
    }