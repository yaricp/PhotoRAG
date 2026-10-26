# Group 9: Provider Errors and Model-Config Reliability — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make provider failures explicit, provider-matched, and localized, and make model-config saves take effect immediately in every mode.

**Architecture:** A shared backend classifier (`provider_errors.py`) maps raw provider exceptions to explicit HTTP errors with actionable detail, parameterized by the failing role's provider; both the chat endpoint and the pipeline task tracker use it. `PUT /api/models/{role}` resets the cached registry instance on every successful save (remote included). The frontend surfaces HTTP status via a typed `ApiError` and localizes known provider-error statuses in the chat UI.

**Tech Stack:** Python/FastAPI/pytest (backend), React/TypeScript/vitest/MSW/i18next (frontend).

## Global Constraints

- EN/RU/ES localization for every new user-facing string.
- No changes outside the files listed per task.
- Backend tests run: `cd backend && .venv/bin/pytest <files> -q`.
- Frontend tests run: `cd frontend && npm test -- run <files>`.
- Existing chat error statuses: model-not-found stays HTTP 422; billing becomes explicit 402; auth becomes 401 (was 502); quota stays 429.
- Classification order matters and is fixed: billing → quota → auth → not-found (prevents the reproduced Ollama `RuntimeError('… (HTTP 404) …')` being swallowed by the Google hint).

---

### Task 1: Shared provider-error classifier (backend, 9.1 + 9.1a)

**Files:**
- Create: `backend/src/provider_errors.py`
- Test: `backend/tests/test_provider_errors.py`

**Interfaces:**
- Produces: `classify_provider_error(exc: Exception | str, provider: str | None) -> HTTPException | None`; `_provider_for_role(role: str) -> str | None`; `TASK_ROLE: dict[str, str]`; `enrich_task_error(task_name: str, exc: Exception | str) -> str`.

- [ ] **Step 1: Write the failing tests**

```python
# backend/tests/test_provider_errors.py
from fastapi import HTTPException

from src.provider_errors import classify_provider_error, enrich_task_error


def test_billing_error_maps_to_402_with_actionable_detail():
    raw = (
        "402 RESOURCE_EXHAUSTED. Your prepayment credits are depleted. "
        "Please billing up billing at https://console.cloud.google.com/billing"
    )
    exc = classify_provider_error(raw, "google_genai")
    assert exc is not None
    assert exc.status_code == 402
    assert "billing" in exc.detail.lower() or "top up" in exc.detail.lower()
    assert "free tier" in exc.detail.lower() or "new project" in exc.detail.lower()


def test_openai_quota_maps_to_429():
    exc = classify_provider_error(
        "Error code: 429 - {'error': {'code': 'insufficient_quota'}}", "openai"
    )
    assert exc is not None
    assert exc.status_code == 429


def test_google_not_found_keeps_google_hint():
    exc = classify_provider_error(
        "404 Not Found: The requested resource was not found", "google_genai"
    )
    assert exc is not None
    assert exc.status_code == 422
    assert "gemini" in exc.detail.lower()


def test_ollama_404_gets_ollama_hint_not_google():
    # Reproduced failure: missing nomic-embed-text surfaced the Google hint.
    raw = "RuntimeError: Request failed: Status 404: model 'nomic-embed-text' not found, try pulling it first"
    exc = classify_provider_error(raw, "ollama")
    assert exc is not None
    assert exc.status_code == 422
    assert "ollama pull" in exc.detail.lower()
    assert "gemini" not in exc.detail.lower()


def test_auth_error_maps_to_401():
    exc = classify_provider_error("401 Unauthorized: invalid api key", "openai")
    assert exc is not None
    assert exc.status_code == 401
    assert "models page" in exc.detail.lower()


def test_unknown_error_returns_none():
    assert classify_provider_error("something exploded", "openai") is None


def test_enrich_task_error_appends_provider_guidance():
    raw = "RuntimeError: Request failed: Status 404: model not found"
    with_patch = enrich_task_error.__wrapped__ if hasattr(enrich_task_error, "__wrapped__") else None
    # enrich_task_error reads provider from DB; with no DB the provider is None,
    # guidance still applies via generic path.
    msg = enrich_task_error("final_embedding_task", raw)
    assert "404" in msg
```

