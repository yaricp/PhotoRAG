## ADDED Requirements

### Requirement: Models page warns about personal data egress for remote OCR

The Models page SHALL display a prominent, role-local warning when the OCR model is configured to a remote/cloud provider, stating that photos sent for OCR may contain personal data and the verbatim content of photographed documents, and that this content is sent to a third-party service.

#### Scenario: User switches OCR to a remote provider

- **WHEN** a user changes the OCR role on the Models page from local processing to a remote/cloud provider
- **THEN** a visible warning is shown next to the OCR role controls (not only in the general privacy notice)
- **AND** the warning states that personal data and the content of photographed documents may be sent to the selected third-party service

#### Scenario: Warning is localized

- **WHEN** the user's interface language is set to Russian or Spanish
- **THEN** the remote-OCR warning is shown in that language

### Requirement: Chat agent must not receive local filesystem paths

Agent tools that return photo records to the chat model SHALL reduce local file paths to basenames before returning them, so that a remote chat provider does not receive the user's OS username or local folder structure.

#### Scenario: User asks the chat agent for photo details

- **WHEN** the chat agent calls a tool that returns a photo record (for example, `get_photo_details`)
- **THEN** the file path field in the returned JSON contains only the file basename
- **AND** the full path remains available to the local UI through the normal photo API

### Requirement: Provider billing and quota failures are explained to the user

When a cloud provider rejects a request because of billing, quota, authentication, or a missing model, the application SHALL present an actionable, localized explanation instead of a generic internal-server error.

#### Scenario: Google project prepayment credits are depleted

- **WHEN** a Google Gemini request fails with `402 RESOURCE_EXHAUSTED` because the API key's project has no prepayment credits
- **THEN** the chat interface shows a message explaining that the Google project's billing and tier should be reviewed, including free-tier eligibility and model-specific limits, or billing/credits enabled as needed
- **AND** a raw HTTP 500 with a traceback is never shown to the user

#### Scenario: Quota or rate limit exceeded

- **WHEN** a provider returns a rate-limit or quota error (HTTP 429)
- **THEN** the chat interface explains that the provider's rate limits were hit and suggests waiting or reviewing plan limits

#### Scenario: Error message localization

- **WHEN** the interface language is Russian or Spanish
- **THEN** known provider-error explanations (402/429/401/404) are shown in that language
- **AND** unknown provider errors fall back to the backend's detail message

### Requirement: Model configuration changes take effect without an application restart

Saving a model configuration — in any mode, including remote — SHALL make the backend use the new settings for subsequent requests without requiring an application restart.

#### Scenario: User replaces a remote API key

- **WHEN** a user saves a new API key for a remote chat model
- **THEN** the next chat request uses the new key
- **AND** no application restart is required for the change to take effect

#### Scenario: User switches a role between providers in remote mode

- **WHEN** a user changes the provider or model name of any remote role and saves
- **THEN** subsequent pipeline and chat calls for that role use the new provider/model configuration

### Requirement: The API-key field states its requirement per provider

On both the Models page and the wizard's model step, the API-key input SHALL be labeled as required for every provider that requires a key, SHALL be hidden for providers that never need one (Ollama, self-hosted LibreTranslate), and SHALL be shown as required in the undetermined "auto-detect" provider state.

#### Scenario: User selects a cloud provider

- **WHEN** a user selects OpenAI, Google, Anthropic, or DeepL as the provider of a remote role
- **THEN** the API-key field is visible and its label marks it as required
- **AND** the base-URL field is marked optional

#### Scenario: User selects a keyless provider

- **WHEN** a user selects Ollama (or self-hosted LibreTranslate) as the provider
- **THEN** no API-key field is shown for that role

### Requirement: The app warning banner reflects Ollama model readiness and clears itself

The application warning banner SHALL treat an Ollama role whose assigned model is not installed on the Ollama server as unavailable with actionable text, and SHALL clear that warning automatically once the model becomes installed — without an application restart or manual dismissal.

#### Scenario: Assigned Ollama model is not yet downloaded

- **WHEN** an Ollama role has a model name assigned but the Ollama server does not have that model installed
- **THEN** the banner shows the model as unavailable with a pointer to the Ollama Models page (or `ollama pull <name>`)

#### Scenario: User downloads the missing model

- **WHEN** the missing Ollama model finishes downloading (via the Ollama Models page or an external pull)
- **THEN** the banner stops reporting that role within one refresh cycle
- **AND** no application restart or manual dismissal is required
