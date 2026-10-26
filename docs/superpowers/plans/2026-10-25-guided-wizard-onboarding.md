# Guided Wizard Onboarding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the full `guided-wizard-onboarding` OpenSpec change while preserving the existing setup behavior and making the first successful photo-processing outcome understandable to new users.

**Architecture:** Keep preset and recommendation logic data-driven and pure; let Electron main provide hardware, folder-dialog, key-validation, and pre-backend persistence capabilities via typed preload IPC. Consume staged scans during backend lifespan. After setup, run one persisted onboarding controller that previews processing, reveals the Gallery, and presents a replayable product tour.

**Tech Stack:** React, TypeScript, react-i18next, Electron IPC/preload, FastAPI lifespan, SQLAlchemy, pytest, Vitest, OpenSpec CLI.

---

The OpenSpec change is the source of truth for acceptance criteria. Work in the following order; each behavior begins with a test that is observed failing before implementation.

### Task 1: Preset domain and recommendation

**Files:** `frontend/src/pages/SetupWizard/presets.ts`, `frontend/src/pages/SetupWizard/__tests__/presets.test.ts`

- [ ] Write failing unit tests for five top-level presets, all six model roles, Windows filtering, hybrid chat choices, document OCR locality, no-key mapping, and recommendation selection.
- [ ] Run the preset tests and verify failures identify missing catalog/selection behavior.
- [ ] Implement typed catalog definitions and pure recommendation/application helpers.
- [ ] Run preset tests and related provider-support tests.

### Task 2: Guided questions, hardware, and preset selection UI

**Files:** `frontend/src/pages/SetupWizard/index.tsx`, new guided-step components, `frontend/electron/main/ipc.ts`, `frontend/electron/preload/index.ts`, `frontend/src/types/electron.d.ts`, translations.

- [ ] Add failing component tests for privacy answers, conditional provider selection, purpose selection, hardware confirmation, recommended/compare layout, Windows-without-Ollama guidance, and low-RAM server help.
- [ ] Add failing main/preload tests for RAM, best-effort GPU, platform, and bounded Ollama availability detection.
- [ ] Implement the typed IPC result and guided steps; keep model setup and the existing download skip path intact.
- [ ] Run wizard and Electron IPC tests in EN/RU/ES.

### Task 3: Prefill, review, and privacy affordances

**Files:** `StepModelConfig.tsx`, model-provider utilities, wizard styles/tests, translations.

- [ ] Add failing tests proving preset values prefill all six roles and later edits are what get saved.
- [ ] Add failing tests for hybrid egress disclosure, documents-purpose local OCR, and NLLB license replacement choices.
- [ ] Implement preset-to-config conversion and editable review behavior, including Ollama downloads and keyless/deferred cloud roles.
- [ ] Run focused wizard and model-provider tests.

### Task 4: Gemini guidance, validation, and current model catalog

**Files:** shared Gemini help dialog, wizard and Models page, Electron IPC, `modelProviderOptions.ts`, translations and tests.

- [ ] Add failing tests for guide contents and entry points, validation outcomes (success, invalid key, billing/project restriction, quota, network error), and no-key deferral.
- [ ] Implement main-process HTTPS validation with bounded timeout, minimal request, status-only error mapping, and no key logging.
- [ ] Update Gemini suggestions and free-tier disclosures from current official documentation; do not promise fixed quota counts or a fixed key format.
- [ ] Audit queue retry/backoff behavior for 429; add regression coverage and implementation only where existing behavior fails the requirement.

### Task 5: Wizard folder workflow and pre-backend persistence

**Files:** new folder-workflow steps, `ipc.ts`, preload/types, Python setup persistence script, tests.

- [ ] Add failing tests for watch, scan once, both, and defer outcomes, including required paths and no premature scanner rows.
- [ ] Implement source/destination selection with native folder dialogs and safe destination defaults.
- [ ] Persist watcher rows and JSON `pending_folder_scans` via setup IPC; make repeat saves idempotent.
- [ ] Run focused component, IPC, and persistence tests.

### Task 6: Start staged scans and preserve watcher startup

**Files:** `backend/src/main.py`, `backend/src/queues/folder_scan_queue.py`, `backend/src/tasks/folder_scanners.py`, backend lifespan tests.

- [ ] Add failing lifespan tests for one-time pending-scan enqueue, per-path failure isolation, setting cleanup, and watcher startup.
- [ ] Consume staged paths after watcher startup using the queue implementation only.
- [ ] Remove obsolete `start_existing_folder_scanners` helpers and test no legacy call path remains.
- [ ] Run backend startup and folder-queue tests.

### Task 7: Completion screen and first-run onboarding

**Files:** `StepDone.tsx`, `App.tsx`, new onboarding controller/overlay, app settings API usage, translations/tests.

- [ ] Add failing tests for localized completion expectations and setup completion action.
- [ ] Add failing tests for first-run ordering, model-unavailable skip, preview timeout, phase-one completion, Gallery reveal, persisted completion, and replay.
- [ ] Implement the onboarding state machine with cleanup of timers/listeners and existing Processing/Gallery views.
- [ ] Run focused wizard/App/Settings/Help tests.

### Task 8: Product tour

**Files:** tour component, App integration, Help or Settings action, translations and tests.

- [ ] Add failing tests for auto-advance, next/back/pause, skip, route-change completion, replay now, and reset-for-next-launch.
- [ ] Implement a keyboard-accessible, dismissible tour carousel and persistence rules.
- [ ] Run tour and route integration tests.

### Task 9: Models-page readiness and privacy fixes

**Files:** `ModelsPage.tsx`, `PipelineWarningBanner.tsx`, API provider utilities, `client.ts`, `graphs/tools.py`, translations/tests.

- [ ] Add failing tests for remote-OCR warning visibility/localization, per-provider required-key state, shared Gemini dialog, and Ollama missing-model banner clearing after refresh.
- [ ] Add failing regression tests for scanner deletion URL and agent-facing basename-only photo paths while preserving local API paths.
- [ ] Implement the warnings, readiness refresh behavior, provider key requirement map, scanner URL correction, and agent-output minimization.
- [ ] Run Models, banner, API, and backend agent-tool tests.

### Task 10: Full verification and task accounting

**Files:** OpenSpec task checklist and affected test/code files.

- [ ] Run full frontend and backend suites; resolve regressions introduced by this change and separate baseline/environment failures.
- [ ] Run type-check, lint, formatting, i18n completeness, and `openspec validate guided-wizard-onboarding --strict`.
- [ ] Re-run the manual copy audit and leave UI/device-dependent manual passes open unless actually performed.
- [ ] Mark each OpenSpec task complete immediately after its acceptance criteria pass.