Note in Step 1: the last test may be adjusted during implementation to patch `_provider_for_role` — the requirement is: `enrich_task_error` returns original text plus a newline and the classifier's `detail` when the error is recognized, and the original text otherwise.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && .venv/bin/pytest tests/test_provider_errors.py -q`
Expected: FAIL — `ModuleNotFoundError: No module named 'src.provider_errors'`

- [ ] **Step 3: Write the implementation**

```python
# backend/src/provider_errors.py
"""Map provider/model API failures to explicit HTTP errors with actionable detail."""
from __future__ import annotations

from fastapi import HTTPException

BILLING_DETAIL = (
    "The AI provider reports depleted prepayment credits or missing billing. "
    "Top up the prepay balance or enable billing, or create a new API key in a new "
    "Free Tier project (for Google: AI Studio -> Projects -> Create API key)."
)
QUOTA_DETAIL = (
    "AI API rate limit or quota exceeded. Wait a moment and retry, or check your plan's limits."
)
AUTH_DETAIL = (
    "API key is invalid or missing. Check your settings on the Models page."
)
NOT_FOUND_GOOGLE = (
    "Model not found. Check the model name on the Models page - "
    "for Google Gemini use e.g. 'gemini-3.5-flash-lite' or 'gemini-3.6-flash'."
)
NOT_FOUND_GENERIC = (
    "Model not found. Check the model name on the Models page."
)
NOT_FOUND_OLLAMA = (
    "Ollama model is not installed. Run 'ollama pull <model>' "
    "or download it on the Ollama Models page."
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


def _provider_for_role(role: str) -> str | None:
    if not role:
        return None
    from src.config import DB_Settings
    from src.queues.queue_config import read_model_config_from_db

    cfg = read_model_config_from_db(DB_Settings().DATABASE_PATH, role)
    return (cfg or {}).get("model_provider")


def classify_provider_error(exc: Exception | str, provider: str | None) -> HTTPException | None:
    low = str(exc).lower()
    # Order matters: billing before quota before auth before not-found.
    if "prepayment" in low or "billing" in low or "402" in low:
        return HTTPException(status_code=402, detail=BILLING_DETAIL)
    if (
        "insufficient_quota" in low
        or "rate_limit" in low
        or "429" in low
        or "resource has been exhausted" in low
    ):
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


def enrich_task_error(task_name: str, exc: Exception | str) -> str:
    base = str(exc)
    provider = _provider_for_role(TASK_ROLE.get(task_name, ""))
    hint = classify_provider_error(exc, provider)
    if hint is None:
        return base
    return f"{base}\n{hint.detail}"
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && .venv/bin/pytest tests/test_provider_errors.py -q`
Expected: PASS (all)

- [ ] **Step 5: Commit**

```bash
git add backend/src/provider_errors.py backend/tests/test_provider_errors.py
git commit -m "feat: add shared provider-error classifier with role-aware guidance"
```

### Task 2: Chat endpoint uses the classifier (backend, 9.1 + 9.1a)

**Files:**
- Modify: `backend/src/main.py:594-628` (the `except` chain in `chat_with_agent_endpoint`)
- Test: `backend/tests/test_api_chat.py`

**Interfaces:**
- Consumes: `classify_provider_error`, `_provider_for_role` from `src.provider_errors` (Task 1).

- [ ] **Step 1: Write the failing tests** (append to `backend/tests/test_api_chat.py`)

```python
def test_chat_billing_error_returns_402():
    with patch("src.main.agent_app.ainvoke", new_callable=AsyncMock) as mock_ainvoke:
        mock_ainvoke.side_effect = Exception(
            "402 RESOURCE_EXHAUSTED. Your prepayment credits are depleted."
        )
        with patch(
            "src.provider_errors._provider_for_role", return_value="google_genai"
        ):
            response = client.post(
                "/api/chat/", json={"message": "hi", "thread_id": "t1"}
            )
    assert response.status_code == 402
    detail = response.json()["detail"].lower()
    assert "billing" in detail or "top up" in detail


def test_chat_ollama_404_does_not_show_google_hint():
    with patch("src.main.agent_app.ainvoke", new_callable=AsyncMock) as mock_ainvoke:
        mock_ainvoke.side_effect = RuntimeError(
            "Request failed: Status 404: model 'nomic-embed-text' not found"
        )
        with patch(
            "src.provider_errors._provider_for_role", return_value="ollama"
        ):
            response = client.post(
                "/api/chat/", json={"message": "hi", "thread_id": "t2"}
            )
    assert response.status_code == 422
    detail = response.json()["detail"].lower()
    assert "ollama pull" in detail
    assert "gemini" not in detail


def test_chat_auth_error_returns_401():
    with patch("src.main.agent_app.ainvoke", new_callable=AsyncMock) as mock_ainvoke:
        mock_ainvoke.side_effect = Exception("401 Unauthorized: invalid api key")
        with patch(
            "src.provider_errors._provider_for_role", return_value="openai"
        ):
            response = client.post(
                "/api/chat/", json={"message": "hi", "thread_id": "t3"}
            )
    assert response.status_code == 401
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && .venv/bin/pytest tests/test_api_chat.py -q`
Expected: the three new tests FAIL (billing currently raises 500 via bare `raise`; ollama 404 shows the Google hint; auth returns 502)

