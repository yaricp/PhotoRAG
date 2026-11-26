## ADDED Requirements

### Requirement: First launch shows two short prompts

Once the configured watcher is active, the application SHALL show the incoming folder and this prompt with a nearby Continue button. Substitute the selected folder path for `{{incomingFolderPath}}`:

> Скопируйте или переместите во входную папку ({{incomingFolderPath}}) одну или несколько фотографий. PhotoRAG переместит их в папку хранения и разложит по дате. После этого нажмите «Продолжить».

#### Scenario: User continues after adding photos

- **WHEN** the user presses Continue and processing is active
- **THEN** show a second prompt with a nearby «Понятно» button:

> Сейчас программа обрабатывает ваши фото. Прогресс можно посмотреть на вкладке «Обработка», а результаты появятся на вкладке «Галерея».

#### Scenario: No active processing is detected

- **WHEN** the user presses Continue before work is detected or after it finishes
- **THEN** show where to find progress and results with wording that reflects the actual state

#### Scenario: User dismisses the prompts

- **WHEN** the user presses «Понятно»
- **THEN** dismiss the prompts and show «Обзор программы» in the bottom-right corner
- **AND** launch the slideshow only when the user selects that button

### Requirement: Onboarding ends with a skippable product tour

Onboarding SHALL offer a product tour demonstrating core capabilities (semantic search, agent chat, duplicate detection, folder/processing management), controllable manually (next, previous, pause) with a persistent skip action; skipping or finishing the tour ends onboarding and leaves the user in the application. Automatic progression SHALL NOT interrupt the user while adding photos or following guidance.

#### Scenario: User lets the tour run

- **WHEN** the user does not interact with the tour
- **THEN** optional tour slides may advance automatically without dismissing the photo-add or interactive guidance steps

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
