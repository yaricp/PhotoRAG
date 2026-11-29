"""
Async model gateway.

All model calls from the pipeline, API endpoints, and AI agent tools must go
through these functions. They never load a model themselves — they either:
  - Submit a Huey task to the appropriate worker process and poll task_results.db, OR
  - Call a provider API via LangChain (vision, OCR, translation, CLIP, embedding).

Mode (local | remote) is read from ai_model_configs in the main DB, falling back to
env-var settings if the DB is unavailable.
"""

import base64
import json
from pathlib import Path
from uuid import uuid4

from loguru import logger

from src.ai.message_content import message_content_text
from src.config import (
    CLIP_Settings,
    Embedding_Settings,
    OCR_Settings,
    TaskQueue_Settings,
    Translation_Settings,
    Vision_Settings,
)
from src.config import Database_Settings as _DB_Settings
from src.pipeline_tracker import run_in_thread
from src.queues.queue_config import read_model_config_from_db
from src.task_notifier import get_notifier

_DB_PATH = _DB_Settings().DATABASE_PATH

_task_queue_settings = TaskQueue_Settings()


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------


async def _wait_result(task_id: str, label: str = "") -> str:
    """
    Wait for a Huey task result via the shared TaskResultNotifier.

    The notifier issues one batched SELECT per poll interval covering all
    in-flight task IDs, so the event loop is never blocked by individual
    synchronous SQLite reads.

    Raises asyncio.TimeoutError when TASK_RESULT_TIMEOUT is exceeded.
    Raises RuntimeError if the task stored an error via save_error().
    """
    tag = f"[{label}] " if label else ""
    logger.debug(f"{tag}Waiting for task {task_id}")
    raw = await get_notifier().wait_for_result(task_id, timeout=_task_queue_settings.TASK_RESULT_TIMEOUT)
    logger.debug(f"{tag}Task {task_id} result received")
    return raw


# ---------------------------------------------------------------------------
# Shared image helpers
# ---------------------------------------------------------------------------


def _encode_image_base64(file_path: str) -> str:
    """Read an image file and return its base64-encoded content."""
    with open(file_path, "rb") as f:
        return base64.b64encode(f.read()).decode("utf-8")


def _build_langchain_vision_model(
    provider: str | None,
    model_name: str,
    api_key: str | None,
    api_url: str | None,
    role: str = "vision",
):
    """Return a LangChain chat model that accepts multimodal (image) messages."""
    p = (provider or "").lower()

    if p == "ollama":
        from src.ollama_policy import OllamaClient

        return OllamaClient(api_url, model_name, role)

    if p == "anthropic":
        from langchain_anthropic import ChatAnthropic

        kwargs = {"model": model_name}
        if api_key:
            kwargs["api_key"] = api_key
        return ChatAnthropic(**kwargs)

    if p in ("google_genai", "google"):
        from langchain_google_genai import ChatGoogleGenerativeAI

        kwargs = {"model": model_name}
        if api_key:
            kwargs["google_api_key"] = api_key
        return ChatGoogleGenerativeAI(**kwargs)

    # Default: OpenAI-compatible
    from langchain_openai import ChatOpenAI

    kwargs = {"model": model_name}
    if api_key:
        kwargs["api_key"] = api_key
    if api_url:
        kwargs["base_url"] = api_url
    return ChatOpenAI(**kwargs)


