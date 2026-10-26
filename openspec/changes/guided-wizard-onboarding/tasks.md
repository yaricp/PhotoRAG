## 1. Wizard use-case model setup

- [x] 1.1 Define the data-driven use-case preset catalog (D13): five presets (1 full local via built-in runtime; 2 full local via Ollama; 3 hybrid — photos local/text cloud, with a chat-placement fork 3a cloud chat / 3b local chat; 4 free Gemini cloud; 5 paid OpenAI cloud), each with localized title/description, per-role model config overrides, and platform applicability; keep Windows remote-only by filtering/transforming presets per platform. The former "minimal no-token start" preset is intentionally absent — the no-keys answer maps to presets 1/2 (local needs no keys) or preset 4 (guided key acquisition).
- [x] 1.2 Add the three-question flow before model configuration: Q1 privacy preference (photos never leave / photos stay but derived text may leave / cloud is fine), Q3 API-key availability (multi-select OpenAI / Google Gemini / Anthropic / DeepL / none, with deferred key entry), Q4 usage purpose (personal / documents & screenshots / work / mixed); derive a preset from the answers.
- [x] 1.3 Add hardware auto-detection surfaced to the wizard via the preload API: RAM via `os.totalmem()`, GPU via `app.getGPUInfo()` (best-effort), local Ollama via ping to `http://localhost:11434/api/tags`; show a confirmation screen ("we detected: …, is this correct?") instead of asking the user to type these values.
- [x] 1.4 Show one recommended preset for the answers, with the remaining presets in a collapsed "compare other use cases" list; on Q1=(a) with no local runtime (Windows without Ollama), explain the constraint, offer Ollama installation guidance, and also show the cloud presets honestly labeled.
- [x] 1.5 Apply the selected preset to wizard state for all six model roles; keep `StepModelConfig` as a fully editable review screen showing the prefilled values.
- [x] 1.6 Implement hybrid egress warning (D14): mandatory enumerated warning (scene descriptions, tags, verbatim OCR document text, capture dates, GPS coordinates, file paths; "pixels stay local") shown when a hybrid preset is selected; when Q4 indicated documents & screenshots, prefill OCR to local.
- [x] 1.7 Implement NLLB license handling (D15): when a preset includes the local NLLB translator, the review screen shows the CC BY-NC 4.0 notice with a one-click replacement of the translator role with the user's available cloud provider or local Ollama.
- [x] 1.8 Ensure the existing `downloading` step behavior is unchanged (self-skips when nothing is downloadable) and skipped local models still produce `*_MODE=remote` env stubs at `setup:complete`.
- [x] 1.9 Add focused frontend tests: preset prefill writes all six configs, platform filtering on Windows, manual edit after preset still saves, hybrid warning shown, documents-purpose pins OCR local, NLLB notice with one-click replacement, hardware-detection confirmation screen.
- [x] 1.10 Build the Gemini key-entry panel with a short localized link opening the D19 AI Studio guide (RU source copy + EN/RU/ES): open the AI Studio API Keys page → sign in → select, create, or import a Google Cloud project → create a key for that project → copy and paste; explain existing keys and project-scoped access/quotas, managed Workspace permissions, and safe key handling. Do not assume a fixed key prefix/length or recommend a project workflow that AI Studio does not require. Keep blank-key setup available.
- [x] 1.11 Validate a Gemini key only after an explicit "Check key" action with one small text-only request from Electron main to the official API. Report 200 as request accepted (never infer free-tier eligibility), and distinguish 402, 429, 401, 403, other HTTP errors, and network failures in EN/RU/ES. Do not send/log the key in a URL or logs; blank keys leave Google roles visibly unconfigured.
- [x] 1.12 Make preset 4 honest: default supported generative roles to `gemini-3.5-flash-lite`, use `gemini-3.6-flash` as a quality option, and use the current text embedding model `gemini-embedding-001`. Explain that token charges are $0 while the selected project/model remains within the free tier, that project/model limits vary and large archives may be slower, and that free-tier content may be used to improve Google's products while the paid tier excludes this use. Do not advertise a fixed RPD quota.
- [x] 1.13 Preserve Google `429` work in the processing queue: honor server retry hints with jittered backoff; schedule per-day quota failures for after the next Pacific midnight reset; re-admit failed tasks and their dependents instead of leaving them failed. Test delay selection, persistence/migration, due-time claiming, and automatic queue scheduling.
- [x] 1.14 Add tests for 1.10-1.12: guide content and entry points, HTTP/network validation statuses and localized copy, preset 4 models and warnings, and current Gemini suggestions consistent with provider role support.
- [x] 1.15 Add the weak-machine server guidance (D25): on the hardware-confirmation screen, when detected RAM is low and Q1 requires local-only processing, show a short localized guidance line linking to the help article about running models on a dedicated server (personal cloud / home server with Ollama) and connecting via the custom Ollama URL; no reduced preset is offered in this situation.
- [x] 1.16 Extend the local-Ollama help article with the dedicated-server paragraph (custom Ollama URL flow, models managed on the server) and the timeline-free roadmap note about planned server-side deployment automation from the app (SSH address of a designated machine + credentials of a user with install/configure rights); no credential input, storage, or transport is built in this change. Localized EN/RU/ES.
- [x] 1.17 Add tests for 1.15-1.16: guidance line shown only for low-RAM + privacy answers, link resolves to the correct help article, roadmap note present in the article copy, no sixth preset in the catalog data.

