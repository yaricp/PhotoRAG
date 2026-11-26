## ADDED Requirements

### Requirement: Each embedding model has its own vector index

The system SHALL maintain one vector index per embedding model, keyed by model identity rather than by vector dimension, so that two models with the same dimension never share an index.

#### Scenario: Two same-dimension models coexist

- **WHEN** the user configures one embedding model and later switches to a different model with the same output dimension
- **THEN** the second model's vectors are stored in a separate index from the first model's
- **AND** no vectors from the first model's index appear in search results while the second model is active

### Requirement: Search is scoped to the active embedding model

Semantic search SHALL query only the vector index belonging to the currently configured embedding model and SHALL never return results computed from another model's vectors.

#### Scenario: Search after switching models

- **WHEN** the user switches the embedding model and searches for similar photos
- **THEN** all returned results come exclusively from the active model's index

### Requirement: Embedding-model changes are detected by model identity

The system SHALL detect an embedding-model change by model identity, not solely by vector dimension, so that a switch between two same-dimension models is recognized as a change requiring new vectors.

#### Scenario: Same-dimension model switch

- **WHEN** the embedding model is changed from one model to another with an identical output dimension
- **THEN** the system recognizes the change and treats the new model's index as the target for subsequent embedding writes
- **AND** existing vectors from the previous model's index are not reused or mixed

### Requirement: Switching to a previously indexed model requires no re-embedding

When the user switches the embedding model to a model whose index already exists and is complete, the system SHALL make that index active immediately without discarding vectors or requiring any re-embedding work.

#### Scenario: User switches back to a previous model

- **WHEN** the user switches the embedding model back to a model that was previously configured and fully indexed
- **THEN** semantic search becomes available immediately using that model's existing index
- **AND** no re-embedding is triggered

### Requirement: Incomplete indexes rebuild in the background from stored photo text

When the active model's index does not yet cover all eligible photos, the system SHALL enqueue a background rebuild that recomputes each missing vector from the photo's already-stored text (description, tags, categories, location) without re-running vision, tagging, or OCR inference, and SHALL route the work through the shared bounded processing queue so it is visible and limited like any other processing.

#### Scenario: User switches to a never-used model

- **WHEN** the user switches to an embedding model with no existing index
- **THEN** the new index is created and a background rebuild is enqueued for all eligible photos
- **AND** the rebuild's progress is visible in the Processing view
- **AND** the previous model's index remains intact and is not deleted

#### Scenario: Photos without descriptions are skipped

- **WHEN** the background rebuild encounters a photo with no stored description
- **THEN** that photo is skipped without failing the rebuild

### Requirement: Bulk re-embedding is available without a full pipeline rerun

The system SHALL provide a bulk re-embedding action that rebuilds the active index from stored photo text, replacing guidance that tells the user to re-run the entire processing pipeline after an embedding-model change.

#### Scenario: User triggers a rebuild from the Models page

- **WHEN** the user activates the re-embed action after an embedding-model change
- **THEN** vectors are recomputed from stored text only — vision, tagging, and OCR outputs are preserved and not regenerated

### Requirement: Index coverage is reported per active model

The system SHALL report indexed-versus-eligible photo counts for the currently active embedding index, rather than a single global count.

#### Scenario: User checks index status

- **WHEN** the user views the embedding model's index status
- **THEN** the display shows how many eligible photos are indexed in the active model's index out of the total eligible

### Requirement: Indexes for inactive models are retained until explicitly removed

Vector indexes belonging to models that are no longer the active configuration SHALL be retained (not automatically deleted), and the user SHALL be able to remove a specific model's index explicitly.

#### Scenario: User removes an unused index

- **WHEN** the user explicitly removes the index of a model that is not the active embedding model
- **THEN** that model's vector table and its mapping rows are deleted
- **AND** the active model's index is unaffected

### Requirement: Saved indexes are managed from Models settings

The Models settings SHALL provide a collapsed-by-default Search indexes section beneath the embedding model settings. When expanded, each index SHALL show its provider and model, whether it is active or saved, and its indexed versus eligible photo count. The active index SHALL also display search readiness or current rebuild progress. Model selection SHALL remain in the embedding model settings.

#### Scenario: User opens index management

- **WHEN** the user expands Search indexes
- **THEN** the active index and saved indexes are listed with their counts
- **AND** the active row offers Rebuild index and saved rows offer Delete index in their row menus

#### Scenario: User rebuilds the active index

- **WHEN** the user confirms Rebuild index after seeing how many photos will be processed from stored data
- **THEN** the system recomputes all eligible vectors in the background and shows rebuilt-versus-eligible progress
- **AND** search continues using the current index during the rebuild
- **AND** the replacement becomes active atomically after successful completion
- **AND** if rebuilding fails, the current index remains available and the UI reports the failure

#### Scenario: User reviews deletion of a saved index

- **WHEN** the user selects Delete index for a saved index
- **THEN** the confirmation identifies the model and explains that photos, descriptions and tags are preserved and the index will be rebuilt if the model is selected again
- **AND** deletion occurs only on confirmation and only if the index is still inactive

### Requirement: Existing single-table installations migrate without data loss where possible

On upgrade from the single-table vector index, the system SHALL migrate the existing vectors and mappings to the per-model scheme, attributing them to the embedding model that produced them, and SHALL surface any photos that lose index coverage as part of the active index's coverage count so the user can rebuild.

#### Scenario: Upgrade with a single active model

- **WHEN** an installation with one existing vector table upgrades and its embedding config names a single model
- **THEN** the existing vectors and mappings are attributed to that model's per-model index
- **AND** semantic search continues to work immediately after upgrade

#### Scenario: Upgrade finds vectors from multiple models mixed

- **WHEN** the existing mapping data contains vectors from more than one model (the mixed-space condition)
- **THEN** vectors are attributed per their recorded model, and the active model's index keeps only that model's vectors
- **AND** the resulting coverage gap is visible in the active index's indexed-versus-eligible count
