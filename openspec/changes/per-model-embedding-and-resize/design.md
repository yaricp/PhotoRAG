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

**D3. Each embedding configuration has its own vec0 table.**
The table name is photo_vec_<sha256>, derived from the model name, runtime, provider and endpoint. Credentials and similarity thresholds are excluded from the identity. Two models with the same dimension use separate tables.

**D4. The photo ID is the vector row ID.**
Writes replace the vector for that photo in the selected table. Semantic search uses the same configuration snapshot to encode the query and choose the table. Search uses a cutoff for the active model. Gemini embedding-001 applies an absolute cutoff plus a distance window around the closest candidate. Manual cutoffs take precedence and are restored when switching back to their model.

**D5. Index metadata for retention controls.**
The automatic indexing path derives the table name from the configuration and checks SQLite for the table. A named registry with counts and timestamps is planned for the index management UI.

**D6. Model switches preserve existing indexes.**
The model settings and missing-vector jobs commit together. The first successful vector write creates a table using the actual output dimension. A complete target index is available immediately.

**D7. Background indexing uses stored photo text.**
The bounded queue admits photos with a stored description and a missing vector. Each job rechecks coverage before encoding. The Processing page shows the jobs and the coverage notice shows how many eligible photos are already indexed.

**D8. Retention is explicit.**
Inactive indexes are retained across model switches. A collapsed Search indexes section under the embedding model settings lists each provider and model with active or saved state and coverage. Active rows show readiness or rebuild progress. Row actions require confirmation. Deletion applies only to an inactive index. Rebuilding an active index writes to a separate table and swaps the replacement into use atomically on success. Search continues against the original table while rebuilding and after a rebuild failure.

**D9. Legacy migration uses the configuration known at upgrade.**
The latest valid legacy vector for each photo with a matching recorded model is copied into the active model’s table. The legacy table remains available for recovery. Rows for other model names are retained there because legacy metadata does not identify their providers or endpoints. Missing vectors in the active index follow the normal background indexing path.

**D10. The agent reindex tool converges on the same bulk path.**
`reindex_photos` (`graphs/tools.py:1548`) keeps its per-ID signature but delegates to the same enqueue mechanism with a `reindex` source, so agent-triggered and UI-triggered rebuilds behave identically (bounded queue, Processing visibility, per-model map writes).

## Risks / Trade-offs

- **Disk growth** — each index costs roughly `dimension × 4 bytes × photos` (768-dim × 100k photos ≈ 300 MB). Accepted with explicit retention UI (D8) rather than automatic deletion.
- **Migration coverage** — rows with incomplete legacy model identity stay in the legacy table. The coverage notice reflects any missing vectors in the active index.
- **EXIF transpose on OCR** — rotating before EasyOCR changes inputs for existing installs; net effect is expected to be positive (sideways text was worse), but it is a behavior change worth a note in release notes.
- **Re-embed load** — switching to a remote provider may incur API costs for missing vectors. The shared queue bounds concurrent work.

## Resize benchmark evidence

See [the local Ollama resize experiment](ollama-resize-benchmark.md) for measured timings and qualitative comparisons. Treat 768 px as a candidate for scene descriptions pending validation with application prompts.

Use a shared task policy across providers. Keep the planned 1536 px cloud description budget and validate 768 px for local Ollama scene descriptions. Allow measured overrides by model or runtime. Built-in models retain their native preprocessing with upright, proportional inputs. OCR retains full resolution.
