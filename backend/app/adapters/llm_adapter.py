import httpx

class LLMAdapter:
    """Pluggable LLM Provider Adapter: Supports local Ollama or deterministic grounded fallback."""

    def __init__(self, base_url: str = "http://localhost:11434", default_model: str = "llama3.2"):
        self.base_url = base_url
        self.default_model = default_model

    def generate_grounded_reply(self, question: str, verified_chunks: list[str], model_name: str | None = None) -> str:
        context_block = "\n".join(f"- {chunk}" for chunk in verified_chunks)
        prompt = (
            "You are MediFront AI Post-Care Guide. Answer ONLY using the verified clinical context below. "
            "Never invent medical advice or alter medication dosages.\n\n"
            f"Verified Context:\n{context_block}\n\n"
            f"Patient Question: {question}\nAnswer:"
        )

        try:
            with httpx.Client(timeout=15.0) as client:
                resp = client.post(
                    f"{self.base_url}/api/generate",
                    json={"model": model_name or self.default_model, "prompt": prompt, "stream": False},
                )
                if resp.status_code == 200:
                    text = resp.json().get("response", "").strip()
                    if text:
                        return text
        except Exception:
            pass

        # Deterministic grounded fallback when local LLM daemon is offline
        return f"Based on your verified clinical records and clinic guidelines: {' '.join(verified_chunks)}"

llm_adapter = LLMAdapter()