async def _call_remote_vision(cfg: dict, file_path: str, prompt_text: str, *, document: bool = False) -> str:
    """Call a remote vision-capable LLM with an image and a text prompt."""
    from langchain_core.messages import HumanMessage

    provider = cfg.get("model_provider")
    model_name = cfg.get("model_name", "gpt-4o")
    api_key = cfg.get("api_key")
    api_url = cfg.get("url")

    from src.image_preproc import model_image_url
    from src.ollama_policy import is_local_ollama

    local_ollama = provider == "ollama" and is_local_ollama(api_url)
    if document:
        role = "ollama_document" if local_ollama else "document"
    else:
        role = "ollama_vision" if local_ollama else "vision"
    image_url = await run_in_thread(model_image_url, file_path, role)
    llm = await run_in_thread(_build_langchain_vision_model, provider, model_name, api_key, api_url)
    msg = HumanMessage(
        content=[
            {"type": "image_url", "image_url": {"url": image_url}},
            {"type": "text", "text": prompt_text},
        ]
    )
    logger.debug("[vision/remote] Sending request to model {}", model_name)
    response = await run_in_thread(llm.invoke, [msg])
    logger.debug("[vision/remote] Received response")
    return message_content_text(response.content)


# ---------------------------------------------------------------------------
# CLIP
# ---------------------------------------------------------------------------


def _load_clip_names(path: str, kind: str) -> list[str]:
    """Load remote CLIP candidate names from cache, DB, or bundled defaults."""
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, list):
            names = [str(item).strip() for item in data if str(item).strip()]
            if names:
                return names
    except Exception:
        pass

    try:
        from src.db.database import SessionLocal
        from src.models import TemplateCategory, TemplateTag

        db = SessionLocal()
        try:
            if kind == "tags":
                rows = db.query(TemplateTag).order_by(TemplateTag.id).all()
            else:
                rows = db.query(TemplateCategory).order_by(TemplateCategory.id).all()
            names = [row.name for row in rows if row.name]
            if names:
                logger.info(f"[clip/remote] Loaded {len(names)} {kind} candidates from DB")
                return names
        finally:
            db.close()
    except Exception as exc:
        logger.warning(f"[clip/remote] Could not load {kind} candidates from DB: {exc}")

    backend_root = Path(__file__).resolve().parents[1]
    bundled_paths = (
        [backend_root / "defaults" / "default_tags.json", backend_root / "data" / "tags_names.json"]
        if kind == "tags"
        else [backend_root / "data" / "categories_names.json"]
    )
    for bundled_path in bundled_paths:
        try:
            with open(bundled_path, encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, list):
                names = [str(item).strip() for item in data if str(item).strip()]
                if names:
                    logger.info(f"[clip/remote] Loaded {len(names)} {kind} candidates from {bundled_path}")
                    return names
        except Exception:
            continue

    logger.warning(f"[clip/remote] Could not load bundled {kind} candidates")
    return []


async def _call_remote_clip(cfg: dict, file_path: str, task: str) -> list:
    """Run remote CLIP tagging via a vision LLM."""
    from src.ai.clip_remote import REMOTE_CLIP_MIN_SCORE, RemoteClipTagger
    from src.quality_checks import get_visual_metrics

    provider = cfg.get("model_provider")
    model_name = cfg.get("model_name", "gpt-4o")
    api_key = cfg.get("api_key")
    api_url = cfg.get("url")

    llm = await run_in_thread(
        _build_langchain_vision_model,
        provider,
        model_name,
        api_key,
        api_url,
        **({"role": "clip"} if provider == "ollama" else {}),
    )

    clip_cfg = CLIP_Settings()
    all_tags = _load_clip_names(clip_cfg.TAGS_NAMES_PATH, "tags")
    all_categories = _load_clip_names(clip_cfg.CATEGORIES_NAMES_PATH, "categories")
    if task == "tags" and not all_tags:
        logger.warning("[clip/remote] No tag candidates available; returning []")
        return []
    if task == "categorize" and not all_categories:
        logger.warning("[clip/remote] No category candidates available; returning []")
        return []

    quality_metrics = await run_in_thread(get_visual_metrics, file_path)
    tagger = RemoteClipTagger(
        llm=llm,
        all_tags=all_tags,
        all_categories=all_categories,
        threshold=REMOTE_CLIP_MIN_SCORE,
        image_quality=quality_metrics,
    )

    logger.debug(f"[clip/remote] Running task {task} on model {model_name}")
    if task == "tags":
        result = await run_in_thread(tagger.get_tags, file_path)
        logger.debug(f"[clip/remote] result: {result}")
        logger.debug(f"[clip/remote] task '{task}' completed successfully")
        return result
    elif task == "categorize":
        result = await run_in_thread(tagger.get_categories, file_path)
        logger.debug(f"[clip/remote] result: {result}")
        logger.debug(f"[clip/remote] task '{task}' completed successfully")
        return result
    else:
        logger.warning(f"[clip/remote] Unknown task '{task}', returning []")
        return []


