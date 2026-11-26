## ADDED Requirements

### Requirement: Wizard offers use-case driven model setup

The setup wizard SHALL configure the six model roles (vision, clip, ocr, embedding, translator, chat) from plain-language answers and a selected use case, without requiring a first-time user to review per-role settings. Detailed settings remain available in the running application.

#### Scenario: User picks a prepared use case

- **WHEN** a user selects one of the offered use cases in the wizard
- **THEN** all six model configurations are applied and saved according to that use case
- **AND** the user can change them later on the Models page

#### Scenario: User answers questions instead of picking a use case

- **WHEN** a user answers the wizard's model questions (for example, availability of paid-provider API keys and preference for local processing)
- **THEN** a suitable use case is recommended based on those answers and detected hardware
- **AND** the user can select a different available use case

#### Scenario: Windows platform constraint is respected

- **WHEN** the wizard runs on Windows
- **THEN** built-in local model mode is not offered by the Windows build
- **AND** a locally hosted Ollama service is distinguished from an external cloud provider, with Windows end-to-end support verified before promising it

#### Scenario: Use-case catalog is data-driven

- **WHEN** the set of offered use cases changes in content
- **THEN** no code changes outside the preset definition data are required to add, remove, or reword a use case

### Requirement: Hybrid use cases warn about text data leaving the computer

When a user selects a use case that keeps photo pixels local but sends derived text (descriptions, tags, OCR output, metadata) to cloud providers, the wizard SHALL explain the actual data types that may leave the computer. OCR placement SHALL follow the selected privacy boundary and use case, independently of usage context or document content.

#### Scenario: User selects the hybrid use case

- **WHEN** a user selects a use case where vision/clip/ocr run locally and embedding/translator (and optionally chat) run in the cloud
- **THEN** a warning is shown before proceeding that lists scene descriptions, tags, verbatim OCR document text, capture dates, GPS coordinates, and file paths as data that may be sent to cloud providers
- **AND** the warning states that photo pixels themselves are not sent

#### Scenario: Cloud OCR is selected

- **WHEN** the selected configuration sends images to a cloud OCR provider
- **THEN** the user is warned that image and document contents may be sent to that provider regardless of usage context

#### Scenario: Local translator license notice with one-click replacement

- **WHEN** a prefilled use case includes the local NLLB translator model
- **THEN** the wizard presents its non-commercial license notice and an appropriate alternative without requiring per-role configuration

### Requirement: Weak machine with full privacy is guided to a remote Ollama server

When the detected machine cannot comfortably run local models (low available RAM) and the user's answers require full privacy with quality semantic search, the wizard SHALL show guidance instead of a reduced-functionality preset: run the heavy models on a dedicated server (personal cloud or home server with Ollama) and connect PhotoRAG to it via the custom Ollama URL. The guidance SHALL be available both inline in the wizard and in the corresponding help article.

#### Scenario: Weak machine, privacy required

- **WHEN** the hardware-confirmation screen detects low RAM and the user's privacy answer requires local-only processing
- **THEN** a short guidance line is shown offering the dedicated-server option
- **AND** it links to the help article describing how to point PhotoRAG at a remote Ollama server via its URL

#### Scenario: User opens the guidance article

- **WHEN** the user follows the guidance link
- **THEN** the help article explains running models on a home or personal-cloud server, entering that server's address in the Ollama URL field, and that models are managed on the server itself
- **AND** the article contains a roadmap note without a timeline: server-side deployment automation from the application is planned, requiring the SSH address of a designated machine and credentials of a user with rights to install and configure containers and software on it

### Requirement: Wizard guides API-key acquisition step by step and validates the key

Where a cloud provider key is required, the wizard SHALL show a short link that opens a modal with numbered step-by-step instructions for obtaining the key from the provider's website, SHALL note that existing keys can be pasted and that Google limits and eligibility attach to the key's project, and SHALL validate a Gemini key only after an explicit user action with a minimal test request reporting the outcome in plain language. The guide SHALL NOT assume a fixed key format or require creating a new project.

#### Scenario: User does not have a key yet

- **WHEN** a user without a key opens the key-entry step for Google Gemini
- **THEN** the field shows a short localized link ("How to get a free Google key") that opens a modal
- **AND** the modal contains numbered steps to open aistudio.google.com/api-keys, sign in, select/create/import a Google Cloud project, create a key for that project, and paste it below
- **AND** the modal explains that project/model limits and free-tier eligibility vary, managed Workspace policies may require an administrator, and API keys must be treated as passwords

#### Scenario: User already has existing keys

- **WHEN** a user with existing Google API keys opens the key-entry step
- **THEN** the step states that any existing key may be pasted and that free-tier eligibility and rate limits are determined by the key's project

#### Scenario: Key validation succeeds

- **WHEN** the user pastes a key and the wizard performs a minimal test request
- **THEN** a success message confirms Google accepted the test request and explicitly does not infer free-tier eligibility

#### Scenario: Key validation fails with a billing error

- **WHEN** the test request returns a billing/credit error (402)
- **THEN** the step explains that the project's billing or tier should be reviewed, including eligibility and model-specific limits

