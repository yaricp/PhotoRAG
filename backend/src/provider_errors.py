"""Map provider/model API failures to explicit HTTP errors with actionable detail."""

from __future__ import annotations

from fastapi import HTTPException

BILLING_DETAIL = (
    "The AI provider reports depleted prepayment credits or missing billing. "
    "Review the project's billing and tier in Google AI Studio. For free-tier use, "
    "choose a project eligible for the Gemini API free tier and verify its model-specific "
    "limits there; otherwise enable billing or add credits."
)
QUOTA_DETAIL = "AI API rate limit or quota exceeded. Retry after the suggested wait, or check your project's model limits."
AUTH_DETAIL = "API key is invalid or missing. Check your settings on the Models page."
NOT_FOUND_GOOGLE = (
    "Model not found. Check the model name on the Models page - "
    "for Google Gemini use e.g. 'gemini-3.5-flash-lite' or 'gemini-3.6-flash'."
)
NOT_FOUND_GENERIC = "Model not found. Check the model name on the Models page."
NOT_FOUND_OLLAMA = "Ollama model is not installed. Run 'ollama pull <model>' or download it on the Ollama Models page."

TASK_ROLE = {
    "vision_task": "vision",
    "is_this_document_task": "vision",
    "ocr_task": "ocr",
    "auto_tag_clip_task": "clip",
    "categorize_photo_task": "clip",
    "translate_description_task": "translator",
    "final_embedding_task": "embedding",
    "embedding_document_text_task": "embedding",
}


def _provider_for_role(role: str) -> str | None:
    if not role:
        return None
    from src.config import Database_Settings
    from src.queues.queue_config import read_model_config_from_db

    cfg = read_model_config_from_db(Database_Settings().DATABASE_PATH, role)
    return (cfg or {}).get("model_provider")


def classify_provider_error(exc: Exception | str, provider: str | None) -> HTTPException | None:
    low = str(exc).lower()
    # Order matters: billing before quota before auth before not-found.
    if "prepayment" in low or "billing" in low or "402" in low:
        return HTTPException(status_code=402, detail=BILLING_DETAIL)
    if "insufficient_quota" in low or "rate_limit" in low or "429" in low or "resource has been exhausted" in low:
        return HTTPException(status_code=429, detail=QUOTA_DETAIL)
    if "401" in low or "authentication" in low or "invalid api key" in low or "unauthorized" in low:
        return HTTPException(status_code=401, detail=AUTH_DETAIL)
    if "not_found" in low or "404" in low or "is not found" in low:
        if provider == "ollama":
            detail = NOT_FOUND_OLLAMA
        elif provider == "google_genai":
            detail = NOT_FOUND_GOOGLE
        else:
            detail = NOT_FOUND_GENERIC
        return HTTPException(status_code=422, detail=detail)
    return None


def enrich_task_error(task_name: str, exc: Exception | str, max_len: int | None = None) -> str:
    base = str(exc)
    provider = _provider_for_role(TASK_ROLE.get(task_name, ""))
    hint = classify_provider_error(exc, provider)
    if hint is None:
        return base if max_len is None else base[:max_len]
    suffix = f"\n{hint.detail}"
    if max_len is None:
        return base + suffix
    # Keep the guidance visible: shrink the base error instead of clipping the suffix.
    return base[: max(0, max_len - len(suffix))] + suffix
