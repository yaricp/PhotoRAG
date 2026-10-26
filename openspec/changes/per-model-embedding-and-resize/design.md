## Context

Two independent structural defects share a theme: the system treats images and vectors as uniform, single-instance resources when they are neither.

**Image handling is inconsistent across inference paths.** Local vision resizes to fixed `(448,448)`/`(224,224)` tuples (`config.py:95-96`, `ai/vision.py:55-57`) via PIL `resize()`, which **distorts aspect ratio** and never applies EXIF orientation (`ImageOps.exif_transpose` appears nowhere in the backend). Local CLIP is bounded by open_clip's own preprocess (ViT-B-32 → 224px, `ai/clip.py:253`). Local OCR hands the raw path to EasyOCR (`ai/ocr.py:34`). Every **remote** path — cloud vision (`model_services.py:66-69,114-134`), remote CLIP-as-LLM (`ai/clip_remote.py:46-48,100`), remote OCR (`ai/ocr_remote.py:13-25`) — and therefore Ollama too (which receives the same base64 payloads, `ollama_policy.py:296-312`), does `open(path,'rb') → base64 → data:image/jpeg` of the **full original**, regardless of file size. Consequences: ~33% base64 overhead on multi-megabyte originals, provider payload-limit failures, wasted tokens/bandwidth, phone photos reaching models sideways, and a fixed-square local resize that already loses composition.

**The vector index is a single fixed-dimension table.** `photo_embeddings_vss` is created once with `FLOAT[dim]` (`install.py:469`, `vector_db_services.py:82-85`); `photo_embedding_map` maps `rowid → photo_id` and stores a `model` string (`models.py:110-116`) that **search never uses** (`search_similar_photos`, `vector_db_services.py:226-234`, joins only on rowid). Model changes rebuild only on **dimension mismatch** (`main.py:230`, `main.py:758-762`): switching `nomic-embed-text` (768) → `bge-base` (768) leaves old vectors in place and silently mixes incompatible embedding spaces; switching to a different dimension calls `rebuild_embeddings_vss` (`vector_db_services.py:74-95`), which **drops the table and deletes every map row** — all search breaks until the user re-embeds, and there is no path back to the previous model. There is no bulk re-embed endpoint: the UI tells the user to "run the pipeline again" (`en.json:467`), i.e. re-run vision/CLIP/OCR for everything, while a cheap re-embed-from-existing-text path exists only as an agent tool for explicit photo IDs (`graphs/tools.py:1548`). A `reindex-status` endpoint exists (`main.py:296-314`) but compares global counts, not per-index state.

sqlite-vec supports any number of `vec0` virtual tables in one database file, so per-model indexes are a native capability, not a workaround.

## Goals / Non-Goals

**Goals:**

- One shared, role-aware image-preparation policy applied to every model call; remote and Ollama paths stop shipping full originals; orientation and aspect ratio are handled correctly everywhere.
- One vector index per embedding model; model switches are non-destructive and reversible; search is always scoped to the active model's index; same-dimension model changes are detected correctly.
- A cheap, visible bulk re-embed that reuses already-computed photo text, replacing the "rerun the whole pipeline" guidance.
- Existing installations migrate without data loss where possible.

**Non-Goals:**

- Redesigning the embedding text format or the search UX.
- Changing OCR accuracy work (tiling, multi-scale OCR) — OCR stays exempt from downscaling; only shared orientation handling may apply.
- Quantization / ANN parameter tuning beyond current vec0 usage.
- The setup wizard and onboarding (companion change `guided-wizard-onboarding`).

## Decisions

**D1. One preprocessing helper, called at the boundary of every image-model invocation.**
A single module (e.g. `backend/src/image_preproc.py`) exposes `prepare_for_model(file_path, role) -> (bytes, mime, was_resized)`:

- Open with PIL, apply `ImageOps.exif_transpose` (orientation fix applies to **all** roles, including OCR input preparation where it does not reduce resolution).
- If the longest side exceeds the role cap, downscale **aspect-preserving** (`Image.thumbnail`) and re-encode as JPEG quality ~90.
- If the file is already within the cap, return the original bytes untouched — no decode/re-encode round trip, no generational JPEG loss.
- Output is what gets base64-encoded; the `data:image/jpeg` prefix is replaced by a real MIME type derived from the source format (HEIC/WebP/PNG handled correctly).

Role caps (configurable in `config.py` alongside the existing `RESIZE_FOR_*` settings):

| Role | Cap (longest side) | Rationale |
|---|---|---|
| `clip` (tags/categories) | 768 px | local CLIP sees ≤224 px; LLM-tagger path needs a little more |
| `vision` (description, document detection) | 1536 px | 3×+ the accepted local 448 px baseline; within provider sweet spots |
| `ocr` | **no downscale** | small text is the only real casualty of downscaling |
| `agent` (chat image input, if any) | 1536 px | same as vision |

