## 1. Shared image preprocessing helper

- [ ] 1.1 Create `backend/src/image_preproc.py` with `prepare_for_model(file_path, role) -> (bytes, mime, was_resized)`: EXIF-orient via `ImageOps.exif_transpose`, aspect-preserving downscale (`Image.thumbnail`) when the longest side exceeds the role budget, JPEG re-encode (quality ~90) only when downscaling occurred, original bytes returned untouched when within budget, MIME type derived from the actual format.
- [ ] 1.2 Add role budgets to `backend/src/config.py` alongside existing `RESIZE_FOR_*`: `clip` 768 px, `vision` 1536 px, `ocr` unlimited (orientation only), reinterpreting the existing vision settings as max-side budgets.
- [ ] 1.3 Unit tests: within-budget file passes through byte-identical; over-budget file is downscaled aspect-preserving; EXIF orientation applied; PNG/JPEG/WebP MIME correctness; OCR role never downscales.

## 2. Wire preprocessing into remote and Ollama paths

- [ ] 2.1 Replace `_encode_image_base64` usage in `model_services.py::_call_remote_vision` with `prepare_for_model(..., "vision")`.
- [ ] 2.2 Replace raw-file base64 in `ai/clip_remote.py` (`RemoteClipTagger._classify`) with `prepare_for_model(..., "clip")`.
- [ ] 2.3 Route the Ollama image path through the helper (it consumes the same base64 payloads; ensure the helper runs before payload assembly) — Ollama vision payloads follow the same budgets.
- [ ] 2.4 `ai/ocr_remote.py`: apply orientation (helper with `role="ocr"`) but no downscale; keep original resolution.
- [ ] 2.5 Backend tests with mocked providers: large photo sent to remote vision is downscaled to ≤1536 px longest side; tagging payloads ≤768 px; OCR payload keeps original resolution; within-budget originals are byte-identical.

## 3. Fix local vision resize

- [ ] 3.1 In `ai/vision.py`, replace fixed-tuple `image.resize((w,h))` with aspect-preserving fit to the configured max-side budget, after EXIF orientation.
- [ ] 3.2 Backend test: a landscape photo fed to the local vision path keeps its aspect ratio; a portrait/EXIF-rotated photo arrives upright.

## 4. Per-model vector index infrastructure

- [ ] 4.1 Add slug derivation: model name → `photo_embeddings_vss_<slug>` with a strict `[a-z0-9-]` whitelist, truncation, and a collision-suffix mechanism; validate the final table name against a whitelist regex before any DDL/DML interpolation.
- [ ] 4.2 Add the `embedding_indexes` registry table (`model_key` PK, `model_name`, `dimension`, `created_at`, `photo_count`, `status`) in `models.py` and `install.py`.
- [ ] 4.3 Extend `photo_embedding_map` with a `model_key` column and `unique(photo_id, model_key)`.
- [ ] 4.4 Rewrite `vector_db_services.py`: create/ensure per-model vec0 tables via the registry; `store_photo_embedding` deletes only same-`(photo_id, model_key)` rows; `search_similar_photos` resolves the active model's slug and queries only that table filtered by `model_key`; retire `rebuild_embeddings_vss` drop-everything behavior behind an explicit reset action; keep `_scaled_threshold` per index.
- [ ] 4.5 Migration: on first startup, if legacy `photo_embeddings_vss` exists, attribute it to the active config's model (fallback: most frequent `model` value in the map), rename to the per-model name, backfill `model_key`, deduplicate mixed-model map rows to the active model's rows, register as `ready`.
- [ ] 4.6 Lifespan startup: cross-check registry against `sqlite_master`, repair drift (missing table → not ready; orphan → register or drop per retention policy).
- [ ] 4.7 Backend tests: same-dimension model switch creates a separate index; store/search scoping per model; migration from legacy table; mixed-model residue handling; slug collision suffix.

## 5. Non-destructive model switching

- [ ] 5.1 Update `PUT /api/models/embedding` (`main.py`): ensure the target model's table exists via the registry; mark incomplete indexes `building` and enqueue background re-embed; remove the dimension-triggered destructive rebuild from this endpoint.
- [ ] 5.2 Switching to a model with a `ready` index activates it instantly with no re-embedding; previous indexes remain intact.
- [ ] 5.3 Backend tests: same-dimension switch is recognized by model identity; switch to previously indexed model is instant; switch to new model keeps the old index and enqueues rebuild.

## 6. Background bulk re-embed

- [ ] 6.1 Implement the bulk action: enumerate photos with a description and no vector in the active index; enqueue `final_embedding_task(photo_id)` per photo through the shared bounded pipeline queue with `PipelineRun.source = "reindex"`.
- [ ] 6.2 Add the bulk re-embed API endpoint; progress visible in the Processing view via existing run/task tracking.
- [ ] 6.3 Generalize `reindex-status` to report indexed-vs-eligible for the active index only.
- [ ] 6.4 Align the agent tool `reindex_photos` (`graphs/tools.py`) to delegate to the same enqueue mechanism.
- [ ] 6.5 Backend tests: bulk re-embed runs through the queue and writes into the active model's index only; photos without descriptions skipped; Processing visibility.

## 7. Index retention and cleanup UI

- [ ] 7.1 Add API actions: list all registered indexes with counts and status; delete a specific (non-active) model's index; explicit "reset and rebuild" for an index.
- [ ] 7.2 Update `ModelsPage.tsx`: replace the "run the pipeline again" reindex notice with active-index coverage (indexed/total), rebuild action, and the list of retained indexes with delete controls.
- [ ] 7.3 Frontend tests: coverage display, rebuild action, index deletion only offered for non-active indexes.

## 8. Verification

- [ ] 8.1 Run full backend and frontend suites; no regressions in search, model change, pipeline, Processing, and Models areas.
- [ ] 8.2 Manual pass: send a large photo through remote vision/tagging and confirm downscaled payloads (log or mock inspection); OCR keeps resolution; local vision preserves aspect ratio and orientation.
- [ ] 8.3 Manual pass: switch embedding models (same-dim and cross-dim), verify old index intact, background rebuild progresses, switch back is instant; legacy-install migration on an existing DB.
- [ ] 8.4 Run `openspec validate per-model-embedding-and-resize --strict`.
