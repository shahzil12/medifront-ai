from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from sqlalchemy import or_
from sqlalchemy.orm import Session
from app.adapters.llm_adapter import llm_adapter
from app.models import EHREntry, EscalationCase, KnowledgeDoc, Patient, User

DOSAGE_KEYWORDS = {"double", "increase dose", "change dose", "stop taking", "skip dose", "extra pill", "overdose"}
EMERGENCY_KEYWORDS = {"chest pain", "shortness of breath", "can't breathe", "fainting", "unconscious", "severe bleeding"}
EDUCATIONAL_DISCLAIMER = "Educational post-care guidance only — not a substitute for professional medical diagnosis or emergency care."

def answer_post_care_query(db: Session, current_user: User, message: str, model_name: str = "llama3.2") -> dict:
    query_lower = message.lower()
    patient = db.query(Patient).filter(Patient.user_id == current_user.id).first() if current_user.role == "patient" else None

    # 1. High-Risk Emergency Gate (Checked FIRST)
    if any(kw in query_lower for kw in EMERGENCY_KEYWORDS):
        db.add(EscalationCase(
            patient_email=current_user.email,
            mrn=patient.mrn if patient else None,
            trigger_type="High-Risk Symptom",
            summary=message,
            status="Open",
        ))
        db.commit()
        return {
            "reply": (
                "EMERGENCY ALERT: Your symptoms require immediate medical attention. "
                "Please visit the nearest Emergency Room or call emergency services immediately. Our clinic staff and physician have been alerted."
            ),
            "citations": ["Clinic Emergency Escalation Policy"],
            "disclaimer": EDUCATIONAL_DISCLAIMER,
            "escalated": True,
            "refusal": False,
        }

    # 2. Dosage / Diagnosis Refusal Gate
    if any(kw in query_lower for kw in DOSAGE_KEYWORDS):
        return {
            "reply": (
                "I cannot advise on changing, increasing, or stopping your prescribed medication dosage. "
                "Please follow your doctor's exact prescription or click 'Request Staff Callback'."
            ),
            "citations": ["Clinical Safety Guardrail (FR-PCG-04)"],
            "disclaimer": EDUCATIONAL_DISCLAIMER,
            "escalated": False,
            "refusal": True,
        }

    # 3. Scoped Knowledge Retrieval (Approved & Indexed docs + Current Patient's EHR)
    corpus_texts = []
    corpus_sources = []

    if patient:
        entries = db.query(EHREntry).filter(EHREntry.patient_id == patient.id).all()
        for e in entries:
            corpus_texts.append(
                f"Diagnosis: {e.diagnosis_description} ({e.icd_code}). "
                f"Medication: {e.medication} {e.dosage}, {e.frequency} for {e.duration}. "
                f"Doctor Instructions: {e.instructions}"
            )
            corpus_sources.append(f"Verified EHR ({patient.mrn})")

        docs = db.query(KnowledgeDoc).filter(
            KnowledgeDoc.status == "Indexed",
            KnowledgeDoc.is_approved == True,
            or_(KnowledgeDoc.patient_id == None, KnowledgeDoc.patient_id == patient.id),
        ).all()
    else:
        docs = db.query(KnowledgeDoc).filter(
            KnowledgeDoc.status == "Indexed",
            KnowledgeDoc.is_approved == True,
            KnowledgeDoc.patient_id == None,
        ).all()

    for d in docs:
        corpus_texts.append(f"{d.title}: {d.content}")
        corpus_sources.append(f"Source: {d.title}")

    if not corpus_texts:
        return {
            "reply": "No verified clinical protocols or EHR records are available yet to answer this question.",
            "citations": [],
            "disclaimer": EDUCATIONAL_DISCLAIMER,
            "escalated": False,
            "refusal": False,
        }

    vectorizer = TfidfVectorizer(stop_words="english")
    tfidf_matrix = vectorizer.fit_transform(corpus_texts + [message])
    similarities = cosine_similarity(tfidf_matrix[-1], tfidf_matrix[:-1]).flatten()

    top_indices = similarities.argsort()[::-1][:2]
    retrieved_chunks = []
    citations = []
    for idx in top_indices:
        if similarities[idx] > 0.05:
            retrieved_chunks.append(corpus_texts[idx])
            if corpus_sources[idx] not in citations:
                citations.append(corpus_sources[idx])

    if not retrieved_chunks:
        return {
            "reply": (
                "I could not find verified clinic guidelines or records matching that question. "
                "Please rephrase your post-care question or click 'Request Staff Callback' for assistance from our clinical team."
            ),
            "citations": [],
            "disclaimer": EDUCATIONAL_DISCLAIMER,
            "escalated": False,
            "refusal": False,
        }

    reply_text = llm_adapter.generate_grounded_reply(message, retrieved_chunks, model_name)

    return {
        "reply": reply_text,
        "citations": citations,
        "disclaimer": EDUCATIONAL_DISCLAIMER,
        "escalated": False,
        "refusal": False,
    }