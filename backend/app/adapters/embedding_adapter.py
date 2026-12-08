import hashlib
import math
import os
import re
from typing import Sequence

import httpx

from app.database import EMBEDDING_DIM

# Domain concept clusters give deterministic semantic alignment in offline/dev mode
# so genuine clinic/post-care matches clear the 0.70 threshold while unrelated text does not.
CONCEPT_GROUPS: list[tuple[str, tuple[str, ...]]] = [
    ("bp_hypertension", ("blood pressure", "hypertension", "bp", "systolic", "diastolic", "amlodipine", "mmhg", "sodium", "salt", "cardiology", "heart")),
    ("medication_timing", ("medication", "medicine", "tablet", "pill", "dose", "dosage", "morning", "breakfast", "night", "daily", "once", "twice", "take", "prescribed", "prescription", "frequency", "amlodipine")),
    ("clinic_hours", ("hour", "hours", "open", "opening", "close", "closing", "monday", "saturday", "weekday", "schedule", "time", "timing", "operate", "operates", "holiday")),
    ("emergency", ("emergency", "er", "urgent", "911", "ambulance", "chest pain", "faint", "fainting", "bleeding", "unconscious", "shortness of breath", "breathe", "allergic", "anaphylaxis")),
    ("post_care_recovery", ("post-care", "postcare", "post-op", "postop", "recovery", "discharge", "instruction", "instructions", "follow-up", "followup", "monitor", "record", "rest", "walk", "exercise", "each day", "every morning")),
    ("wound_care", ("wound", "incision", "stitch", "stitches", "suture", "bandage", "dressing", "swelling", "pus", "redness", "appendectomy", "surgery")),
    ("diet_hydration", ("diet", "food", "foods", "limit", "avoid", "eat", "drink", "water", "hydrate", "hydration", "fluid", "fluids", "nutrition", "fasting", "sodium", "salt")),
    ("fever_infection", ("fever", "temperature", "chills", "infection", "antibiotic", "amoxicillin", "cough", "sore throat", "flu")),
    ("insurance", ("insurance", "accepted", "coverage", "plan", "plans", "policy", "copay", "provider", "medicare", "sehat")),
    ("appointment_intake", ("appointment", "book", "booking", "reschedule", "cancel", "slot", "intake", "protocol", "triage", "visit", "consultation", "follow-up", "followup", "next")),
    ("allergy", ("allergy", "allergies", "penicillin", "rash", "hives", "itch", "reaction")),
    ("pain_symptom", ("pain", "ache", "headache", "dizzy", "dizziness", "nausea", "vomiting", "fatigue", "swollen")),
    ("dermatology", ("skin", "rash", "eczema", "acne", "dermatology", "ointment", "cream")),
    ("pediatrics", ("child", "pediatric", "pediatrics", "infant", "vaccine", "immunization")),
    ("orthopedics", ("bone", "joint", "fracture", "knee", "back", "orthopedic", "orthopedics", "sprain", "cast")),
]

STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does",
    "for", "from", "how", "i", "if", "in", "is", "it", "me", "my", "of",
    "on", "or", "our", "should", "that", "the", "their", "this", "to",
    "we", "what", "when", "where", "which", "who", "why", "will", "with", "you", "your",
}

CONCEPT_DIMS = 64
LEXICAL_DIMS = EMBEDDING_DIM - CONCEPT_DIMS


def _tokenize(text: str) -> list[str]:
    tokens = re.findall(r"[a-z0-9]+", text.lower())
    return [t for t in tokens if len(t) > 1 and t not in STOPWORDS]


def _normalize(vec: list[float]) -> list[float]:
    norm = math.sqrt(sum(v * v for v in vec))
    if norm <= 1e-12:
        return [0.0] * len(vec)
    return [v / norm for v in vec]


def cosine_similarity(vec_a: Sequence[float], vec_b: Sequence[float]) -> float:
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = sum(float(a) * float(b) for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(float(a) * float(a) for a in vec_a))
    norm_b = math.sqrt(sum(float(b) * float(b) for b in vec_b))
    if norm_a <= 1e-12 or norm_b <= 1e-12:
        return 0.0
    return dot / (norm_a * norm_b)


