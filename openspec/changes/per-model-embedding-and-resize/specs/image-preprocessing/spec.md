## ADDED Requirements

### Requirement: Remote and Ollama image payloads are downscaled to role budgets

Every model-inference path that transmits an image over HTTP to a model server — cloud providers and Ollama alike — SHALL pass the image through shared preprocessing that downscales it aspect-preserving so the longest side does not exceed the role budget (tags/categories 768 px, cloud description 1536 px, and local Ollama description 768 px, and local Ollama document detection 1536 px), instead of sending the full original file.

#### Scenario: Large photo is sent to a remote vision model

- **WHEN** a photo whose longest side exceeds 1536 px is sent to a cloud vision model for description
- **THEN** the transmitted image is downscaled aspect-preserving to at most 1536 px on its longest side

#### Scenario: Large photo is sent to local Ollama for description

- **WHEN** local Ollama describes a photo larger than its configured scene-description budget
- **THEN** it receives a proportional copy sized to that budget
- **AND** the original file remains unchanged

The shared policy SHALL select budgets by task and allow verified model or runtime overrides. Built-in inference SHALL apply the same orientation and aspect-ratio rules when preparing inputs and respect model-native preprocessing. OCR retains full resolution. Images already within budget SHALL pass through byte-identical when orientation and format do not require conversion.

#### Scenario: Large photo is sent to remote tagging

- **WHEN** a photo whose longest side exceeds 768 px is sent to a remote or Ollama tagging model
- **THEN** the transmitted image is downscaled aspect-preserving to at most 768 px on its longest side

#### Scenario: Original within budget is not re-encoded

- **WHEN** an upright, supported image already fits within its role's pixel budget
- **THEN** the transmitted bytes are the original file bytes, without a decode/re-encode round trip

### Requirement: OCR images are not downscaled

OCR inference paths SHALL NOT downscale the image for pixel-budget reasons; OCR receives the original-resolution image so that small text remains legible.

#### Scenario: Document photo is sent for OCR

- **WHEN** an image is sent to an OCR model (local or remote)
- **THEN** the image is transmitted at its original resolution (subject only to orientation correction)

### Requirement: All inference paths apply EXIF orientation

Every image-model inference path — local and remote, including OCR — SHALL apply the image's EXIF orientation before inference, so that photos taken in portrait or otherwise rotated are processed upright.

#### Scenario: Portrait phone photo reaches a model

- **WHEN** a photo with an EXIF orientation tag indicating rotation is processed by any image model
- **THEN** the model receives the image rendered in its intended orientation

### Requirement: Local vision resizing preserves aspect ratio

The local vision description and document-detection resize path SHALL preserve the image's aspect ratio within the configured pixel budget instead of stretching the image to a fixed square.

#### Scenario: Landscape photo is described by the local vision model

- **WHEN** a landscape photo is processed by the local vision model for description
- **THEN** the image handed to the model retains its original aspect ratio, scaled to fit the configured budget

### Requirement: Image payloads carry a truthful content type

Base64-encoded image payloads sent to models SHALL declare the content type derived from the actual image format rather than assuming JPEG for every file.

#### Scenario: PNG photo is sent to a remote model

- **WHEN** a PNG (or WebP, or other supported format) image is sent to a remote or Ollama model
- **THEN** the payload's declared MIME type matches the actual image format
