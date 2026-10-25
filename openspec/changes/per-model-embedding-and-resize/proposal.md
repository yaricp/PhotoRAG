## Why

Two structural problems limit quality and operability behind the scenes. First, every remote inference path (cloud providers and Ollama-over-HTTP) sends the **full original photo** base64-encoded — no downscale, no EXIF orientation fix, aspect-distorting fixed resizes on the local vision path — which wastes bandwidth and tokens, risks provider payload limits, and yields inconsistent image quality across local and remote modes. Second, the vector search index is a **single fixed-dimension VSS table**: changing the embedding model either silently mixes incompatible vector spaces (same dimension, different model) or drops every vector and forces a full, slow re-embed with no way back (different dimension). Neither problem is visible in the UI, but both degrade search quality and make model changes risky.

## What Changes

- Add a shared **image preprocessing helper** applied on all remote and Ollama inference paths **except OCR**: EXIF orientation applied, aspect-ratio-preserving downscale to role-specific maximum dimensions (tags/categories ~768px, vision/description ~1536px, OCR keeps the original), skip re-encoding for already-small files, high-quality JPEG re-encode only when downscaling is required.
- Fix the local vision path: aspect-preserving fit instead of stretching every photo into a fixed square, and EXIF orientation applied before inference.
- Replace the single `photo_embeddings_vss` table with **per-model vector tables**: one vec0 table per embedding model (safe table-name derivation), a model-scoped embedding map, a registry of existing indexes, and search that always targets the active model's table.
- Make embedding-model changes **non-destructive**: switching to a model that already has an index is instant; switching to a new model builds its index in the background while old indexes remain intact; switching back to a previous model requires no re-embedding.
- Fix the same-dimension/different-model bug: model changes are detected by model identity, not just dimension, and search never mixes vectors from different models.
- Add a **bulk re-embed endpoint** that rebuilds vectors from already-computed photo text (description, tags, categories, location) without re-running vision/CLIP/OCR, reported through the existing Processing view; replaces the current "run the whole pipeline again" guidance.
- Add a **reindex status per active index** (indexed vs. total for the active model) and an explicit index cleanup/retention control.
- Migrate existing single-table data to the per-model scheme on upgrade.

## Capabilities

### New Capabilities
- `image-preprocessing`: Consistent, role-aware image preparation for model inference across local, remote, and Ollama paths (orientation, aspect-preserving downscale, OCR exception, correct MIME typing).
- `embedding-index-management`: Per-model vector indexes — creation, non-destructive model switching, background rebuild, bulk re-embedding from stored text, and retention.

## Impact

- `backend/src/model_services.py`, `backend/src/ai/clip_remote.py`, `backend/src/ai/ocr_remote.py` (OCR exempt but benefits from orientation fix only where safe), `backend/src/ollama_policy.py` — shared preprocessing hook.
- `backend/src/ai/vision.py`, `backend/src/config.py` — aspect-preserving local resize settings.
- `backend/src/vector_db_services.py` — core rewrite: per-model tables, registry, model-scoped search, non-destructive switch.
- `backend/src/models.py` — embedding-map model scoping; index registry table.
- `backend/src/main.py` — model-change endpoint, lifespan startup check, bulk re-embed endpoint, reindex-status per index.
- `backend/src/install.py`, `backend/src/db_service.py` — migration and table references.
- `backend/src/graphs/tools.py` — agent reindex tool aligns with the new bulk path.
- `frontend/src/pages/ModelsPage.tsx` — replace "run the pipeline again" with rebuild status/progress and index management.
- Existing tests for vector search, model change, pipeline; new tests for preprocessing and per-model index behavior.