- [ ] **Step 3: Replace the classification chain in `main.py`**

In `chat_with_agent_endpoint`, keep the corrupted-checkpoint retry as-is; replace the three `elif` branches with:

```python
        else:
            from src.provider_errors import _provider_for_role, classify_provider_error

            classified = classify_provider_error(exc, _provider_for_role("chat"))
            if classified is not None:
                raise classified from exc
            raise
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && .venv/bin/pytest tests/test_api_chat.py tests/test_provider_errors.py -q`
Expected: PASS (all)

- [ ] **Step 5: Commit**

```bash
git add backend/src/main.py backend/tests/test_api_chat.py
git commit -m "feat: classify chat provider errors by role provider (explicit 402/401)"
```

### Task 3: Pipeline task errors carry provider guidance (backend, 9.1b)

**Files:**
- Modify: `backend/src/pipeline_tracker.py:196-198` (the `except Exception` branch of `track_task`)
- Test: `backend/tests/test_provider_errors.py` (append)

**Interfaces:**
- Consumes: `enrich_task_error` from `src.provider_errors` (Task 1).

- [ ] **Step 1: Write the failing test** (append to `backend/tests/test_provider_errors.py`)

```python
from unittest.mock import patch


def test_enrich_task_error_appends_ollama_pull_hint():
    raw = "RuntimeError: Request failed: Status 404: model 'nomic-embed-text' not found"
    with patch(
        "src.provider_errors._provider_for_role", return_value="ollama"
    ):
        msg = enrich_task_error("final_embedding_task", raw)
    assert raw in msg
    assert "ollama pull" in msg.lower()


def test_enrich_task_error_returns_original_for_unknown_error():
    with patch("src.provider_errors._provider_for_role", return_value="openai"):
        msg = enrich_task_error("vision_task", "disk on fire")
    assert msg == "disk on fire"
```

- [ ] **Step 2: Run tests to verify they pass already at unit level**

Run: `cd backend && .venv/bin/pytest tests/test_provider_errors.py -q`
Expected: PASS (unit behavior already exists from Task 1) — the integration into `track_task` is covered in Step 3 and verified by the existing pipeline test suite plus manual reasoning: `enrich_task_error` is a pure function; `track_task` is exercised heavily by other tests.

- [ ] **Step 3: Wire enrichment into `track_task`**

Replace in `pipeline_tracker.py`:

```python
    except Exception as exc:
        _update_task_id(task_id, status="failed", finished_at=datetime.now(timezone.utc), error=str(exc)[:2000])
        raise
```

with:

```python
    except Exception as exc:
        from src.provider_errors import enrich_task_error

        error_text = enrich_task_error(task_name, exc)
        _update_task_id(task_id, status="failed", finished_at=datetime.now(timezone.utc), error=error_text[:2000])
        raise
```

- [ ] **Step 4: Run affected pipeline tests**

Run: `cd backend && .venv/bin/pytest tests/test_provider_errors.py tests/test_pipeline_queue.py tests/test_incoming_pipeline_blank_image.py -q`
Expected: PASS (no regressions)

- [ ] **Step 5: Commit**

```bash
git add backend/src/pipeline_tracker.py backend/tests/test_provider_errors.py
git commit -m "feat: append provider-matched guidance to failed pipeline task errors"
```

### Task 4: Model-config saves take effect immediately (backend, 9.4)

