## ADDED Requirements

### Requirement: First application start after the wizard shows live processing

After the wizard completes and the application starts for the first time, the application SHALL show the Processing view with live progress for up to 3 minutes or until the first AI processing phase has no remaining unfinished tasks for the wizard-triggered work, whichever comes first, accompanied by explanatory copy stating that this is the Processing tab, that the user can control processing there in the future, and that this is a demonstration.

#### Scenario: Processing preview runs with real work

- **WHEN** the first application start follows a wizard that configured folders with photos to process
- **THEN** the Processing view is shown with live phase/task progress for the running work
- **AND** copy explains this is the Processing tab and that the user manages processing there later

#### Scenario: Time or phase budget ends the preview

- **WHEN** 3 minutes elapse or the first AI phase completes for the previewed work, whichever happens first
- **THEN** the onboarding advances to the Gallery reveal

#### Scenario: No usable model is configured

- **WHEN** the wizard completed without a usable vision or tagging model (for example, a remote provider without an API key)
- **THEN** the processing preview is skipped
- **AND** a short explanatory card points the user to the Models page instead
- **AND** onboarding continues to the Gallery reveal

### Requirement: Onboarding reveals results in the Gallery

After the processing preview (or its skip), onboarding SHALL navigate to the Gallery where the wizard-processed photos appear progressively as their processing completes, making the connection between processing and results visible.

#### Scenario: Photos appear as they become ready

- **WHEN** onboarding shows the Gallery while processing is still running
- **THEN** already-processed photos are visible in the Gallery
- **AND** remaining photos appear as their processing finishes

### Requirement: Onboarding ends with a skippable product tour

Onboarding SHALL conclude with a product tour demonstrating core capabilities (semantic search, agent chat, duplicate detection, folder/processing management), advanced automatically on a timer but controllable manually (next, previous, pause), with a persistent skip action; skipping or finishing the tour ends onboarding and leaves the user in the application.

#### Scenario: User lets the tour run

- **WHEN** the user does not interact with the tour
- **THEN** tour slides advance automatically on a timer through all capabilities

#### Scenario: User controls the tour manually

- **WHEN** the user activates next, previous, or pause
- **THEN** the tour responds immediately and stops auto-advancing while paused

#### Scenario: User skips the tour

- **WHEN** the user activates the skip action at any tour step
- **THEN** the tour closes immediately
- **AND** the user is left in the normal application with no further onboarding prompts

### Requirement: Onboarding runs exactly once and can be replayed

The application SHALL persist an `onboarding_completed` application setting; while it is unset, the first application start after the wizard runs the onboarding sequence, and once set the sequence does not run again. Help or Settings SHALL offer a "show the tour again" action that clears the setting or starts the tour immediately.

#### Scenario: First start runs onboarding

- **WHEN** the application starts after the wizard and `onboarding_completed` is unset
- **THEN** the onboarding sequence runs

#### Scenario: Subsequent starts skip onboarding

- **WHEN** the application starts and `onboarding_completed` is set
- **THEN** no onboarding overlay or tour is shown

#### Scenario: User replays the tour

- **WHEN** the user activates "show the tour again"
- **THEN** the product tour runs again without requiring an application restart or clearing of the completion setting by hand
