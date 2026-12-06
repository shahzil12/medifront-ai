import os
import re
import httpx


PREFERRED_OLLAMA_MODELS = ("llama3.2", "qwen2.5", "mistral", "llama3.1", "gemma2")


class LLMAdapter:
    """Free local LLM Adapter (Ollama /api/chat + /api/generate) with empathetic conversational fallback."""

    def __init__(self, base_url: str | None = None, default_model: str | None = None):
        self.base_url = (base_url or os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")).rstrip("/")
        self.default_model = (default_model or os.getenv("OLLAMA_MODEL", "llama3.2")).strip()

    def _resolve_local_ollama_model(self, client: httpx.Client, requested_model: str | None) -> str | None:
        """Check if local Ollama is running via /api/tags and select an installed model."""
        try:
            tags_resp = client.get(f"{self.base_url}/api/tags", timeout=httpx.Timeout(1.0, connect=0.5))
            if tags_resp.status_code != 200:
                return None
            models_data = tags_resp.json().get("models", [])
            installed = [m.get("name", "") for m in models_data if m.get("name")]
            if not installed:
                return None

            candidates = [c for c in [requested_model, self.default_model, *PREFERRED_OLLAMA_MODELS] if c]
            for cand in candidates:
                for name in installed:
                    if name == cand or name.startswith(f"{cand}:"):
                        return name
            return installed[0]
        except Exception:
            return None

    def build_system_prompt(self, citations: list[str] | None = None) -> str:
        return (
            "You are MediFront AI Care Assistant, a helpful, concise, and natural medical portal assistant.\n\n"
            "STRICT RULES:\n"
            "1. Answer ONLY the specific question the user asked in 1 to 4 concise sentences or short bullet points.\n"
            "2. Do NOT include unrelated diagnoses, medications, or clinic policies that the user did not ask about.\n"
            "3. When a patient reports a symptom (such as fever, pain, or wound swelling), prioritize practical self-care, monitoring, and warning-sign steps from Clinic Information rather than only repeating a prescription name.\n"
            "4. Base clinical facts strictly on the provided records and protocols without inventing diagnoses or changing dosages.\n"
            "5. Speak naturally like ChatGPT or Gemini. NEVER write phrases like 'Based on the Verified Patient Clinical Records', 'Approved Clinic Protocols', or 'Source:' in your reply."
        )

    def build_grounded_prompt(
        self,
        question: str,
        verified_chunks: list[str],
        patient_context: list[str] | None = None,
        citations: list[str] | None = None,
    ) -> str:
        patient_block = "\n".join(f"- {item}" for item in (patient_context or []))
        chunk_block = "\n".join(f"- {chunk}" for chunk in verified_chunks)
        context_parts = []
        if patient_block:
            context_parts.append(f"Patient Records:\n{patient_block}")
        if chunk_block:
            context_parts.append(f"Clinic Information:\n{chunk_block}")
        context_str = "\n\n".join(context_parts) or "None"
        return f"{context_str}\n\nUser Question: {question}\nConcise Answer:"

    @staticmethod
    def _clean_chatbot_reply(text: str) -> str:
        cleaned = (text or "").strip()
        cleaned = re.sub(
            r"^(?:based on(?: the information provided in)?(?: the)?\s+)?verified patient clinical records(?: and(?: the)? approved clinic protocols)?[,:\s-]*",
            "",
            cleaned,
            flags=re.IGNORECASE,
        ).strip()
        cleaned = re.sub(r"\n*(?:verified\s+)?sources?\s*:.*$", "", cleaned, flags=re.IGNORECASE | re.DOTALL).strip()
        if cleaned:
            cleaned = cleaned[0].upper() + cleaned[1:] if len(cleaned) > 1 else cleaned.upper()
        return cleaned

    def warmup(self) -> None:
        """Pre-load the local Ollama model into memory at startup so first chat replies are fast."""
        try:
            with httpx.Client(timeout=httpx.Timeout(60.0, connect=2.0)) as client:
                active_model = self._resolve_local_ollama_model(client, None)
                if active_model:
                    client.post(
                        f"{self.base_url}/api/chat",
                        json={
                            "model": active_model,
                            "messages": [{"role": "user", "content": "hi"}],
                            "stream": False,
                            "keep_alive": "30m",
                            "options": {"num_ctx": 1024, "num_predict": 4},
                        },
                    )
        except Exception:
            pass

    def _synthesize_conversational_fallback(
        self,
        question: str,
        verified_chunks: list[str],
        patient_context: list[str] | None = None,
        citations: list[str] | None = None,
    ) -> str:
        """Produce a clear, empathetic, ChatGPT-like structured answer strictly from verified sources."""
        q_lower = (question or "").lower()
        ehr_items = [item for item in (patient_context or []) if item and not item.startswith("Follow-up / Appointment")]
        appt_items = [item for item in (patient_context or []) if item.startswith("Follow-up / Appointment")]

        unique_chunks: list[str] = []
        for ch in verified_chunks:
            clean_ch = (ch or "").strip()
            if clean_ch and clean_ch not in unique_chunks and clean_ch not in ehr_items:
                unique_chunks.append(clean_ch)

        sections: list[str] = []

        # Tailor opening naturally to the patient's question
        if any(w in q_lower for w in ("dinner", "breakfast", "night", "morning", "when", "time", "tablet", "pill", "medicine", "medication", "dose")):
            sections.append("Here is what your verified prescription and post-care records show:")
        elif any(w in q_lower for w in ("diagnosis", "condition", "wrong", "icd", "chart", "record")):
            sections.append("Here is a summary from your physician-verified medical record:")
        elif any(w in q_lower for w in ("follow-up", "followup", "follow up", "appointment", "visit")):
            sections.append("Here are your scheduled visit details from your clinic record:")
        elif any(w in q_lower for w in ("food", "foods", "eat", "diet", "limit", "avoid", "salt", "sodium")):
            sections.append("Here is the dietary and lifestyle guidance from your doctor's instructions and clinic protocols:")
        else:
            sections.append("Here is what your verified clinic records and approved care guidelines state:")

        bullets: list[str] = []
        for item in ehr_items:
            # Format structured EHR entry cleanly into readable clinical bullets (preserve dots inside ICD codes like J06.9)
            diag_m = re.search(r"Diagnosis:\s*(.+?)\.\s+Medication:", item)
            med_m = re.search(r"Medication:\s*(.+?)\.\s+Doctor Instructions:", item)
            instr_m = re.search(r"Doctor Instructions:\s*(.*)$", item)
            if diag_m or med_m or instr_m:
                if diag_m and diag_m.group(1).strip():
                    bullets.append(f"• Diagnosis: {diag_m.group(1).strip()}")
                if med_m and med_m.group(1).strip() and not med_m.group(1).strip().lower().startswith("none"):
                    med_val = re.sub(r"\s+", " ", med_m.group(1)).strip(" ,.")
                    if med_val:
                        bullets.append(f"• Prescribed Medication: {med_val}")
                if instr_m and instr_m.group(1).strip():
                    bullets.append(f"• Doctor's Instructions: {instr_m.group(1).strip()}")
            else:
                bullets.append(f"• {item}")

        for appt in appt_items:
            bullets.append(f"• {appt}")

        for chunk in unique_chunks:
            # Avoid repeating identical wording already captured in EHR instructions
            if not any(chunk.lower() in b.lower() for b in bullets):
                bullets.append(f"• {chunk}")

        if bullets:
            sections.append("\n".join(bullets))

        if any(w in q_lower for w in ("dinner", "night", "evening")) and any("breakfast" in b.lower() or "morning" in b.lower() for b in bullets):
            sections.append(
                "Your prescription specifies taking your medication after breakfast / in the morning rather than after dinner. "
                "Please follow your doctor's schedule or contact the clinic if you would like to change the timing."
            )

        return "\n\n".join(sections)

    def generate_grounded_reply(
        self,
        question: str,
        verified_chunks: list[str],
        model_name: str | None = None,
        patient_context: list[str] | None = None,
        citations: list[str] | None = None,
    ) -> str:
        user_prompt = self.build_grounded_prompt(
            question=question,
            verified_chunks=verified_chunks,
            patient_context=patient_context,
            citations=citations,
        )

        try:
            timeout = httpx.Timeout(120.0, connect=2.0)
            with httpx.Client(timeout=timeout) as client:
                active_model = self._resolve_local_ollama_model(client, model_name)
                if active_model:
                    # Prefer /api/chat for natural conversational formatting
                    chat_resp = client.post(
                        f"{self.base_url}/api/chat",
                        json={
                            "model": active_model,
                            "messages": [
                                {"role": "system", "content": self.build_system_prompt(citations)},
                                {"role": "user", "content": user_prompt},
                            ],
                            "stream": False,
                            "keep_alive": "30m",
                            "options": {"temperature": 0.2, "num_ctx": 1536, "num_predict": 170},
                        },
                    )
                    if chat_resp.status_code == 200:
                        msg_text = self._clean_chatbot_reply(
                            chat_resp.json().get("message", {}).get("content", "")
                        )
                        if msg_text:
                            return msg_text

                    gen_resp = client.post(
                        f"{self.base_url}/api/generate",
                        json={
                            "model": active_model,
                            "prompt": user_prompt,
                            "stream": False,
                            "keep_alive": "30m",
                            "options": {"temperature": 0.2, "num_ctx": 1536, "num_predict": 170},
                        },
                    )
                    if gen_resp.status_code == 200:
                        text = self._clean_chatbot_reply(
                            gen_resp.json().get("response", "")
                        )
                        if text:
                            return text
        except Exception:
            pass

        return self._synthesize_conversational_fallback(
            question=question,
            verified_chunks=verified_chunks,
            patient_context=patient_context,
            citations=citations,
        )


llm_adapter = LLMAdapter()
