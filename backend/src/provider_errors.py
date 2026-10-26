"""Map provider/model API failures to stable, actionable API errors."""

from __future__ import annotations

import re
from typing import Any

from fastapi import HTTPException
from loguru import logger

BILLING_DETAIL_GOOGLE = (
    "The AI provider reports depleted prepayment credits or missing billing. "
    "Review the project's billing and tier in Google AI Studio. For free-tier use, "
    "choose a project eligible for the Gemini API free tier and verify its model-specific "
    "limits there; otherwise enable billing or add credits."
)
BILLING_DETAIL_GENERIC = (
    "The AI provider reports missing billing or credits. Check its billing settings and account balance."
)
QUOTA_DETAIL = (
    "AI API rate limit or quota exceeded. Retry after the suggested wait, or check your project's model limits."
)
AUTH_DETAIL = "API key is invalid or missing. Check your settings on the Models page."
NOT_FOUND_GOOGLE = (
    "Model not found. Check the model name on the Models page - "
    "for Google Gemini use e.g. 'gemini-3.5-flash-lite' or 'gemini-3.6-flash'."
)
NOT_FOUND_GENERIC = "Model not found. Check the model name on the Models page."
NOT_FOUND_OLLAMA = (
    "Ollama model '{model}' is not installed. Run 'ollama pull {model}' or download it on the Ollama Models page."
)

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


def _model_config_for_role(role: str) -> dict[str, Any] | None:
    if not role:
        return None
    try:
        from src.config import Database_Settings
        from src.queues.queue_config import read_model_config_from_db

        return read_model_config_from_db(Database_Settings().DATABASE_PATH, role)
    except Exception as exc:
        # Error reporting must never replace the model-call failure being reported.
        logger.warning("[provider-errors] Could not read model config for role {} ({})", role, type(exc).__name__)
        return None


def _provider_for_role(role: str) -> str | None:
    """Compatibility helper for callers/tests that only need the provider name."""
    return (_model_config_for_role(role) or {}).get("model_provider")


def _safe_getattr(obj: object, name: str) -> Any:
    try:
        return getattr(obj, name, None)
    except Exception:
        # Optional SDK metadata must not replace the original model-call error.
        return None


def _http_status(exc: Exception | str) -> int | None:
    if isinstance(exc, str):
        return None

    response = _safe_getattr(exc, "response")
    candidates = [
        _safe_getattr(exc, "status_code"),
        _safe_getattr(response, "status_code"),
        _safe_getattr(exc, "code"),
        _safe_getattr(exc, "status"),
    ]
    for candidate in candidates:
        if isinstance(candidate, int) and not isinstance(candidate, bool) and 400 <= candidate <= 599:
            return candidate
        if isinstance(candidate, str):
            match = re.fullmatch(r"\s*(?:HTTP(?: error)?\s*)?([45]\d{2})\s*", candidate, re.IGNORECASE)
            if match:
                return int(match.group(1))
    return None


def _text_status(text: str) -> int | None:
    match = re.search(r"(?<!\d)(401|402|404|429)(?!\d)", text)
    return int(match.group(1)) if match else None


def _api_error(status: int, code: str, message: str, model_name: str | None = None) -> HTTPException:
    detail: dict[str, str] = {"code": code, "message": message}
    if model_name:
        detail["model_name"] = model_name
    return HTTPException(status_code=status, detail=detail)


def _missing_model_name(error_text: str) -> str | None:
    match = re.search(r"\bmodel\s+['\"]([^'\"]+)['\"]\s+not found\b", error_text, re.IGNORECASE)
    return match.group(1) if match else None


def classify_provider_error(
    exc: Exception | str,
    provider: str | None,
    *,
    model_name: str | None = None,
) -> HTTPException | None:
    raw = str(exc)
    low = raw.lower()
    status = _http_status(exc)

    # A structured upstream status wins over incidental words in the message.
    if status is None:
        status = _text_status(raw)

    if status == 402 or (
        status is None and any(marker in low for marker in ("prepayment", "billing", "payment required"))
    ):
        message = BILLING_DETAIL_GOOGLE if provider == "google_genai" else BILLING_DETAIL_GENERIC
        return _api_error(402, "BILLING_REQUIRED", message)
    if status == 429 or (
        status is None
        and any(
            marker in low
            for marker in ("insufficient_quota", "rate_limit", "resource_exhausted", "resource has been exhausted")
        )
    ):
        return _api_error(429, "QUOTA_EXCEEDED", QUOTA_DETAIL)
    if status == 401 or (
        status is None and any(marker in low for marker in ("authentication", "invalid api key", "unauthorized"))
    ):
        return _api_error(401, "INVALID_API_KEY", AUTH_DETAIL)
    if status == 404 or (
        status is None and any(marker in low for marker in ("not_found", "not found", "is not found"))
    ):
        if provider == "ollama":
            model_name = model_name or _missing_model_name(raw)
            safe_model_name = model_name or "<model>"
            return _api_error(
                422,
                "OLLAMA_MODEL_NOT_INSTALLED",
                NOT_FOUND_OLLAMA.format(model=safe_model_name),
                model_name,
            )
        if provider == "google_genai":
            return _api_error(422, "MODEL_NOT_FOUND", NOT_FOUND_GOOGLE)
        return _api_error(422, "MODEL_NOT_FOUND", NOT_FOUND_GENERIC)

    return None


def enrich_task_error(task_name: str, exc: Exception | str, max_len: int | None = None) -> str:
    base = str(exc)
    role = TASK_ROLE.get(task_name, "")
    try:
        config = _model_config_for_role(role)
    except Exception as config_exc:
        # Keep the original error even if a caller replaces the best-effort lookup.
        logger.warning("[provider-errors] Config lookup failed for role {} ({})", role, type(config_exc).__name__)
        config = None

    hint = classify_provider_error(
        exc,
        (config or {}).get("model_provider"),
        model_name=(config or {}).get("model_name"),
    )
    if hint is None:
        return base if max_len is None else base[:max_len]

    suffix = f"\n{hint.detail['message']}"
    if max_len is None:
        return base + suffix
    # Keep the guidance visible: shrink the base error instead of clipping the suffix.
    return base[: max(0, max_len - len(suffix))] + suffix
