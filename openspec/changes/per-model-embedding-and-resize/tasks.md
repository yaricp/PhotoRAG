> Roadmap priority: implement after the setup wizard fixes. On an embedding model switch, including a change in vector dimension, automatically enqueue embedding-only jobs for every eligible photo missing a vector in the selected model’s index. Reuse existing vectors in that index and preserve other models’ indexes. No manual action or full photo pipeline rerun is required. See tasks 5.1–5.3 and 6.1.

## 1. Shared image preprocessing helper

- [ ] 1.1 Create `backend/src/image_preproc.py` with `prepare_for_model(file_path, role, runtime, model_name) -> (bytes, mime, was_resized)`: EXIF-orient via `ImageOps.exif_transpose`, aspect-preserving downscale (`Image.thumbnail`) when the longest side exceeds the role budget, JPEG re-encode (quality ~90) when needed for downscaling, orientation or input format, original bytes returned untouched when already suitable, MIME type derived from the actual format.
- [ ] 1.2 Add role budgets to `backend/src/config.py` alongside existing `RESIZE_FOR_*`: `clip` 768 px, cloud description 1536 px, local Ollama description initially 768 px pending production-prompt verification, `ocr` unlimited (orientation only), reinterpreting the existing vision settings as max-side budgets.
- [ ] 1.3 Unit tests: within-budget file passes through byte-identical; over-budget file is downscaled aspect-preserving; EXIF orientation applied; PNG/JPEG/WebP MIME correctness; OCR role never downscales.

## 2. Wire preprocessing into remote and Ollama paths

- [ ] 2.1 Replace `_encode_image_base64` usage in `model_services.py::_call_remote_vision` with `prepare_for_model(..., "vision")`.
- [ ] 2.2 Replace raw-file base64 in `ai/clip_remote.py` (`RemoteClipTagger._classify`) with `prepare_for_model(..., "clip")`.
- [ ] 2.3 Route the Ollama image path through the helper (it consumes the same base64 payloads; ensure the helper runs before payload assembly) — Ollama vision payloads follow the role policy with the local Ollama description budget.
- [ ] 2.4 `ai/ocr_remote.py`: apply orientation (helper with `role="ocr"`) but no downscale; keep original resolution.
- [ ] 2.5 Backend tests with mocked providers: large photo sent to cloud vision is downscaled to ≤1536 px and local Ollama vision to its configured limit; tagging payloads ≤768 px; OCR payload keeps original resolution; within-budget originals are byte-identical.

- [ ] 2.6 Extend the three-photo production-prompt benchmark to the full classification vocabulary and more detailed scenes. Validate the 768 px Ollama description candidate using PhotoRAG prompts and detailed scenes. Benchmark tags, categories and document detection separately. Compare quality and latency before selecting model-specific overrides. See `ollama-resize-benchmark.md`.

## 3. Fix local vision resize

- [ ] 3.1 In `ai/vision.py`, replace fixed-tuple `image.resize((w,h))` with aspect-preserving fit to the configured max-side budget, after EXIF orientation.
- [ ] 3.2 Backend test: a landscape photo fed to the local vision path keeps its aspect ratio; a portrait/EXIF-rotated photo arrives upright.

## 4. Per-model vector index infrastructure

- [x] 4.1 Derive each table name from a SHA-256 hash of model name, runtime, provider and endpoint. Use only generated table names in queries and validate names read from SQLite before deletion.
- [ ] 4.2 Add the `embedding_indexes` registry table (`model_key` PK, `model_name`, `dimension`, `created_at`, `photo_count`, `status`) in `models.py` and `install.py`.
- [ ] 4.3 Extend `photo_embedding_map` with a `model_key` column and `unique(photo_id, model_key)`.
- [x] 4.4 Store each vector in its model’s vec0 table keyed by photo ID. Search only the active model’s table, preserve other indexes, and derive the table dimension from the first actual vector.
- [ ] 4.5 Migration: on first startup, if legacy `photo_embeddings_vss` exists, attribute it to the active config's model (fallback: most frequent `model` value in the map), rename to the per-model name, backfill `model_key`, deduplicate mixed-model map rows to the active model's rows, register as `ready`.
- [ ] 4.6 Lifespan startup: cross-check registry against `sqlite_master`, repair drift (missing table → not ready; orphan → register or drop per retention policy).
- [ ] 4.7 Backend tests: same-dimension model switch creates a separate index; store/search scoping per model; migration from legacy table; mixed-model residue handling; slug collision suffix.

## 5. Non-destructive model switching

- [x] 5.1 Save the new embedding configuration and enqueue missing vectors atomically. Create the target vec0 table on its first successful write.
- [x] 5.2 Switching to a model with a `ready` index activates it instantly with no re-embedding; previous indexes remain intact.
- [x] 5.3 Backend tests: same-dimension switch is recognized by model identity; switch to previously indexed model is instant; switch to new model keeps the old index and enqueues rebuild.

## 6. Background bulk re-embed

- [x] 6.1 Enqueue only photos with stored descriptions and missing vectors through the bounded processing queue. Check coverage again at execution time.
- [ ] 6.2 Add the bulk re-embed API endpoint; progress visible in the Processing view via existing run/task tracking.
- [x] 6.3 Generalize `reindex-status` to report indexed-vs-eligible for the active index only.
- [ ] 6.4 Align the agent tool `reindex_photos` (`graphs/tools.py`) to delegate to the same enqueue mechanism.
- [x] 6.5 Backend tests: bulk re-embed runs through the queue and writes into the active model's index only; photos without descriptions skipped; Processing visibility.

## 7. Index retention and cleanup UI

- [x] 7.1 Add API actions: list all registered indexes with counts and status; delete a specific (non-active) model's index; stage an active-index rebuild and replace the searchable index atomically after success. Retain the current index on failure.
- [x] 7.2 Update `ModelsPage.tsx`: add a collapsed Search indexes section beneath the embedding model. Show provider, model, active/saved state, indexed/eligible coverage, and active-index readiness or rebuild progress. Add confirmed row actions for rebuild (active) and deletion (inactive).
- [x] 7.3 Test the collapsed section, coverage, progress, confirmations and role-specific actions. Verify search works throughout rebuilding and the original index remains available after failure.

## 8. Verification

- [ ] 8.1 Run full backend and frontend suites; no regressions in search, model change, pipeline, Processing, and Models areas.
- [ ] 8.2 Manual pass: send a large photo through remote vision/tagging and confirm downscaled payloads (log or mock inspection); OCR keeps resolution; local vision preserves aspect ratio and orientation.
- [ ] 8.3 Manual pass: switch embedding models (same-dim and cross-dim), verify old index intact, background rebuild progresses, switch back is instant; legacy-install migration on an existing DB.
- [x] 8.4 Run `openspec validate per-model-embedding-and-resize --strict`.
