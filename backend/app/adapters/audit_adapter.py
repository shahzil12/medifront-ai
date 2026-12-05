import hashlib
from datetime import datetime
from fastapi import BackgroundTasks
from app.database import SessionLocal
from app.models import AuditLog

def _write_hash_chained_audit(actor_email: str, actor_role: str, action: str, resource: str, details: str):
    """Single-writer post-commit audit writer with SHA-256 hash chaining (NFR-SEC-05)."""
    db = SessionLocal()
    try:
        last_log = db.query(AuditLog).order_by(AuditLog.id.desc()).first()
        prev_hash = last_log.entry_hash if (last_log and last_log.entry_hash) else "0" * 64
        ts = datetime.utcnow()

        raw_payload = f"{prev_hash}|{actor_email}|{actor_role}|{action}|{resource}|{details}|{ts.isoformat()}"
        entry_hash = hashlib.sha256(raw_payload.encode("utf-8")).hexdigest()

        db.add(AuditLog(
            actor_email=actor_email,
            actor_role=actor_role,
            action=action,
            resource=resource,
            details=details,
            prev_hash=prev_hash,
            entry_hash=entry_hash,
            timestamp=ts,
        ))
        db.commit()
    finally:
        db.close()

def enqueue_audit(
    background_tasks: BackgroundTasks | None,
    actor_email: str,
    actor_role: str,
    action: str,
    resource: str,
    details: str = "",
):
    if background_tasks is not None:
        background_tasks.add_task(_write_hash_chained_audit, actor_email, actor_role, action, resource, details)
    else:
        _write_hash_chained_audit(actor_email, actor_role, action, resource, details)