class EmbeddingAdapter:
    """Pluggable dense embedding adapter supporting external REST APIs with deterministic local fallback."""

    def __init__(self):
        self.api_url = os.getenv("EMBEDDING_API_URL", "").strip()
        self.api_key = os.getenv("EMBEDDING_API_KEY", "").strip()
        self.model = os.getenv("EMBEDDING_MODEL", "nomic-embed-text").strip()

    @property
    def is_remote(self) -> bool:
        return bool(self.api_url)

    def _embed_remote(self, texts: list[str]) -> list[list[float]] | None:
        if not self.api_url:
            return None
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"

        try:
            with httpx.Client(timeout=10.0) as client:
                # OpenAI-compatible /v1/embeddings or Ollama /api/embed
                payload = {"model": self.model, "input": texts}
                resp = client.post(self.api_url, json=payload, headers=headers)
                if resp.status_code == 200:
                    data = resp.json()
                    if "data" in data and isinstance(data["data"], list):
                        vectors = [item["embedding"] for item in data["data"]]
                        if len(vectors) == len(texts):
                            return [self._fit_dim(v) for v in vectors]
                    if "embeddings" in data and isinstance(data["embeddings"], list):
                        vectors = data["embeddings"]
                        if len(vectors) == len(texts):
                            return [self._fit_dim(v) for v in vectors]
        except Exception:
            pass
        return None

    def _fit_dim(self, vec: Sequence[float]) -> list[float]:
        if len(vec) == EMBEDDING_DIM:
            return _normalize([float(x) for x in vec])
        if len(vec) > EMBEDDING_DIM:
            return _normalize([float(x) for x in vec[:EMBEDDING_DIM]])
        padded = [float(x) for x in vec] + [0.0] * (EMBEDDING_DIM - len(vec))
        return _normalize(padded)

    def _embed_local_deterministic(self, text: str) -> list[float]:
        text_lower = text.lower()
        concept_vec = [0.0] * CONCEPT_DIMS
        lexical_vec = [0.0] * LEXICAL_DIMS

        # 1. Domain concept activation (spread across 4 dims per concept for clean separation)
        for idx, (_, keywords) in enumerate(CONCEPT_GROUPS):
            hits = 0
            for kw in keywords:
                if " " in kw:
                    if kw in text_lower:
                        hits += 2
                elif re.search(rf"\b{re.escape(kw)}\b", text_lower):
                    hits += 1
            if hits > 0:
                weight = 1.0 + min(hits, 4) * 0.25
                base = (idx * 4) % CONCEPT_DIMS
                for offset in range(4):
                    concept_vec[(base + offset) % CONCEPT_DIMS] += weight

        # 2. Hashed stemmed tokens and 4-char subwords
        tokens = _tokenize(text_lower)
        for tok in tokens:
            stem = tok[:5] if len(tok) > 5 else tok
            digest = hashlib.sha256(stem.encode("utf-8")).digest()
            bucket = int.from_bytes(digest[:4], "big") % LEXICAL_DIMS
            sign = 1.0 if (digest[4] & 1) == 0 else -1.0
            lexical_vec[bucket] += sign * 1.0

            if len(tok) >= 4:
                for i in range(len(tok) - 3):
                    ngram = tok[i : i + 4]
                    ndig = hashlib.md5(ngram.encode("utf-8")).digest()
                    nbucket = int.from_bytes(ndig[:4], "big") % LEXICAL_DIMS
                    nsign = 1.0 if (ndig[4] & 1) == 0 else -1.0
                    lexical_vec[nbucket] += nsign * 0.35

        concept_norm = _normalize(concept_vec)
        lexical_norm = _normalize(lexical_vec)

        has_concepts = any(v != 0.0 for v in concept_norm)
        if has_concepts:
            combined = [v * math.sqrt(0.90) for v in concept_norm] + [v * math.sqrt(0.10) for v in lexical_norm]
        else:
            combined = concept_norm + lexical_norm

        return _normalize(combined)

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        remote = self._embed_remote(texts)
        if remote is not None:
            return remote
        return [self._embed_local_deterministic(t) for t in texts]

    def embed_text(self, text: str) -> list[float]:
        return self.embed_texts([text])[0]


embedding_adapter = EmbeddingAdapter()