**D2. Remote and Ollama paths use the helper; local paths keep their own resize but get fixed.**
`_call_remote_vision` (`model_services.py:123`), `RemoteClipTagger._classify` (`clip_remote.py:100`), and the Ollama image path route through `prepare_for_model` before base64. Local vision (`ai/vision.py:52-57`) stops stretching to a fixed square: it applies the same aspect-preserving fit (to `RESIZE_FOR_DESCRIPTION`/`RESIZE_FOR_DETECTION` budgets, reinterpreted as **max-side budgets** rather than exact tuples) plus EXIF orientation. Local CLIP is untouched (open_clip's preprocess already bounds it); local OCR is untouched beyond receiving an oriented file.

**D3. One vec0 table per embedding model, named from a validated model slug.**
Table name: `photo_embeddings_vss_<slug>` where `<slug>` is the lowercased model name with non-`[a-z0-9-]` characters replaced by `-`, truncated to a safe length. Table names cannot be parameterized in SQL, so the slug is derived through a strict whitelist regex and the final name is validated against `^photo_embeddings_vss_[a-z0-9-]+$` before any DDL/DML interpolation. Two models with the same dimension still get separate tables — the index key is **model identity**, not dimension.

**D4. The embedding map becomes model-scoped; search targets only the active index.**
`photo_embedding_map` gains a `model_key` column (the same slug) and a `unique(photo_id, model_key)` constraint. `store_photo_embedding` deletes only rows for the same `(photo_id, model_key)` — vectors for other models survive. `search_similar_photos` resolves the active model's slug from the model config, queries `photo_embeddings_vss_<slug>` joined to map rows filtered by `model_key`, and never sees another model's vectors. The `_scaled_threshold` behavior (`vector_db_services.py:200-204`) is preserved per index.

**D5. An index registry table tracks what exists.**
A new `embedding_indexes` table: `model_key` (PK), `model_name`, `dimension`, `created_at`, `photo_count` (maintenance cache), `status` (`building` | `ready`). Creation is idempotent; the registry is the source of truth for "which indexes exist" and drives the Models page list and retention UI. On startup, the lifespan cross-checks the registry against `sqlite_master` and repairs drift (missing table → mark not-ready; orphan table → register or drop per policy).

**D6. Model switches are non-destructive; dimension no longer triggers destruction.**
`PUT /api/models/embedding` (`main.py:727+`) no longer calls `rebuild_embeddings_vss`. Instead: ensure the target model's table exists (create via registry); if the index is absent or incomplete, mark it `building` and enqueue background re-embed; the **active** search index is whatever the current config's model points to. Switching back to a model with a `ready` index is instant with no re-embedding. The old `rebuild_embeddings_vss` drop-everything path is retired (kept only behind an explicit "reset index" action, D8).

**D7. Background re-embed reuses existing photo text and runs through the bounded queue.**
A bulk action enumerates photos that have a description and lack a vector **in the active index**, and enqueues `final_embedding_task(photo_id)` per photo (`tasks/embedding_tasks.py:75` — it already rebuilds text via `build_photo_text_for_embedding` and stores via `store_photo_embedding`; no vision/CLIP/OCR is re-run). Enqueueing goes through the existing shared admission queue (`pipeline_queue.enqueue_photo_run` / retryable-tasks machinery) so concurrency limits and the Processing view apply unchanged; the run is recorded with a distinct source (e.g. `reindex`) in `PipelineRun.source` (`models.py:296`). Progress is visible on the Processing tab; the Models page shows `indexed/total` for the active index (generalizing the current `reindex-status` endpoint to be per-model).

**D8. Retention is explicit, never automatic.**
Indexes for models no longer configured are **kept**, listed on the Models page with their photo counts, and deletable by the user ("Remove index for model X"). No automatic pruning — a user who switches models back and forth must not lose work implicitly. A "Reset and rebuild" action per index drops the table, clears matching map rows, and re-enqueues re-embed (the explicit successor of today's destructive rebuild).

**D9. Migration maps the legacy table to the pre-change active model.**
On first startup after upgrade: if `photo_embeddings_vss` exists, read the distinct `model` values from `photo_embedding_map`; pick the model from the current embedding config (falling back to the most frequent value); derive its slug; `ALTER`-rename the legacy table to `photo_embeddings_vss_<slug>`; backfill `model_key` on all map rows; register the index as `ready`. If the map holds multiple models (the mixed-space bug's residue), rows are assigned per their stored `model` value and, where the same `photo_id` appears under several models, only the row matching the active config's model is kept; duplicates are dropped from the map (their vectors become unreachable and are cleaned on next per-photo re-embed). `install.py` creates the registry table for fresh installs; the legacy flat table is no longer created.

**D10. The agent reindex tool converges on the same bulk path.**
`reindex_photos` (`graphs/tools.py:1548`) keeps its per-ID signature but delegates to the same enqueue mechanism with a `reindex` source, so agent-triggered and UI-triggered rebuilds behave identically (bounded queue, Processing visibility, per-model map writes).

## Risks / Trade-offs

- **Slug collisions** — two different model names reducing to the same slug (e.g. `My Model_v2` and `my-model-v2`). Mitigation: include a short hash suffix in the slug when a collision is detected at registry time; the registry, not the name, is authoritative.
- **Disk growth** — each index costs roughly `dimension × 4 bytes × photos` (768-dim × 100k photos ≈ 300 MB). Accepted with explicit retention UI (D8) rather than automatic deletion.
- **Migration edge cases** — mixed-model map residue (D9) means some photos lose vectors until re-embed; the Models page surfaces this via the per-index count mismatch and offers the bulk rebuild.
- **EXIF transpose on OCR** — rotating before EasyOCR changes inputs for existing installs; net effect is expected to be positive (sideways text was worse), but it is a behavior change worth a note in release notes.
- **Re-embed load** — bulk re-embed of a large library against a remote provider costs money and time; it is always user-initiated, bounded by the shared queue, and cancellable through existing pause/interruption mechanics.
- **Table-name validation bugs** — the strictest failure mode is a rejected (not interpolated) name; tests cover the whitelist and the collision path.