#### Scenario: User defers key entry

- **WHEN** the user chooses to enter the key later
- **THEN** the wizard proceeds without the key and marks the preset's cloud-dependent roles as not configured

### Requirement: Wizard configures one incoming photo folder

The wizard SHALL ask the user to choose an incoming folder for photos and a destination folder for organized photos. It SHALL explain that newly arriving photos are moved into date-based folders and that files already present are not automatically scanned. Other folder workflows remain available in the application.

#### Scenario: User selects folders

- **WHEN** the user selects two valid, distinct, safely located folders
- **THEN** the wizard saves one watcher for the chosen source and destination
- **AND** explains that watching begins when the application starts

#### Scenario: Controls remain accessible

- **WHEN** both paths are selected, including long paths or on a small supported window
- **THEN** the folder-selection buttons and navigation controls remain reachable and the Continue action stays visible

### Requirement: First-run setup prepares selected models automatically

After selection of a use case and any necessary key and privacy decisions, the wizard SHALL automatically install dependencies, perform prerequisite initialization, and download the required models before asking for folders. It SHALL show understandable progress, skip unnecessary or already available downloads, and provide actionable recovery on failure.

#### Scenario: Preparation completes

- **WHEN** dependencies and required models are ready
- **THEN** the wizard proceeds automatically to folder selection

#### Scenario: Preparation fails

- **WHEN** a dependency installation or model download fails
- **THEN** the wizard explains the failure and offers a retry without unnecessarily repeating completed work

### Requirement: First-run questions explain privacy

The wizard SHALL detect and present computer capabilities before the questionnaire, using the results to adapt recommendations and explanations. It SHALL omit the personal, work and mixed usage question and disclose license restrictions for the selected model. It SHALL explain whether photos or derived text may be sent to external AI services; it SHALL NOT ask about document presence or OCR need without an implemented configuration effect.

#### Scenario: Local processing needs additional setup

- **WHEN** a local-only preference cannot currently be satisfied on the detected computer
- **THEN** the wizard preserves that preference and explains the prerequisites or limitations rather than silently choosing a cloud configuration
- **AND** offers a way to retry detection after changes where relevant

#### Scenario: Photos remain on the device but derived text may leave

- **WHEN** this privacy option is presented
- **THEN** the wording explains that photographs stay on the device and descriptions, recognized text or other relevant derived data may be sent externally as applicable

### Requirement: Wizard folder choices persist without a running backend

The wizard SHALL persist the chosen watcher using the wizard-time persistence mechanism (no backend HTTP API), so the choice survives wizard completion and backend startup. Existing pending scan records remain supported for prior configurations.

#### Scenario: Watchers are persisted as records

- **WHEN** the user completes the folder step with one or more watched folders
- **THEN** watcher records exist with the chosen source and destination paths before the backend starts

#### Scenario: Pending scans are staged, not pre-created as scanner rows

- **WHEN** a prior wizard configuration contains one or more staged one-time scans
- **THEN** the scan paths are stored in application settings as pending scans
- **AND** no folder-scanner progress rows are created before the scan actually starts

### Requirement: Wizard-configured work starts automatically on first application start

On the first backend start after the wizard, the backend SHALL start all persisted watchers (via the existing lifespan watcher startup) and SHALL start one folder scan for each staged pending scan path, then clear the pending-scan storage. Scan startup failures SHALL be logged per path and SHALL NOT block backend startup.

#### Scenario: Watchers start without user action

- **WHEN** the backend starts and watcher records exist from the wizard
- **THEN** all of those watchers are started by the lifespan watcher startup

#### Scenario: Pending scans are started once

- **WHEN** the backend starts and pending scan paths exist in application settings
- **THEN** a folder scan is started for each pending path
- **AND** the pending-scan storage is cleared after the scans are enqueued

#### Scenario: A pending scan path is missing

- **WHEN** a staged scan path no longer exists on disk at startup
- **THEN** the scan for that path fails gracefully with a log entry
- **AND** the remaining pending paths still start
- **AND** the backend finishes starting normally

### Requirement: Wizard completion explains what happens next

The wizard SHALL end with a completion screen that states the application is about to start, that new photographs added to the incoming folder will be processed after the watcher starts, that progress is visible on the Processing tab, and that results appear in the Gallery — and only its action completes setup and starts the backend.

#### Scenario: User finishes the wizard

- **WHEN** the user activates the completion screen's launch action
- **THEN** setup is marked complete, the backend starts, and the application opens

#### Scenario: Completion copy is localized

- **WHEN** the user's chosen interface language is not English
- **THEN** the completion screen text is shown in that language

### Requirement: Folder-scanner deletion works from the UI

The frontend SHALL delete folder scanners via the backend's scanner deletion endpoint so a scanner started during onboarding can be removed from the Folders page.

#### Scenario: User deletes a scanner card

- **WHEN** the user activates delete on a folder-scanner card
- **THEN** the request reaches the backend scanner deletion endpoint successfully
- **AND** the scanner record is removed and its card disappears from the list