**Files:**
- Modify: `backend/src/main.py:776-807` (`update_model_endpoint`, the `if request.mode == "local":` block)
- Test: `backend/tests/test_main.py` (append)

**Interfaces:**
- Consumes: `registry.reset_model(config_type)` from `src.ai.registry`.

- [ ] **Step 1: Write the failing test** (append to `backend/tests/test_main.py`)

```python
from unittest.mock import patch


def test_remote_model_save_resets_registry_cache():
    update_data = {
        "mode": "remote",
        "model_provider": "openai",
        "model_name": "gpt-4o",
        "url": "https://api.openai.com/v1",
        "api_key": "sk-test",
    }
    with patch("src.ai.registry.registry.reset_model") as mock_reset:
        response = client.put("/api/models/chat", json=update_data)
    assert response.status_code == 200
    mock_reset.assert_called_with("chat")


def test_local_model_save_still_resets_and_warms_up():
    update_data = {"mode": "local", "model_name": "Qwen/Qwen2.5-Coder-3B-Instruct"}
    with (
        patch("src.ai.registry.registry.reset_model") as mock_reset,
        patch("src.main.threading.Thread") as mock_thread,
    ):
        response = client.put("/api/models/chat", json=update_data)
    assert response.status_code == 200
    mock_reset.assert_called_with("chat")
    mock_thread.assert_called_once()
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && .venv/bin/pytest tests/test_main.py::test_remote_model_save_resets_registry_cache -q`
Expected: FAIL — `reset_model` not called (remote mode skips the block entirely)

- [ ]  **Step 3: Fix `update_model_endpoint`**

Replace the `# When switching to local...` block with:

```python
    # Reset the cached instance on every successful save so the new settings
    # apply to the next request in every mode (fix: remote saves used to keep
    # serving the old client until app restart).
    from src.ai.registry import registry as _registry

    _registry.reset_model(config_type)

    if request.mode == "local":
        import threading

        if config_type == "chat":
            threading.Thread(target=_eager_load_chat_model, name="chat-warmup", daemon=True).start()
        elif config_type == "vision":
            from src.queues.vision_queue import warmup_vision_model

            warmup_vision_model()
        elif config_type == "ocr":
            from src.queues.ocr_queue import warmup_ocr_model

            warmup_ocr_model()
        elif config_type == "clip":
            from src.queues.clip_queue import warmup_clip_model

            warmup_clip_model()
        elif config_type == "translator":
            from src.queues.translation_queue import warmup_translation_model

            warmup_translation_model()
        elif config_type == "embedding":
            from src.queues.embedding_queue import warmup_embedding_model

            warmup_embedding_model()
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && .venv/bin/pytest tests/test_main.py -q`
Expected: PASS (all, including the two new tests and the pre-existing `test_models_endpoints`)

- [ ] **Step 5: Commit**

```bash
git add backend/src/main.py backend/tests/test_main.py
git commit -m "fix: reset cached model instance on every model-config save (remote included)"
```

### Task 5: Typed ApiError with HTTP status (frontend, 9.2)

**Files:**
- Modify: `frontend/src/api/client.ts:13-23` (`apiFetch`)
- Test: `frontend/src/api/__tests__/client.test.ts` (append)

**Interfaces:**
- Produces: `export class ApiError extends Error { readonly status: number }` — used by Task 6.

- [ ] **Step 1: Write the failing test** (append to `frontend/src/api/__tests__/client.test.ts`, inside the main `describe`)

```ts
it('apiFetch throws ApiError carrying the HTTP status', async () => {
    server.use(
        http.get('http://localhost:8000/api/photos/', () =>
            HttpResponse.json({ detail: 'quota blown' }, { status: 429 })),
    )
    const { ApiError, getPhotos } = await import('../client')
    await expect(getPhotos()).rejects.toBeInstanceOf(ApiError)
    try {
        await getPhotos()
    } catch (err) {
        expect((err as InstanceType<typeof ApiError>).status).toBe(429)
        expect((err as Error).message).toBe('quota blown')
    }
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npm test -- run src/api/__tests__/client.test.ts`
Expected: FAIL — `ApiError` not exported / not an instance

- [ ] **Step 3: Implement ApiError**

In `client.ts`, before `apiFetch`:

```ts
export class ApiError extends Error {
    readonly status: number
    constructor(status: number, message: string) {
        super(message)
        this.name = 'ApiError'
        this.status = status
    }
}
```

