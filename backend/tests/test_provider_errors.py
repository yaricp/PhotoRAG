from unittest.mock import patch

from src.provider_errors import _provider_for_role, classify_provider_error, enrich_task_error


def test_billing_error_maps_to_402_with_actionable_detail():
    raw = (
        "402 RESOURCE_EXHAUSTED. Your prepayment credits are depleted. "
        "Please billing up billing at https://console.cloud.google.com/billing"
    )
    exc = classify_provider_error(raw, "google_genai")
    assert exc is not None
    assert exc.status_code == 402
    assert exc.detail["code"] == "BILLING_REQUIRED"
    assert "billing" in exc.detail["message"].lower() or "top up" in exc.detail["message"].lower()
    assert "free tier" in exc.detail["message"].lower()
    assert "eligible for the gemini api free tier" in exc.detail["message"].lower()
    assert "new project" not in exc.detail["message"].lower()


def test_google_client_error_shape_uses_numeric_status_and_resource_code():
    class GoogleClientError(Exception):
        code = 402
        status = "RESOURCE_EXHAUSTED"

    exc = classify_provider_error(
        GoogleClientError("Your prepayment credits are depleted."),
        "google_genai",
    )
    assert exc is not None
    assert exc.status_code == 402
    assert exc.detail["code"] == "BILLING_REQUIRED"


def test_structured_quota_status_is_not_promoted_by_billing_text():
    class UpstreamError(Exception):
        status_code = 429

    exc = classify_provider_error(UpstreamError("See the billing page for plan information"), "google_genai")
    assert exc is not None
    assert exc.status_code == 429
    assert exc.detail["code"] == "QUOTA_EXCEEDED"


def test_openai_quota_maps_to_429():
    exc = classify_provider_error("Error code: 429 - {'error': {'code': 'insufficient_quota'}}", "openai")
    assert exc is not None
    assert exc.status_code == 429
    assert exc.detail["code"] == "QUOTA_EXCEEDED"


def test_google_not_found_keeps_google_hint():
    exc = classify_provider_error("404 Not Found: The requested resource was not found", "google_genai")
    assert exc is not None
    assert exc.status_code == 422
    assert exc.detail["code"] == "MODEL_NOT_FOUND"
    assert "gemini" in exc.detail["message"].lower()


def test_ollama_404_gets_ollama_hint_not_google():
    # Reproduced failure: missing nomic-embed-text surfaced the Google hint.
    raw = "RuntimeError: Request failed: Status 404: model 'nomic-embed-text' not found, try pulling it first"
    exc = classify_provider_error(raw, "ollama", model_name="nomic-embed-text")
    assert exc is not None
    assert exc.status_code == 422
    assert exc.detail["code"] == "OLLAMA_MODEL_NOT_INSTALLED"
    assert exc.detail["model_name"] == "nomic-embed-text"
    assert "ollama pull nomic-embed-text" in exc.detail["message"].lower()
    assert "gemini" not in exc.detail["message"].lower()


def test_auth_error_maps_to_401():
    exc = classify_provider_error("401 Unauthorized: invalid api key", "openai")
    assert exc is not None
    assert exc.status_code == 401
    assert exc.detail["code"] == "INVALID_API_KEY"
    assert "models page" in exc.detail["message"].lower()


def test_unknown_error_returns_none():
    assert classify_provider_error("something exploded", "openai") is None


def test_structured_http_status_takes_precedence_over_incidental_words():
    class UpstreamError(Exception):
        status_code = 401

    exc = classify_provider_error(UpstreamError("billing endpoint returned a response"), "openai")
    assert exc is not None
    assert exc.status_code == 401
    assert exc.detail["code"] == "INVALID_API_KEY"


def test_broken_status_property_does_not_mask_other_status_fields():
    class UpstreamError(Exception):
        @property
        def status_code(self):
            raise RuntimeError("status unavailable")

        code = 429

    exc = classify_provider_error(UpstreamError("provider failed"), "openai")
    assert exc is not None
    assert exc.status_code == 429
    assert exc.detail["code"] == "QUOTA_EXCEEDED"


def test_text_status_requires_numeric_boundary():
    assert classify_provider_error("request id 1402 failed", "openai") is None


def test_provider_config_lookup_failure_does_not_mask_task_error():
    raw = "401 Unauthorized: invalid api key"
    with patch("src.provider_errors._model_config_for_role", side_effect=RuntimeError("database unavailable")):
        msg = enrich_task_error("final_embedding_task", raw)
    assert raw in msg
    assert "invalid or missing" in msg.lower()


def test_provider_for_role_gracefully_returns_none_without_db():
    assert _provider_for_role("") is None
    with patch("src.queues.queue_config.read_model_config_from_db", return_value=None):
        assert _provider_for_role("embedding") is None
    with patch(
        "src.queues.queue_config.read_model_config_from_db",
        return_value={"model_provider": "ollama"},
    ):
        assert _provider_for_role("embedding") == "ollama"


def test_enrich_task_error_appends_provider_guidance():
    raw = "RuntimeError: Request failed: Status 404: model not found"
    # enrich_task_error reads provider from DB; with no DB the provider is None,
    # guidance still applies via generic path.
    with patch("src.provider_errors._model_config_for_role", return_value=None):
        msg = enrich_task_error("final_embedding_task", raw)
    assert msg == raw + "\nModel not found. Check the model name on the Models page."


def test_enrich_task_error_keeps_unrecognized_error_unchanged():
    raw = "something exploded"
    with patch("src.provider_errors._model_config_for_role", return_value=None):
        msg = enrich_task_error("final_embedding_task", raw)
    assert msg == raw


def test_enrich_task_error_appends_ollama_pull_hint():
    raw = "RuntimeError: Request failed: Status 404: model 'nomic-embed-text' not found"
    with patch(
        "src.provider_errors._model_config_for_role",
        return_value={"model_provider": "ollama", "model_name": "nomic-embed-text"},
    ):
        msg = enrich_task_error("final_embedding_task", raw)
    assert raw in msg
    assert "ollama pull" in msg.lower()


def test_enrich_task_error_returns_original_for_unknown_error():
    with patch("src.provider_errors._model_config_for_role", return_value={"model_provider": "openai"}):
        msg = enrich_task_error("vision_task", "disk on fire")
    assert msg == "disk on fire"


def test_enrich_task_error_keeps_guidance_visible_when_truncated():
    raw = "401 Unauthorized: invalid api key " + "x" * 2100
    with patch("src.provider_errors._model_config_for_role", return_value=None):
        msg = enrich_task_error("final_embedding_task", raw, max_len=2000)
    assert len(msg) <= 2000
    assert msg.endswith("API key is invalid or missing. Check your settings on the Models page.")