## 2. Wizard folder workflow

- [x] 2.1 Add the folder-workflow question step with four options (watch / scan once / both / decide later), each with plain-language copy stating real semantics: watchers move new files to a destination and ignore pre-existing files; scanners process existing files in place, recursively, without moving.
- [x] 2.2 Add the follow-up folder-picking step using the native folder dialog: source + destination for watchers, single path for scanners; "Both" collects inputs for both workflows.
- [x] 2.3 Implement wizard-time persistence via the IPC-spawned-Python pattern: write watcher records (path, destination_path, default status) directly to the `watchers` table; write pending scan paths as JSON under the `app_settings` key `pending_folder_scans`.
- [x] 2.4 Do not create `folder_scanners` rows during the wizard (progress rows must be created by the scan task itself with computed `total_steps`).
- [x] 2.5 Add frontend tests for each workflow option's persistence outcome (watchers table rows, pending-scans key, no scanner rows, deferred = nothing written).

## 3. Backend startup of wizard-configured work

- [x] 3.1 In backend `lifespan`, after `watcher_service.start_all(db)`, read `pending_folder_scans` from `app_settings`; for each path call `start_folder_scanner_task` from `queues/folder_scan_queue.py` (never the legacy `tasks/folder_scanners.py` copy); clear the key after enqueuing all; log per-path failures without blocking startup.
- [x] 3.2 Remove the dead `start_existing_folder_scanners` helpers (`tasks/folder_scanners.py`, `queues/folder_scan_queue.py`) to avoid duplicate/incorrect startup paths.
- [x] 3.3 Add backend tests: lifespan starts pending scans once and clears the key; missing path fails gracefully and does not block; existing watchers auto-start as today.

## 4. Wizard completion and handoff

- [x] 4.1 Replace the bare done step with a completion screen: states the app is about to start, chosen folders will process automatically, progress is on the Processing tab, results appear in the Gallery; its action triggers the existing `setup:complete`.
- [x] 4.2 Localize completion copy EN/RU/ES.

## 5. First-run onboarding overlay

- [x] 5.1 Add `onboarding_completed` handling: read/write via the settings API; onboarding controller in `App.tsx` runs the sequence when the app enters app mode and the flag is unset.
- [x] 5.2 Implement the processing-preview stage: navigate to Processing, show live progress (existing 3s polling) for up to 3 minutes or until phase 1 has no remaining unfinished tasks for the previewed work; caption explains this is the Processing tab and the user controls processing there later.
- [x] 5.3 Implement the no-usable-model skip branch: check whether a vision or CLIP-capable model is configured; if not, show an explanatory card pointing to the Models page instead of the preview.
- [x] 5.4 Implement the gallery-reveal stage: navigate to Gallery, note that photos appear as processing completes.
- [x] 5.5 Set `onboarding_completed` when the sequence finishes (or is skipped).
- [x] 5.6 Add frontend tests: sequence order, 3-minute/phase-1 termination, no-model skip branch, flag set on completion.

## 6. Product tour

- [x] 6.1 Implement the tour carousel (semantic search, agent chat, duplicates, folders/processing) with auto-advance timer, Next/Back/Pause controls, and a persistent Skip.
- [x] 6.2 Any route change dismisses the tour and marks onboarding complete; Skip does the same.
- [x] 6.3 Add "Show the tour again" to Help or Settings: runs the tour immediately without requiring a restart; clearing `onboarding_completed` makes the full sequence run on next launch.
- [x] 6.4 Localize all tour slides EN/RU/ES.
- [x] 6.5 Add frontend tests: manual controls, skip behavior, replay action.

## 7. Folder-scanner deletion fix

- [x] 7.1 Fix `deleteFolderScanner` in `frontend/src/api/client.ts` to call `/api/folder_scanners/{id}`.
- [x] 7.2 Add a regression test covering the delete path.

## 8. Models-page and model-readiness UI