In `apiFetch`, replace the throw:

```ts
    if (!res.ok) {
        let detail: string | undefined
        try { detail = (await res.json()).detail } catch { /* ignore */ }
        throw new ApiError(res.status, detail ?? `API error ${res.status}: ${path}`)
    }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd frontend && npm test -- run src/api/__tests__/client.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add frontend/src/api/client.ts frontend/src/api/__tests__/client.test.ts
git commit -m "feat: surface HTTP status via typed ApiError in api client"
```

### Task 6: Localize known provider-error statuses in chat (frontend, 9.2 + 9.3)

**Files:**
- Modify: `frontend/src/pages/ChatPage.tsx:170-174` (the `catch` in `sendMessage`)
- Modify: `frontend/src/i18n/locales/en.json`, `ru.json`, `es.json` (new `chat.errors.*` keys)
- Test: `frontend/src/pages/__tests__/ChatPage.test.tsx` (append)

**Interfaces:**
- Consumes: `ApiError` from `@/api/client` (Task 5).

- [ ] **Step 1: Add i18n keys**

Under the existing `chat` object in each locale file, add:

```json
"errors": {
    "401": "The API key is invalid or missing. Check it on the Models page.",
    "402": "The provider reports depleted prepayment credits or missing billing. Top up the balance or use a Free Tier project key.",
    "404": "The model was not found. Check the model name on the Models page.",
    "429": "Rate limit or quota exceeded. Please try again later."
}
```

(`ru.json` and `es.json` receive the same keys with translated values.)

- [ ] **Step 2: Write the failing test** (append to `ChatPage.test.tsx`)

```tsx
it('shows a localized message for a 402 provider billing error', async () => {
    server.use(
        http.post('http://localhost:8000/api/chat/', () =>
            HttpResponse.json({ detail: 'raw backend detail' }, { status: 402 })),
    )
    renderPage()
    fireEvent.change(screen.getByPlaceholderText(/ask something/i), {
        target: { value: 'find photos' },
    })
    fireEvent.click(screen.getByRole('button', { name: /send/i }))
    await waitFor(() => expect(screen.getByText(/prepayment/i)).toBeInTheDocument())
    expect(screen.queryByText(/raw backend detail/)).not.toBeInTheDocument()
})
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd frontend && npm test -- run src/pages/__tests__/ChatPage.test.tsx`
Expected: FAIL — raw detail is shown instead of the localized message

- [ ] **Step 4: Implement the localized catch**

In `ChatPage.tsx`, import `ApiError` from `@/api/client`, and replace the catch body:

```ts
} catch (err) {
    let msg: string
    if (err instanceof ApiError && ['401', '402', '404', '429'].includes(String(err.status))) {
        msg = t(`chat.errors.${err.status}`)
    } else {
        msg = err instanceof Error ? err.message : 'Unknown error'
    }
    addMessage({ role: 'assistant', content: `⚠️ ${msg}` })
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd frontend && npm test -- run src/pages/__tests__/ChatPage.test.tsx src/api/__tests__/client.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add frontend/src/pages/ChatPage.tsx frontend/src/i18n/locales/en.json frontend/src/i18n/locales/ru.json frontend/src/i18n/locales/es.json frontend/src/pages/__tests__/ChatPage.test.tsx
git commit -m "feat: localize known provider-error statuses in the chat UI"
```

### Task 7: Full verification and tasks.md bookkeeping

- [ ] **Step 1: Full backend suite**

Run: `cd backend && .venv/bin/pytest -q`
Expected: all pass (heavy-dep test files auto-excluded by conftest)

- [ ] **Step 2: Full frontend suite**

Run: `cd frontend && npm test -- run`
Expected: all pass

- [ ] **Step 3: Type check**

Run: `cd frontend && npx tsc --noEmit`
Expected: no errors

- [ ] **Step 4: Mark tasks complete in the change**

In `openspec/changes/guided-wizard-onboarding/tasks.md`, flip `- [ ]` to `- [x]` for tasks 9.1, 9.1a, 9.1b, 9.2, 9.3, 9.4, 9.5, and commit:

```bash
git add openspec/changes/guided-wizard-onboarding/tasks.md
git commit -m "docs: mark guided-wizard group 9 tasks complete"
```