async def call_clip_model(file_path: str, task: str = "tags") -> list:
    """
    Call the CLIP model (local worker or remote vision-LLM tagger).

    task: "tags" | "categorize" | "encode_image"
    Returns deserialized Python list.
    """
    clip_settings = CLIP_Settings()
    cfg = read_model_config_from_db(_DB_PATH, "clip")
    mode = cfg["mode"] if cfg and cfg.get("mode") else clip_settings.CLIP_MODE

    if mode == "local":
        from src.queues.clip_queue import call_local_clip_model

        task_id = str(uuid4())
        logger.debug(f"[clip/{task}] New Async task {task_id} for {file_path}")
        call_local_clip_model(task_id, file_path, task)
        raw = await _wait_result(task_id, label=f"clip/{task}")
        result = json.loads(raw)
        logger.debug(f"[clip/{task}] task {task_id}: got {len(result)} results")
        return result
    else:
        return await _call_remote_clip(cfg or {}, file_path, task)


# ---------------------------------------------------------------------------
# Vision
# ---------------------------------------------------------------------------


async def call_vision_model(file_path: str, prompt_key: str) -> str:
    """
    Generate text from an image (description or document detection).

    prompt_key: "describe_scene" | "is_document"
    Returns the generated text string.
    """
    from src.ai.prompts import get_prompt

    vision_settings = Vision_Settings()
    cfg = read_model_config_from_db(_DB_PATH, "vision")
    mode = cfg["mode"] if cfg and cfg.get("mode") else vision_settings.VISION_MODE

    if mode == "local":
        from src.queues.vision_queue import call_local_vision_model

        task_id = str(uuid4())
        logger.debug(f"[vision/{prompt_key}] Submitting Huey task {task_id} for {file_path}")
        call_local_vision_model(task_id, file_path, prompt_key)
        raw = await _wait_result(task_id, label=f"vision/{prompt_key}")
        text = json.loads(raw).get("text", "")
        logger.debug(f"[vision/{prompt_key}] task {task_id}: {len(text)} chars")
        return text
    else:
        try:
            prompt_text = get_prompt(f"vision_analysis.{prompt_key}")
        except KeyError:
            prompt_text = get_prompt("vision_analysis.describe_scene")
        return await _call_remote_vision(cfg or {}, file_path, prompt_text, document=prompt_key == "is_document")


# ---------------------------------------------------------------------------
# Embedding
# ---------------------------------------------------------------------------


def _apply_embedding_prefix(text: str, model_name: str, purpose: str) -> str:
    """Apply model-specific text prefix before encoding.
    Nomic uses separate document/query prefixes; mxbai recommends a query prefix."""
    if "nomic" in model_name.lower():
        if purpose == "save":
            return f"search_document: {text}"
        if purpose == "search":
            return f"search_query: {text}"
    if "mxbai-embed-large" in model_name.lower() and purpose == "search":
        return f"Represent this sentence for searching relevant passages: {text}"
    return text


def read_embedding_config() -> dict:
    return read_model_config_from_db(_DB_PATH, "embedding") or {}


