## Why

Real-user feedback shows the first-run experience is a dead end: when the setup wizard finishes, the user lands on an empty Gallery with a bare "No photos found" message and no idea what to do next — they must open Help and figure out folders, processing, and results on their own. Non-technical users abandon the product before ever seeing it work. The wizard today covers language, dependencies, and raw model configuration, but never leads the user through "what folders do you want", never shows processing happening, and never demonstrates the payoff (semantic search, agent chat).

## What Changes

### First-run feedback revision

The checked delivery tasks below describe the original implementation. Tasks 11.1–11.21 and the revised setup-wizard and first-run-onboarding requirements supersede the older description where it conflicts: the usage-context question is removed; there is no document/OCR question; preset configuration is applied without mandatory per-model review; preparation and model downloads run before one incoming/destination folder pair; and the first-run guide invites the user to add photos before showing processing, results and semantic search. The model matrix and actual downloads require measured review for quality, compatibility, license, resource use and time to first useful result.

- Extend the setup wizard with **use-case driven questions**: instead of raw model settings as the first interaction, the user answers a few plain-language questions (privacy preference, API-key availability, usage purpose) or picks a prepared use case, and the six model configs are prefilled automatically; the existing model-configuration step remains as an editable review screen so power users can still adjust anything manually. The question flow is platform-aware (Windows stays remote-only), pre-detects hardware (platform, RAM, GPU, local Ollama) instead of asking, and offers a concrete catalog of five presets (full local via built-in runtime, full local via Ollama, hybrid — photos local/text cloud with local-vs-cloud chat fork, free Gemini cloud, paid OpenAI cloud) with one recommended preset and the rest collapsed.
- Cover the weak-machine + full-privacy scenario with guidance instead of a preset: when detected RAM is low and the answers demand privacy with quality semantic search, the wizard links to help describing a dedicated server (personal cloud / home server with Ollama) reached via the custom Ollama URL — a capability the product already supports. The help text also carries a timeline-free roadmap note that server-side deployment automation from the app (via SSH access to a machine the user designates) is planned; SSH credential handling itself is out of scope for this change.
- Add **privacy truthfulness to the hybrid path**: choosing a hybrid preset shows an explicit warning enumerating exactly what leaves the computer as text (scene descriptions, tags, verbatim OCR document text, capture dates, GPS coordinates, local file paths), and when the user indicated document use, OCR stays local within the hybrid preset. Local NLLB translator in any preset is shown with its non-commercial license notice and a one-click cloud replacement on the review screen (no separate commercial-use question).
- Add a **folder setup step** to the wizard: ask which workflow fits the user (watch a folder for new files / scan an existing folder once / both / skip for now), explain each option in plain language (including that watchers **move** files and only react to new arrivals), and let the user pick folders with the same native picker used on the Folders page. Choices are persisted without a running backend.
- Persist watcher rows and pending one-shot scans so they **start automatically** on the first application start after the wizard: watchers already auto-start via the backend lifespan; pending scans are stored in app settings and started by the backend on startup.
- Add a **wizard completion screen** that explains what happens next: the application will start, the chosen folders will begin processing, progress can be watched on the Processing tab, and results appear in the Gallery.
- Add a **one-time first-run onboarding overlay** after the wizard: show the live Processing view for up to 3 minutes (or until the first processing phase completes) with explanatory copy, then lead to the Gallery where photos appear progressively, then offer a **skippable product tour** (semantic search, agent chat, duplicates, folders) with manual step control.
- Introduce a persisted `onboarding_completed` app setting so the overlay and tour run exactly once; add a "show the tour again" action for Help/Settings.
- Fix the folder-scanner deletion API path mismatch so scanners can actually be removed from the UI.
- Add a **prominent remote-OCR danger warning on the Models page** next to the OCR role: selecting a remote/cloud OCR model can send personal data and the verbatim content of photographed documents to a third-party service; the warning is shown at selection time, not buried in the general privacy notice.
- Fix chat-agent data minimization: the `get_photo_details` tool returns only the file basename (not the absolute local path with OS username and folder structure) to the chat model, so cloud chat providers no longer receive local filesystem layout.
- Explain provider failures instead of raw 500s: billing/quota/auth/model-not-found errors from cloud providers (reproduced: a depleted Google prepay project returns `402 RESOURCE_EXHAUSTED`) are mapped to explicit, localized, actionable messages in the chat interface, classified by the failing role's provider (no cross-provider hints).
- Apply model-configuration changes immediately: saving any model role — including remote key/provider/model changes — resets the cached backend client so the change takes effect on the next request (reproduced: a replaced Gemini key kept failing until a full app restart because the registry cache was only reset for local-mode saves).
- Guide Gemini API-key acquisition without assuming a key format or project workflow: the key field opens a localized AI Studio guide, accepts an existing key, and validates only after an explicit request. The result distinguishes request acceptance from free-tier eligibility and explains billing, quota, authentication, permission, and network outcomes.
- Make the free-Gemini use case honest: use `gemini-3.5-flash-lite` as the default generative model and `gemini-embedding-001` for embeddings; explain that project/model limits and eligibility vary, large archives may take longer, and free-tier content may be used to improve Google's products.
- State the API-key requirement in the field label: on the Models page and the wizard, the key input is marked required for key-requiring cloud providers and hidden for keyless ones (Ollama, self-hosted LibreTranslate); there is no keyless remote mode for cloud providers.
- Make the top warning banner reflect Ollama readiness: an Ollama role whose assigned model is not installed shows as unavailable with actionable text, and the warning clears automatically once the model is downloaded — no restart or manual dismissal.
- Localize all new copy (EN/RU/ES).

