# Guided Wizard Onboarding Design

The approved product behavior is defined by `openspec/changes/guided-wizard-onboarding/` (proposal, design, specs, and tasks). This note records the implementation structure used for that change and does not replace its requirements.

## User flow

Keep the existing setup wizard and its install, database, model-download, and completion behavior. Insert a guided setup flow before model configuration: collect privacy preference, cloud-key availability when relevant, and use purpose; show detected platform, RAM, GPU, and local Ollama availability for confirmation; recommend one data-defined preset and keep the other use cases behind a comparison control. The existing six-role model form remains the editable review step. A folder workflow and native folder pickers follow model setup, then the existing optional model-download step and a localized completion screen.

## Preset and hardware model

Keep preset data and recommendation logic outside JSX. Define exactly five top-level presets, with the hybrid preset carrying its local-chat/cloud-chat choice. A pure selector applies platform, privacy, available providers, hardware, and usage-purpose constraints. Applying a preset creates a complete six-role configuration set; the model form receives that set as initial values but continues to own manual edits and persistence.

Hardware detection stays in Electron main: use the current platform, Node's total memory, best-effort Electron GPU information, and a bounded local Ollama tags request. Expose a small typed result through preload. The renderer confirms or corrects the detected values, but it does not ask users to enter technical hardware details.

## Folder persistence and startup

The wizard backend is not running yet, so persist watcher records and staged scan paths through a setup IPC handler that invokes the installed Python environment and writes to the existing database. Store scan paths under `pending_folder_scans`; do not create progress rows in the wizard. During backend lifespan, after existing watchers start, enqueue each pending path through `src.queues.folder_scan_queue.start_folder_scanner_task`, isolate errors by path, and clear the staged setting after enqueue attempts. Remove the obsolete scanner-resume helpers once startup has one authoritative path.

## First-run onboarding

Once the app enters normal mode, a controller reads model configuration and the persisted onboarding setting. It either shows a short Models-page card or previews the Processing view, then reveals Gallery and offers the product tour. The preview has both a time bound and a phase-one completion condition. The tour is non-blocking, supports manual controls, completes on route change or skip, and can be replayed from Help or Settings. Persist completion through the existing settings API.

## Privacy and provider guidance

Use the same localized data-egress vocabulary for the hybrid preset and remote OCR warning. Keep filesystem paths intact for local UI APIs and reduce them only in agent-facing tool output. Share one Gemini key guide between the wizard and Models page; run key validation from Electron main so the pre-backend wizard does not depend on HTTP services. Never log or return the key in validation errors. Keep provider capability and API-key requirement maps centralized.

## Verification

For every behavior, add a focused failing test first, run it to confirm it fails for the intended reason, implement the smallest change, and rerun the focused test plus the nearest related suite. Cover pure preset selection, IPC boundaries, startup consumption, persistence, localized wizard surfaces, onboarding transitions, and regressions in existing setup behavior. Run full frontend/backend suites and strict OpenSpec validation after implementation; record environment-only baseline failures separately.

## Current external facts

The product flow and wording follow the OpenSpec decision records. Provider details that can change over time (Gemini model availability, free-tier disclosures, and API-key instructions) must be checked against current official Google documentation before copy or model IDs are finalized. Avoid presenting project/model-dependent quotas as guaranteed numbers or assuming a fixed API-key prefix/length.