async def call_embedding_model(text: str, purpose: str = "search", *, config: dict | None = None) -> list[float]:
    """
    Encode text into a normalised embedding vector.

    purpose: "save" | "search"
    Returns list[float].
    """
    emb_settings = Embedding_Settings()
    cfg = read_embedding_config() if config is None else config
    mode = cfg["mode"] if cfg and cfg.get("mode") else getattr(emb_settings, "EMBEDDING_MODE", "local")
    model_name = (cfg and cfg.get("model_name")) or emb_settings.PHOTO_EMBEDDER_MODEL

    # Apply model-specific prefix once, before dispatching to either path
    text = _apply_embedding_prefix(text, model_name, purpose)

    if mode == "local":
        from src.queues.embedding_queue import call_local_embedding_model

        task_id = str(uuid4())
        logger.debug(f"[embedding/{purpose}] Submitting Huey task {task_id}")
        call_local_embedding_model(task_id, text, purpose, model_name)
        raw = await _wait_result(task_id, label=f"embedding/{purpose}")
        result = json.loads(raw)
        logger.debug(f"[embedding/{purpose}] task {task_id}: vector dim={len(result)}")
        return result
    else:
        return await _call_remote_embedding(text, purpose, cfg, emb_settings)


async def _call_remote_embedding(text: str, purpose: str, cfg: dict | None, emb_settings) -> list[float]:
    """Encode text using a LangChain embedding provider. Text arrives pre-prefixed."""
    model_name = (cfg and cfg.get("model_name")) or emb_settings.PHOTO_EMBEDDER_MODEL
    api_key = (cfg and cfg.get("api_key")) or getattr(emb_settings, "EMBEDDING_API_KEY", None)
    api_url = (cfg and cfg.get("url")) or getattr(emb_settings, "EMBEDDING_API_URL", None)
    provider = (cfg and cfg.get("model_provider")) or None

    embedder = await run_in_thread(_build_langchain_embedder, provider, model_name, api_key, api_url)
    vector = await run_in_thread(embedder.embed_query, text)
    logger.debug(f"[embedding/{purpose}] remote vector dim={len(vector)}")
    return vector


def _build_langchain_embedder(provider: str | None, model_name: str, api_key: str | None, api_url: str | None):
    """Return the appropriate LangChain Embeddings object for the given provider."""
    p = (provider or "").lower()

    if p == "ollama":
        from src.ollama_policy import OllamaClient

        return OllamaClient(api_url, model_name, "embedding")

    if p in ("google_genai", "google"):
        from langchain_google_genai import GoogleGenerativeAIEmbeddings

        kwargs = {"model": model_name}
        if api_key:
            kwargs["google_api_key"] = api_key
        return GoogleGenerativeAIEmbeddings(**kwargs)

    if p == "anthropic":
        raise RuntimeError("Anthropic does not provide an embeddings API. Use a different provider.")

    # Default: OpenAI-compatible (openai, together, groq, mistral, custom OpenAI-compat endpoints)
    from langchain_openai import OpenAIEmbeddings

    kwargs = {"model": model_name}
    if api_key:
        kwargs["api_key"] = api_key
    if api_url:
        kwargs["base_url"] = api_url
    return OpenAIEmbeddings(**kwargs)


# ---------------------------------------------------------------------------
# Translation
# ---------------------------------------------------------------------------

_LANG_NAMES: dict[str, str] = {
    "en": "English",
    "ru": "Russian",
    "de": "German",
    "fr": "French",
    "es": "Spanish",
    "it": "Italian",
    "zh": "Chinese",
    "ja": "Japanese",
    "ko": "Korean",
    "pt": "Portuguese",
    "ar": "Arabic",
    "tr": "Turkish",
}