Backend inference changes (image resizing, per-model embedding indexes) live in a companion change.

## Capabilities

### New Capabilities
- `setup-wizard`: Guided first-run configuration — use-case driven model setup, folder workflow selection, persistence of wizard choices without a running backend, and a truthful handoff to the running application.
- `first-run-onboarding`: One-time onboarding after the wizard — live processing preview, gallery reveal, skippable product tour, and re-entry control.

### Modified Capabilities
- `model-configuration`: Prominent remote-OCR danger warning on the Models page; chat-agent tool output minimization (no local filesystem paths to remote providers); API-key field marks its requirement per provider; the app warning banner reflects Ollama model readiness and clears itself.

## Impact

- `frontend/src/pages/SetupWizard/` — new question steps (privacy, keys, purpose, use cases, folders, completion), reordered flow, editable model review, preset catalog data (five presets), hardware auto-detection display with weak-machine server guidance.
- `frontend/src/i18n/locales/{en,ru,es}.json` (help articles) — dedicated-server paragraph + SSH-automation roadmap note in the local-Ollama help article.
- `frontend/electron/preload/index.ts` + `frontend/electron/main/` — expose detected platform memory (RAM), GPU info (best-effort), and local Ollama availability (ping `localhost:11434`) to the wizard; IPC handler for validating an API key with a minimal HTTPS test request during the wizard (backend not running yet).
- `frontend/electron/main/ipc.ts` — new IPC to persist wizard folder choices (watchers + pending scans) without the backend; `onboarding_completed` write path.
- `frontend/src/pages/ModelsPage.tsx` — prominent remote-OCR danger warning next to the OCR role card; required-label on the API-key field; Google key-acquisition help link.
- `frontend/src/components/ui/GeminiHelpDialog.tsx` (new) — modal with the full AI Studio key-acquisition guide, reused by the wizard and the Models page; mirrors `OllamaHelpDialog`.
- `frontend/src/components/ui/PipelineWarningBanner.tsx` — Ollama readiness check (assigned model vs installed list) with automatic clearing.
- `frontend/src/utils/modelProviderOptions.ts` — per-provider `providerRequiresApiKey` map (keyless: Ollama, self-hosted LibreTranslate); updated Google model suggestions.
- `backend/src/graphs/tools.py` — `get_photo_details` returns basename only in the file path field sent to the chat agent.
- `backend/src/main.py` (chat endpoint) — map provider billing/quota/auth/model errors to explicit HTTP errors with actionable detail; pipeline model-call errors surface the same classifications.
- `backend/src/main.py` (`PUT /api/models/{role}`) — reset the cached model instance for the saved role on every successful save, remote mode included.
- `backend/src/main.py` (lifespan) — start pending scans recorded by the wizard on startup.
- `backend/src/models.py` / `app_settings` — `onboarding_completed` key; pending-scan storage.
- `frontend/src/pages/App.tsx` + new onboarding overlay components; Processing/Gallery integration.
- `frontend/src/api/client.ts` + backend route — fix scanner delete path (`/api/scanners/{id}` → `/api/folder_scanners/{id}`).
- `frontend/src/i18n/locales/{en,ru,es}.json` — all new strings.
- Existing wizard tests (`frontend/src/pages/SetupWizard/__tests__/`), new tests for onboarding overlay and lifespan scan startup.