- [x] 8.1 Add a prominent role-local warning on the Models page next to the OCR role, shown when OCR is set to a remote/cloud provider: personal data and the verbatim content of photographed documents may be sent to a third-party service; wording consistent with the hybrid-preset warning (task 1.6); localized EN/RU/ES.
- [x] 8.2 Add frontend tests: warning appears on switching OCR to remote, warning localized, warning absent for local OCR.
- [x] 8.3 Minimize chat-agent tool output: `get_photo_details` (and any other agent tool echoing `file_path`) returns the file basename only in the path field; full paths remain available to the local UI via the normal photo API.
- [x] 8.4 Add backend tests: `get_photo_details` tool result contains no absolute path segments (no OS username, no directory components); Photo API responses unchanged.
- [x] 8.5 Mark the API-key field "(required)" for every key-requiring provider on the Models page and the wizard (D22); replace the single-exception `providerRequiresApiKey` check with a per-provider map (keyless: Ollama, self-hosted LibreTranslate); the "auto-detect" empty-provider state shows the required key field; localized EN/RU/ES.
- [x] 8.6 Build `GeminiHelpDialog` with the current localized AI Studio project/key instructions: one short help link in the wizard's shared Gemini key panel and a link on the Models page when `google_genai` is selected and its key is empty; EN/RU/ES.
- [x] 8.7 Teach `PipelineWarningBanner` Ollama readiness (D24): an Ollama role with an assigned model missing from the server's installed list is reported as unavailable with actionable text; the warning clears on the next refresh after the model is installed (via the Ollama Models page or an external pull), without restart or manual dismissal.
- [x] 8.8 Add tests for 8.5-8.7: required label per provider, key field hidden for keyless providers, dialog opens from both entry points and contains the step list, banner unavailable-state and automatic clearing after a simulated download.

## 9. Provider errors and model-config reliability

- [x] 9.1 Map `402 RESOURCE_EXHAUSTED` / prepayment / billing errors in `chat_with_agent_endpoint` (`backend/src/main.py`) to an explicit HTTP 402 with actionable detail (review project billing/tier and Gemini free-tier eligibility/model limits, or enable billing/add credits); extend the existing 429/404/401 classification (already at `main.py:606-623`).
- [x] 9.1a Make error classification role/provider-aware instead of substring-based: an Ollama `RuntimeError('… (HTTP 404) …')` for a missing pulled model must yield "model not installed — `ollama pull <name>`", never the Google "Model not found — use gemini-2.0-flash" hint (reproduced failure: semantic search with missing `nomic-embed-text` returned the wrong Google advice).
- [x] 9.1b Extend the classification to pipeline model-call paths (vision/OCR/embedding/translator task failures) so processing failures show the same provider-matched guidance instead of raw exception text.
- [x] 9.2 Localize known provider-error statuses (402/429/401/404) in the chat UI via i18next keys (EN/RU/ES); fall back to backend `detail` for unknown statuses (`apiFetch` already surfaces it, `client.ts:16-19`).
- [x] 9.3 Add tests: backend mapping 402 → HTTP 402 with billing detail (reproduce with the google.genai ClientError shape from the real log); frontend shows localized 402 message instead of "API error 500".
- [x] 9.4 Fix `PUT /api/models/{role}` (`main.py:727-807`, D21): reset the cached model instance for the saved role on **every** successful save, remote mode included (currently `reset_model`/warmup runs only under `if request.mode == "local"` — reproduced: a new Gemini key kept returning 402 until full app restart); preserve the local-mode eager loading and the embedding dimension VSS rebuild.
- [x] 9.5 Add regression test for 9.4: save a new remote API key via `PUT /api/models/chat` → the next chat request uses the new key without an application restart; same for switching embedding/translator providers in remote mode.

## 10. Verification

- [x] 10.1 Run the full frontend test suite and backend test suite; frontend: 444 passed; backend: 603 passed, 1 skipped, 5 failed because the test environment lacks the declared `imagehash` dependency (`tests/test_tool_duplicate.py`).
- [ ] 10.2 Manual end-to-end pass on macOS: fresh wizard with each workflow option (watch / scan / both / later), first-start auto-start of watchers and scans, onboarding preview → gallery → tour, replay action.
- [ ] 10.3 Manual pass on the privacy paths: hybrid preset shows enumerated egress warning; documents-purpose keeps OCR local; NLLB notice offers one-click replacement; Models page shows remote-OCR warning when switching OCR to a cloud provider.
- [ ] 10.4 Manual pass on provider errors: chat with a billing-blocked Google key shows the localized 402 explanation, not a raw 500.
- [x] 10.5 Verify EN/RU/ES localization with the locale-completeness test and wizard/model UI tests.
- [ ] 10.6 Manual pass on the model-readiness UI: key field labeled required for cloud providers and absent for Ollama; Google help link opens the modal on both the wizard and the Models page; with an Ollama role whose model is not yet pulled, the top banner shows the unavailable state and clears on its own after the model downloads.
- [x] 10.7 Run `openspec validate guided-wizard-onboarding --strict`.