async def _call_remote_translation(
    cfg: dict, text: str, *, backward: bool = False, target_lang: str | None = None
) -> str:
    """Translate text via a LangChain chat model or specialty service (DeepL, LibreTranslate).

    backward=False: translate to target_lang (or DEFAULT_LANGUAGE)
    backward=True:  translate to English (for embedding/search) — target_lang is ignored
    """
    from src.ai.translator_remote import RemoteTranslator
    from src.config import Main_Settings

    provider = cfg.get("model_provider")
    model_name = cfg.get("model_name")
    api_key = cfg.get("api_key")
    api_url = cfg.get("url")

    # Compute the correct target language name upfront — never rely on RemoteTranslator.backward
    if backward:
        tgt_name = "English"
    else:
        lang = target_lang or Main_Settings().DEFAULT_LANGUAGE
        tgt_name = _LANG_NAMES.get(lang, lang.capitalize())

    p = (provider or "").lower()
    if p in ("deepl", "libretranslate"):
        translator = RemoteTranslator(
            provider=p,
            api_key=api_key,
            api_url=api_url,
            tgt_lang=tgt_name,
        )
    else:
        llm = await run_in_thread(
            _build_langchain_vision_model,
            provider,
            model_name or "gpt-4o-mini",
            api_key,
            api_url,
            **({"role": "translator"} if p == "ollama" else {}),
        )
        translator = RemoteTranslator(llm=llm, tgt_lang=tgt_name)

    logger.debug(f"[translation/remote] '{provider or 'LLM'}' → {tgt_name} | model='{model_name or 'default'}'")
    # Always pass backward=False: direction is already encoded in tgt_name
    result = await run_in_thread(translator.translate, text, False)
    logger.debug("[translation/remote] Received {} characters", len(result))
    return result


async def call_translation_model(text: str, backward: bool = False, target_lang: str | None = None) -> str:
    """
    Translate text.

    backward=False: any → user language (forward); target_lang overrides the env-var default
    backward=True:  any → English (for embedding); target_lang is ignored
    Returns translated text string.
    """
    trans_settings = Translation_Settings()
    cfg = read_model_config_from_db(_DB_PATH, "translator")
    mode = cfg["mode"] if cfg and cfg.get("mode") else trans_settings.TRANSLATOR_MODE

    if mode == "local":
        from src.queues.translation_queue import call_local_translation_model

        task_id = str(uuid4())
        direction = "backward" if backward else "forward"
        logger.debug(f"[translation/{direction}] Submitting Huey task {task_id}")
        call_local_translation_model(task_id, text, backward, target_lang)
        raw = await _wait_result(task_id, label=f"translation/{direction}")
        translation = json.loads(raw).get("translation", "")
        logger.debug(f"[translation/{direction}] task {task_id}: {len(translation)} chars")
        return translation
    else:
        return await _call_remote_translation(cfg or {}, text, backward=backward, target_lang=target_lang)


# ---------------------------------------------------------------------------
# OCR
# ---------------------------------------------------------------------------


async def _call_remote_ocr(cfg: dict, file_path: str) -> str:
    """Extract text from an image using a remote vision LLM."""
    from src.ai.ocr_remote import RemoteOCR

    provider = cfg.get("model_provider")
    model_name = cfg.get("model_name", "gpt-4o")
    api_key = cfg.get("api_key")
    api_url = cfg.get("url")

    llm = await run_in_thread(
        _build_langchain_vision_model,
        provider,
        model_name,
        api_key,
        api_url,
        **({"role": "ocr"} if provider == "ollama" else {}),
    )
    ocr = RemoteOCR(llm)
    return await run_in_thread(ocr.extract_text, file_path)


async def call_ocr_model(file_path: str) -> str:
    """
    Extract text from an image file.
    Returns the extracted text (empty string if none found).
    """
    ocr_settings = OCR_Settings()
    cfg = read_model_config_from_db(_DB_PATH, "ocr")
    mode = cfg["mode"] if cfg and cfg.get("mode") else ocr_settings.OCR_MODE

    if mode == "local":
        from src.queues.ocr_queue import call_local_ocr_model

        task_id = str(uuid4())
        logger.debug(f"[ocr] Submitting Huey task {task_id} for {file_path}")
        call_local_ocr_model(task_id, file_path)
        raw = await _wait_result(task_id, label="ocr")
        text = json.loads(raw).get("text", "")
        logger.debug(f"[ocr] task {task_id}: {len(text)} chars")
        return text
    else:
        return await _call_remote_ocr(cfg or {}, file_path)
