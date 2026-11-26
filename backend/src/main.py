import json
import os
import shutil
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Dict, List, Optional

from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from langchain_core.messages import HumanMessage
from loguru import logger
from pydantic import BaseModel

from src.config import Api_Settings
from src.db.database import Session, SessionLocal
from src.db_service import (
    create_history_action,
    create_template_category,
    create_template_tag,
    delete_duplicate_record,
    delete_folder_scanner,
    delete_photo,
    delete_template_category,
    delete_template_tag,
    get_all_cameras,
    get_all_categories,
    get_all_folder_scanners,
    get_all_geopositions,
    get_all_jobs,
    get_all_model_configs,
    get_all_model_states,
    get_all_photos,
    get_all_prompts,
    get_all_settings,
    get_all_tags,
    get_all_template_categories,
    get_all_template_tags,
    get_all_watchers,
    get_available_dates,
    get_duplicate_groups,
    get_history_actions,
    get_job_by_photo_id,
    get_model_config,
    get_photo_by_id,
    get_photo_is_trash,
    get_photos_by_issue_type,
    get_photos_by_vector,
    get_quality_summary,
    get_setting,
    link_photo_category,
    link_photo_tag,
    mark_photo_as_trash,
    perform_undo,
    seed_prompts_from_json,
    set_photo_is_doc,
    set_setting,
    unlink_photo_category,
    unlink_photo_tag,
    unmark_photo_as_trash,
    update_model_config,
    update_photo_fields,
    update_prompt,
    update_template_category,
    update_template_tag,
)
from src.deps import get_db
from src.graphs.ai_agent import app as agent_app
from src.models import AppSetting, PhotoDuplicate
from src.queues.folder_scan_queue import start_folder_scanner_task
from src.schemas import (
    AIModelConfigResponse,
    AIModelConfigUpdate,
    AppSettingSchema,
    ChatRequest,
    ChatResponse,
    FolderScannerRequest,
    HistoryActionSchema,
    PaginatedResponse,
    PhotoCategoryLink,
    PhotoCategoryResponse,
    PhotoFlagsUpdate,
    PhotoSearchResult,
    PhotoTagLink,
    PhotoTagResponse,
    PhotoUpdate,
    PipelineRunPageResponse,
    PipelineTaskSchema,
    PromptResponse,
    PromptUpdate,
    QueryRequest,
    TemplateCategoryCreate,
    TemplateCategoryResponse,
    TemplateCategoryUpdate,
    TemplateTagCreate,
    TemplateTagResponse,
    TemplateTagUpdate,
    Watcher,
    WatchRequest,
)
from src.schemas import (
    Camera as CameraSchema,
)
from src.schemas import (
    Category as CategorySchema,
)
from src.schemas import (
    FolderScanner as FolderScannerSchema,
)
from src.schemas import (
    FolderScannerProgress as FolderScannerProgressSchema,
)
from src.schemas import (
    GeoPosition as GeoPositionSchema,
)
from src.schemas import (
    Job as JobSchema,
)
from src.schemas import (
    Photo as PhotoSchema,
)
from src.schemas import (
    Tag as TagSchema,
)
from src.task_notifier import get_notifier
from src.tasks.embedding_tasks import final_embedding_task
from src.utils import archive_photos_to_zip
from src.watcher_service import WatcherService

watcher_service = WatcherService()


@asynccontextmanager
def _eager_load_chat_model() -> None:
    """Background thread: warm up the local chat model at startup."""
    try:
        from src.ai.registry import registry as _registry

        _ = _registry.chat_model
    except Exception as exc:
        logger.error(f"[startup] Chat model warmup failed: {exc}")


async def lifespan(app: FastAPI):
    import asyncio

    from src.db.database import engine
    from src.pipeline_queue import enqueue_startup_retries, initialize_queue, run_scheduler

    pipeline_owner = initialize_queue(engine)
    try:
        startup_retries = enqueue_startup_retries()
        if startup_retries["queued_photos"]:
            logger.info(
                "[startup] Queued retry work for "
                f"{startup_retries['queued_photos']} photo(s), {startup_retries['queued_tasks']} task(s)"
            )
    except Exception:
        logger.exception("[startup] Could not enqueue unfinished pipeline tasks")
    scheduler = asyncio.create_task(run_scheduler())
    db = SessionLocal()
    try:
        watcher_service.start_all(db)

        # Folder scans selected in the setup wizard are staged before the backend
        # starts. Enqueue them only after existing watchers have been restored.
        try:
            pending_scans = get_setting(db, "pending_folder_scans")
            if pending_scans:
                try:
                    payload = json.loads(pending_scans)
                    scan_paths = payload.get("scans", []) if isinstance(payload, dict) else []
                    if not isinstance(scan_paths, list):
                        logger.warning("[startup] Pending folder scans have an invalid format")
                        scan_paths = []
                except (TypeError, json.JSONDecodeError):
                    logger.warning("[startup] Could not parse pending folder scans")
                    scan_paths = []

                failed_paths = []
                for path in scan_paths:
                    if not isinstance(path, str) or not path.strip():
                        logger.warning("[startup] Skipping invalid pending folder scan path: {!r}", path)
                        continue
                    try:
                        result = start_folder_scanner_task(path)
                        if result is False:
                            logger.warning("[startup] Could not enqueue folder scan for {!r}", path)
                            failed_paths.append(path)
                    except Exception:
                        logger.exception("[startup] Could not enqueue folder scan for {!r}", path)
                        failed_paths.append(path)

                if failed_paths:
                    set_setting(db, "pending_folder_scans", json.dumps({"scans": failed_paths}))
                else:
                    db.query(AppSetting).filter(AppSetting.key == "pending_folder_scans").delete(
                        synchronize_session=False
                    )
                    db.commit()
        except Exception as exc:
            db.rollback()
            logger.warning(f"[startup] Could not enqueue pending folder scans: {exc}")

        # Apply installer bootstrap (language choice written by NSIS on Windows)
        try:
            from src.bootstrap import apply_bootstrap_settings

            apply_bootstrap_settings(db)
        except Exception as exc:
            logger.warning(f"[startup] Bootstrap read failed (non-fatal): {exc}")

        # Seed prompts table from prompts.json for new rows (idempotent — user edits preserved)
        try:
            from pathlib import Path

            _prompts_json = Path(__file__).parent.parent / "prompts" / "prompts.json"
            seeded = seed_prompts_from_json(db, _prompts_json)
            if seeded:
                logger.info(f"[startup] Seeded {seeded} new prompt(s) from prompts.json")
        except Exception as exc:
            logger.warning(f"[startup] Could not seed prompts (table may not exist yet — run install): {exc}")

        # Ensure fresh remote-only installs also have template tags and remote CLIP
        # candidate name files. This repairs existing installs where init-db seeded
        # categories but skipped template_tags.
        try:
            from src.install import seed_template_vocabularies

            seed_template_vocabularies(db)
        except Exception as exc:
            logger.warning(f"[startup] Could not ensure template vocabularies: {exc}")

        try:
            from sqlalchemy import text

            from src.embedding_indexes import finalize_rebuild, remember_index
            from src.pipeline_queue import enqueue_missing_embeddings
            from src.vector_db_services import embedding_config_dict, migrate_legacy_index

            db.rollback()
            db.execute(text("BEGIN IMMEDIATE"))
            config = embedding_config_dict(get_model_config(db, "embedding"))
            remember_index(db, config)
            migrate_legacy_index(db, config)
            finalize_rebuild(db)
            enqueue_missing_embeddings(db, config)
            db.commit()
        except Exception:
            db.rollback()
            logger.exception("[startup] Could not schedule missing embeddings")

        yield
    finally:
        try:
            watcher_service.stop_all(db)
        finally:
            scheduler.cancel()
            await asyncio.gather(scheduler, return_exceptions=True)
            try:
                get_notifier().stop_all()
            finally:
                db.close()
                engine.dispose()
                pipeline_owner.close()


app = FastAPI(
    title="Photo Describer MVP",
    description="AI photo analyzer that detects objects, locations, and generates descriptions.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5173",
        "http://localhost:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/system/status/", tags=["System"])
def get_system_status_endpoint(db: Session = Depends(get_db)):
    logger.info("Getting system status")
    states = get_all_model_states(db)
    logger.info(f"System status: {states}")

    from src.ai.registry import registry as _registry

    chat_config = get_model_config(db, "chat")
    chat_mode = chat_config.mode if chat_config else "local"
    # Remote chat model is available immediately (no warm-up); local requires the model to be loaded
    chat_ready = chat_mode == "remote" or _registry._chat_model is not None

    return {
        "ready": all(s.status == "ready" for s in states),
        "chat_ready": chat_ready,
        "models": [{"name": s.name, "status": s.status} for s in states],
    }


@app.get("/api/system/reindex-status/", tags=["System"])
def get_reindex_status_endpoint(db: Session = Depends(get_db)):
    """Report coverage and the latest reindex outcomes for photos still missing a vector."""
    from sqlalchemy import func

    from src.models import PipelineRun
    from src.pipeline_queue import ACTIVE, EMBEDDING_REINDEX_SOURCE
    from src.vector_db_services import eligible_photos, embedding_config_dict, missing_embeddings

    config = embedding_config_dict(get_model_config(db, "embedding"))
    total = eligible_photos(db).count()
    missing_photos = missing_embeddings(db, config)
    missing = missing_photos.count()
    active = failed = 0
    if missing:
        latest_ids = (
            db.query(func.max(PipelineRun.id))
            .filter(
                PipelineRun.source == EMBEDDING_REINDEX_SOURCE,
                PipelineRun.photo_id.in_(missing_photos.statement),
            )
            .group_by(PipelineRun.photo_id)
        )
        outcomes = dict(
            db.query(PipelineRun.status, func.count(PipelineRun.id))
            .filter(PipelineRun.id.in_(latest_ids.statement))
            .group_by(PipelineRun.status)
            .all()
        )
        active = sum(outcomes.get(status, 0) for status in ACTIVE)
        failed = outcomes.get("completed-with-errors", 0)
    return {
        "needed": missing > 0,
        "total": total,
        "indexed": total - missing,
        "state": "ready" if not missing else "indexing" if active else "incomplete",
        "failed": failed,
    }


@app.get("/api/embedding-indexes/", tags=["Models"])
def list_embedding_indexes_endpoint(db: Session = Depends(get_db)):
    from src.embedding_indexes import list_indexes
    from src.vector_db_services import embedding_config_dict

    return list_indexes(db, embedding_config_dict(get_model_config(db, "embedding")))


@app.delete("/api/embedding-indexes/{key}", tags=["Models"])
def delete_embedding_index_endpoint(key: str, db: Session = Depends(get_db)):
    from sqlalchemy import text

    from src.embedding_indexes import remove_index
    from src.vector_db_services import embedding_config_dict

    with db.begin():
        db.execute(text("BEGIN IMMEDIATE"))
        try:
            remove_index(db, embedding_config_dict(get_model_config(db, "embedding")), key)
        except LookupError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
    return {"deleted": True}


@app.post("/api/embedding-indexes/{key}/rebuild", tags=["Models"], status_code=202)
def rebuild_embedding_index_endpoint(key: str, db: Session = Depends(get_db)):
    from sqlalchemy import text

    from src.embedding_indexes import start_rebuild
    from src.vector_db_services import embedding_config_dict

    with db.begin():
        db.execute(text("BEGIN IMMEDIATE"))
        try:
            start_rebuild(db, embedding_config_dict(get_model_config(db, "embedding")), key)
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
    return {"accepted": True}


@app.get("/api/system/tesseract/", tags=["System"])
def get_tesseract_status():
    path = shutil.which("tesseract")
    return {
        "available": path is not None,
        "path": path,
        "ocr_mode": os.environ.get("OCR_MODE", "local"),
    }


@app.post("/api/watchers/", tags=["Watchers"], response_model=Watcher)
def trigger_directory_watch_endpoint(request: WatchRequest, db: Session = Depends(get_db)):
    logger.info(f"Received watch request for path: {request.path}")
    watcher = watcher_service.start_watcher(db, request.path, request.destination_path)
    return watcher


@app.get("/api/watchers/", tags=["Watchers"], response_model=List[Watcher])
def get_watchers_endpoint(db: Session = Depends(get_db)) -> List[Watcher]:
    logger.info("Getting watchers")
    watchers = get_all_watchers(db)
    logger.info(f"Watchers found in DB: {watchers}")
    return watchers


@app.delete("/api/watchers/{watcher_id}", tags=["Watchers"])
def delete_watcher_endpoint(watcher_id: int, db: Session = Depends(get_db)) -> None:
    logger.info(f"Deleting watcher: {watcher_id}")
    del_watcher = watcher_service.stop_watcher(watcher_id, db)
    return del_watcher


@app.get("/api/stream/")
def sse_event_stream_endpoint():
    # Will yield Async generator for SSE UI updates
    return {"status": "stream_placeholder"}


@app.post("/api/photos/archive", tags=["Photos"])
def archive_photos_endpoint(
    body: dict,
    db: Session = Depends(get_db),
) -> dict:
    photo_ids: list = body.get("photo_ids", [])
    if not photo_ids:
        raise HTTPException(status_code=422, detail="photo_ids is required")
    from pathlib import Path

    settings = Api_Settings()
    root = Path(settings.DEFAULT_FOLDER) if hasattr(settings, "DEFAULT_FOLDER") else Path.home()
    zip_path = str(root / "MyPhotoArchive.zip")
    file_paths = []
    found_ids = []
    skipped_ids = []
    for pid in photo_ids:
        photo = get_photo_by_id(db, pid)
        if not photo:
            skipped_ids.append(pid)
            continue
        file_paths.append(photo.file_path)
        found_ids.append(pid)
    original_paths, _ = archive_photos_to_zip(file_paths, zip_path)
    # mark as archived in DB
    newly_archived_ids = []
    for pid in found_ids:
        photo = get_photo_by_id(db, pid)
        if photo and not photo.is_archived:
            photo.is_archived = True
            newly_archived_ids.append(pid)
    db.commit()
    if original_paths:
        create_history_action(
            db,
            action_type="archive_photos",
            photo_ids=found_ids,
            params={"zip_path": zip_path},
            undo_data={
                "zip_path": zip_path,
                "original_paths": original_paths,
                "newly_archived_ids": newly_archived_ids,
            },
        )
    return {
        "archived": len(original_paths),
        "skipped": len(skipped_ids),
        "zip_path": zip_path,
    }


@app.get("/api/photos/{photo_id}", tags=["Photos"], response_model=PhotoSchema)
def get_photo_endpoint(
    photo_id: int,
    db: Session = Depends(get_db),
) -> PhotoSchema:
    logger.info(f"Getting photo: {photo_id}")
    photo = get_photo_by_id(db, photo_id)
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")
    result = PhotoSchema.model_validate(photo)
    result.is_trash = get_photo_is_trash(db, photo_id)
    return result


@app.get("/api/photos/", tags=["Photos"], response_model=PaginatedResponse[PhotoSchema])
def get_photos_endpoint(
    skip: int = Query(0, alias="skip"),
    limit: int = Query(50, alias="limit"),
    sort_by: str = Query("created_at", alias="sort_by"),
    sort_order: str = Query("desc", alias="sort_order"),
    category_ids: Optional[list[int]] = Query(None, alias="category_ids"),
    tag_ids: Optional[list[int]] = Query(None, alias="tag_ids"),
    camera_id: Optional[int] = Query(None, alias="camera_id"),
    geoposition_id: Optional[int] = Query(None, alias="geoposition_id"),
    is_doc: Optional[bool] = Query(None, alias="is_doc"),
    year: Optional[int] = Query(None, alias="year"),
    month: Optional[int] = Query(None, alias="month"),
    day: Optional[int] = Query(None, alias="day"),
    db: Session = Depends(get_db),
) -> PaginatedResponse[PhotoSchema]:
    logger.info("Getting all photos")
    photos, total = get_all_photos(
        db,
        skip=skip,
        limit=limit,
        sort_by=sort_by,
        sort_order=sort_order,
        category_ids=category_ids,
        tag_ids=tag_ids,
        camera_id=camera_id,
        geoposition_id=geoposition_id,
        is_doc=is_doc,
        year=year,
        month=month,
        day=day,
    )
    return PaginatedResponse(items=photos, total=total, page=(skip // limit) + 1 if limit > 0 else 1, size=limit)


@app.get("/api/photos/available-dates/", tags=["Photos"])
def get_available_dates_endpoint(
    category_ids: Optional[list[int]] = Query(None),
    tag_ids: Optional[list[int]] = Query(None),
    camera_id: Optional[int] = Query(None),
    geoposition_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
) -> List[Dict[str, int]]:
    return get_available_dates(
        db,
        category_ids=category_ids,
        tag_ids=tag_ids,
        camera_id=camera_id,
        geoposition_id=geoposition_id,
    )


@app.get("/api/duplicates/", tags=["Photos"])
def get_duplicates_endpoint(db: Session = Depends(get_db)) -> dict:
    return get_duplicate_groups(db)


@app.delete("/api/duplicates/{record_id}", tags=["Photos"])
def delete_duplicate_record_endpoint(record_id: int, db: Session = Depends(get_db)) -> dict:
    import os

    record = db.query(PhotoDuplicate).filter_by(id=record_id).first()
    if not record:
        raise HTTPException(status_code=404)
    if record.match_type == "exact" and record.duplicate_file_path:
        if os.path.exists(record.duplicate_file_path):
            os.remove(record.duplicate_file_path)
            logger.info(f"Deleted duplicate file from disk: {record.duplicate_file_path}")
    delete_duplicate_record(db, record_id)
    return {"id": record_id}


@app.get("/api/garbage/", tags=["Garbage"])
def get_garbage_summary_endpoint(db: Session = Depends(get_db)) -> dict:
    return {"counts": get_quality_summary(db)}


@app.get("/api/garbage/{issue_type}/photos/", tags=["Garbage"])
def get_garbage_photos_endpoint(
    issue_type: str,
    skip: int = Query(0),
    limit: int = Query(20),
    db: Session = Depends(get_db),
) -> PaginatedResponse[PhotoSchema]:
    photos, total = get_photos_by_issue_type(db, issue_type, skip=skip, limit=limit)
    return PaginatedResponse(
        items=photos,
        total=total,
        page=(skip // limit) + 1 if limit > 0 else 1,
        size=limit,
    )


@app.delete("/api/garbage/{photo_id}/issues", tags=["Garbage"])
def unmark_garbage_endpoint(photo_id: int, db: Session = Depends(get_db)) -> dict:
    from src.models import PhotoQualityIssue as QI

    deleted = db.query(QI).filter(QI.photo_id == photo_id).delete(synchronize_session=False)
    db.commit()
    return {"photo_id": photo_id, "removed": deleted > 0}


@app.delete("/api/photos/{photo_id}", tags=["Photos"], response_model=PhotoSchema)
def delete_photo_endpoint(photo_id: int, db: Session = Depends(get_db)) -> PhotoSchema:
    import os

    photo = get_photo_by_id(db, photo_id)
    if not photo:
        raise HTTPException(status_code=404)
    file_path = photo.file_path
    deleted_photo = delete_photo(db, photo_id)
    if not deleted_photo:
        raise HTTPException(status_code=404)
    if file_path and os.path.exists(file_path):
        os.remove(file_path)
        logger.info(f"Deleted file from disk: {file_path}")
    return deleted_photo


@app.post("/api/search/", tags=["Photos"], response_model=List[PhotoSearchResult])
async def search_photos_endpoint(
    request: QueryRequest,
    db: Session = Depends(get_db),
) -> List[PhotoSearchResult]:
    """Search photos by vector, returns results sorted by distance (most relevant first)."""
    logger.info(f"Received search request for text: {request.text_query}")
    pairs = await get_photos_by_vector(db, request.text_query, request.k)
    result = []
    for photo, distance in pairs:
        item = PhotoSearchResult(
            photo=PhotoSchema.model_validate(photo),
            distance=round(distance, 4),
        )
        item.photo.is_trash = get_photo_is_trash(db, photo.id)
        result.append(item)
    return result


@app.get("/api/tags/", tags=["Metadata"], response_model=List[TagSchema])
def get_tags_endpoint(db: Session = Depends(get_db)) -> List[TagSchema]:
    return get_all_tags(db)


@app.get("/api/categories/", tags=["Metadata"], response_model=List[CategorySchema])
def get_categories_endpoint(db: Session = Depends(get_db)) -> List[CategorySchema]:
    return get_all_categories(db)


@app.get("/api/cameras/", tags=["Metadata"], response_model=List[CameraSchema])
def get_cameras_endpoint(db: Session = Depends(get_db)) -> List[CameraSchema]:
    return get_all_cameras(db)


@app.get("/api/geopositions/", tags=["Metadata"], response_model=List[GeoPositionSchema])
def get_geopositions_endpoint(db: Session = Depends(get_db)) -> List[GeoPositionSchema]:
    return get_all_geopositions(db)


@app.post("/api/chat/", tags=["Agent"], response_model=ChatResponse)
async def chat_with_agent_endpoint(request: ChatRequest) -> ChatResponse:
    """Chat with the AI photo assistant"""
    from uuid import uuid4

    thread_id = request.thread_id or str(uuid4())
    logger.info(f"Received chat message: {request.message} (thread_id: {thread_id})")

    inputs = {"messages": [HumanMessage(content=request.message)]}

    async def _invoke(tid: str):
        config = {"configurable": {"thread_id": tid}}
        return await agent_app.ainvoke(inputs, config), tid

    try:
        result, thread_id = await _invoke(thread_id)
    except Exception as exc:
        exc_str = str(exc).lower()
        # Corrupted checkpoint: assistant tool_calls with no following tool messages.
        # Heal automatically by starting a fresh thread.
        if "tool_call" in exc_str and "tool messages" in exc_str:
            fresh_id = str(uuid4())
            logger.warning(
                f"[chat] Corrupted checkpoint for thread {thread_id!r}, retrying with fresh thread {fresh_id!r}: {exc}"
            )
            result, thread_id = await _invoke(fresh_id)
        else:
            from src.provider_errors import _model_config_for_role, classify_provider_error

            config = _model_config_for_role("chat") or {}
            classified = classify_provider_error(
                exc,
                config.get("model_provider"),
                model_name=config.get("model_name"),
            )
            if classified is not None:
                raise classified from exc
            raise

    last_msg = result["messages"][-1]
    content = last_msg.content
    if isinstance(content, list):
        content = " ".join(
            block["text"] for block in content if isinstance(block, dict) and block.get("type") == "text"
        )

    return ChatResponse(response=content, thread_id=thread_id, photos=result["photos"])


@app.get("/api/jobs/", tags=["Jobs"], response_model=List[JobSchema])
def get_jobs_endpoint(db: Session = Depends(get_db)) -> List[JobSchema]:
    """Get all jobs"""
    results = get_all_jobs(db)
    logger.info(f"Jobs found in DB: {results}")
    output = []
    for res in results:
        logger.info(f"Job found in DB: {res}")
        output.append(
            JobSchema(
                id=res.id,
                updated_at=res.updated_at,
                created_at=res.created_at,
                photo_id=res.photo_id,
                phase=res.phase,
                tasks=res.tasks,
                file_path=res.photo.file_path,
            )
        )

    logger.info(f"Jobs translated: {output}")
    return output


@app.get("/api/jobs/{photo_id}", tags=["Jobs"], response_model=JobSchema)
def get_job_endpoint(photo_id: int, db: Session = Depends(get_db)) -> JobSchema:
    """Get job status for a photo"""
    job = get_job_by_photo_id(db, photo_id)

    return job


@app.get("/api/folder_scanners/progress/", tags=["Folder Scanners"], response_model=List[FolderScannerProgressSchema])
def get_folder_scanners_progress_endpoint(db: Session = Depends(get_db)) -> List[FolderScannerProgressSchema]:
    """Get all folder scanners"""
    folders = get_all_folder_scanners(db)
    logger.info(f"Folders found in DB: {folders}")
    output = []
    for folder in folders:
        # if folder.scanned_steps == folder.total_steps:
        #     delete_folder_scanner(db, folder.id)
        #     continue
        progress = (
            0
            if folder.total_steps < 0
            else (100 if folder.total_steps == 0 else min(100, int((folder.scanned_steps / folder.total_steps) * 100)))
        )
        logger.info(f"Folder {folder.id} progress: {progress}")
        output.append(FolderScannerProgressSchema(id=folder.id, path=folder.path, progress=progress))
    return output


@app.get("/api/folder_scanners/", tags=["Folder Scanners"], response_model=List[FolderScannerSchema])
def get_folder_scanners_endpoint(db: Session = Depends(get_db)) -> List[FolderScannerSchema]:
    """Get all folder scanners"""
    folders = get_all_folder_scanners(db)
    return folders


@app.post("/api/folder_scanners/", tags=["Folder Scanners"])
def start_folder_scanner_endpoint(request: FolderScannerRequest, db: Session = Depends(get_db)) -> dict[str, str]:
    """Start a new folder scanner"""
    result = start_folder_scanner_task(request.path)
    if result:
        return {"status": "started"}
    else:
        raise HTTPException(status_code=400, detail="Folder scanner could not be started")


@app.delete("/api/folder_scanners/{folder_scanner_id}", tags=["Folder Scanners"])
def delete_folder_scanner_endpoint(folder_scanner_id: int, db: Session = Depends(get_db)) -> dict[str, str]:
    """Delete a folder scanner"""
    result = delete_folder_scanner(db, folder_scanner_id)
    if result:
        return FolderScannerSchema(id=result.id, path=result.path, progress=100)
    else:
        raise HTTPException(status_code=400, detail="Folder scanner could not be deleted")


@app.get("/api/models/", tags=["Models"], response_model=List[AIModelConfigResponse])
def get_all_models_endpoint(db: Session = Depends(get_db)):
    """Get all AI model configurations"""
    return get_all_model_configs(db)


@app.get("/api/models/ollama-policy", tags=["Models"])
def get_ollama_policy_endpoint(db: Session = Depends(get_db)):
    """Automatic per-model context and compatibility, informational only."""
    from src.ollama_policy import policy_status

    return policy_status(get_all_model_configs(db))


@app.put("/api/models/{config_type}", tags=["Models"], response_model=AIModelConfigResponse)
def update_model_endpoint(config_type: str, request: AIModelConfigUpdate, db: Session = Depends(get_db)):
    """Update AI model configuration and reload it in the registry"""
    if request.mode == "remote" and request.model_provider:
        from src.provider_support import unsupported_provider_message

        message = unsupported_provider_message(config_type, request.model_provider)
        if message:
            raise HTTPException(status_code=400, detail=message)

    from src.ollama_policy import validate_configuration

    try:
        validate_configuration(config_type, request.mode, request.model_provider, request.model_name, request.url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    from src.db_service import ModelConfigurationBusyError

    try:
        config = update_model_config(db, config_type, request, commit=False)
        if not config:
            raise HTTPException(status_code=404, detail="Model config not found")
        db.commit()
        db.refresh(config)
    except ModelConfigurationBusyError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception:
        db.rollback()
        raise

    # Reset the cached instance on every successful save so the new settings
    # apply to the next request in every mode (fix: remote saves used to keep
    # serving the old client until app restart).
    from src.ai.registry import registry as _registry

    _registry.reset_model(config_type)

    if request.mode == "local":
        import threading

        if config_type == "chat":
            threading.Thread(target=_eager_load_chat_model, name="chat-warmup", daemon=True).start()
        elif config_type == "vision":
            from src.queues.vision_queue import warmup_vision_model

            warmup_vision_model()
        elif config_type == "ocr":
            from src.queues.ocr_queue import warmup_ocr_model

            warmup_ocr_model()
        elif config_type == "clip":
            from src.queues.clip_queue import warmup_clip_model

            warmup_clip_model()
        elif config_type == "translator":
            from src.queues.translation_queue import warmup_translation_model

            warmup_translation_model()
        elif config_type == "embedding":
            from src.queues.embedding_queue import warmup_embedding_model

            warmup_embedding_model()

    return config


# ---------------------------------------------------------------------------
# ---------------------------------------------------------------------------
# Prompts endpoints
# ---------------------------------------------------------------------------


@app.get("/api/prompts/", tags=["Prompts"], response_model=List[PromptResponse])
def get_prompts_endpoint(db: Session = Depends(get_db)):
    """Return all editable prompts sorted by key."""
    return get_all_prompts(db)


@app.put("/api/prompts/{key:path}", tags=["Prompts"], response_model=PromptResponse)
def update_prompt_endpoint(key: str, body: PromptUpdate, db: Session = Depends(get_db)):
    """Update the text of a prompt. Returns 404 if the key does not exist."""
    updated = update_prompt(db, key, body.text)
    if not updated:
        raise HTTPException(status_code=404, detail=f"Prompt key {key!r} not found")
    return updated


# ---------------------------------------------------------------------------
# Settings endpoints
# ---------------------------------------------------------------------------


class SettingUpdateRequest(BaseModel):
    value: str


@app.get("/api/settings/", tags=["Settings"])
def get_settings_endpoint(db: Session = Depends(get_db)) -> Dict[str, str]:
    return get_all_settings(db)


@app.put("/api/settings/{key}", tags=["Settings"], response_model=AppSettingSchema)
def update_setting_endpoint(
    key: str,
    request: SettingUpdateRequest,
    db: Session = Depends(get_db),
) -> AppSettingSchema:
    setting = set_setting(db, key, request.value)
    return AppSettingSchema(key=setting.key, value=setting.value)


@app.post("/api/translation/retranslate-all", tags=["Settings"], status_code=202)
async def retranslate_all_endpoint(
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
) -> Dict[str, str]:
    """
    Start re-translating all photo descriptions to the currently configured language.
    Each photo appears as a task on the Processing Page (phase='retranslation').
    Returns immediately; translation runs in the background.
    """
    from src.retranslation_pipeline import start_retranslation

    lang = get_setting(db, "default_language") or "en"
    if lang != "en":
        background_tasks.add_task(start_retranslation, lang)
    return {"status": "started", "language": lang}


# ---------------------------------------------------------------------------
# History endpoints
# ---------------------------------------------------------------------------


@app.get("/api/history/", tags=["History"], response_model=List[HistoryActionSchema])
def get_history_endpoint(db: Session = Depends(get_db)) -> List[HistoryActionSchema]:
    actions = get_history_actions(db, limit=20)
    return [HistoryActionSchema.from_orm_model(a) for a in actions]


@app.post("/api/history/undo/", tags=["History"])
def undo_last_action_endpoint(db: Session = Depends(get_db)) -> Dict[str, str]:
    detail = perform_undo(db)
    return {"status": "ok", "detail": detail}


# ---------------------------------------------------------------------------
# Template Tags endpoints
# ---------------------------------------------------------------------------


@app.get("/api/template-tags/", tags=["Template Tags"], response_model=PaginatedResponse[TemplateTagResponse])
def list_template_tags_endpoint(skip: int = Query(0), limit: int = Query(50), db: Session = Depends(get_db)):
    tags, total = get_all_template_tags(db, skip=skip, limit=limit)
    return PaginatedResponse(items=tags, total=total, page=(skip // limit) + 1 if limit else 1, size=limit)


@app.post("/api/template-tags/", tags=["Template Tags"], response_model=TemplateTagResponse, status_code=201)
def create_template_tag_endpoint(body: TemplateTagCreate, db: Session = Depends(get_db)):
    from sqlalchemy.exc import IntegrityError

    try:
        tag = create_template_tag(db, name=body.name.strip(), clip_prompt=body.clip_prompt.strip())
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"Template tag '{body.name}' already exists")
    from src.tasks.recompute_tasks import trigger_recompute_tags

    trigger_recompute_tags()
    return tag


@app.put("/api/template-tags/{tag_id}", tags=["Template Tags"], response_model=TemplateTagResponse)
def update_template_tag_endpoint(tag_id: int, body: TemplateTagUpdate, db: Session = Depends(get_db)):
    tag = update_template_tag(db, tag_id, name=body.name.strip(), clip_prompt=body.clip_prompt.strip())
    if not tag:
        raise HTTPException(status_code=404, detail="Template tag not found")
    from src.tasks.recompute_tasks import trigger_recompute_tags

    trigger_recompute_tags()
    return tag


@app.delete("/api/template-tags/{tag_id}", tags=["Template Tags"], status_code=204)
def delete_template_tag_endpoint(tag_id: int, db: Session = Depends(get_db)):
    if not delete_template_tag(db, tag_id):
        raise HTTPException(status_code=404, detail="Template tag not found")
    from src.tasks.recompute_tasks import trigger_recompute_tags

    trigger_recompute_tags()


# ---------------------------------------------------------------------------
# Template Categories endpoints
# ---------------------------------------------------------------------------


@app.get(
    "/api/template-categories/",
    tags=["Template Categories"],
    response_model=PaginatedResponse[TemplateCategoryResponse],
)
def list_template_categories_endpoint(skip: int = Query(0), limit: int = Query(50), db: Session = Depends(get_db)):
    cats, total = get_all_template_categories(db, skip=skip, limit=limit)
    return PaginatedResponse(items=cats, total=total, page=(skip // limit) + 1 if limit else 1, size=limit)


@app.post(
    "/api/template-categories/", tags=["Template Categories"], response_model=TemplateCategoryResponse, status_code=201
)
def create_template_category_endpoint(body: TemplateCategoryCreate, db: Session = Depends(get_db)):
    from sqlalchemy.exc import IntegrityError

    try:
        cat = create_template_category(db, name=body.name.strip(), clip_prompt=body.clip_prompt.strip())
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"Template category '{body.name}' already exists")
    from src.tasks.recompute_tasks import trigger_recompute_categories

    trigger_recompute_categories()
    return cat


@app.put("/api/template-categories/{cat_id}", tags=["Template Categories"], response_model=TemplateCategoryResponse)
def update_template_category_endpoint(cat_id: int, body: TemplateCategoryUpdate, db: Session = Depends(get_db)):
    cat = update_template_category(db, cat_id, name=body.name.strip(), clip_prompt=body.clip_prompt.strip())
    if not cat:
        raise HTTPException(status_code=404, detail="Template category not found")
    from src.tasks.recompute_tasks import trigger_recompute_categories

    trigger_recompute_categories()
    return cat


@app.delete("/api/template-categories/{cat_id}", tags=["Template Categories"], status_code=204)
def delete_template_category_endpoint(cat_id: int, db: Session = Depends(get_db)):
    if not delete_template_category(db, cat_id):
        raise HTTPException(status_code=404, detail="Template category not found")
    from src.tasks.recompute_tasks import trigger_recompute_categories

    trigger_recompute_categories()


# ── Photo edit endpoints ───────────────────────────────────────────────────────


@app.put("/api/photos/{photo_id}", tags=["Photos"], response_model=PhotoSchema)
def update_photo_endpoint(photo_id: int, body: PhotoUpdate, db: Session = Depends(get_db)):
    photo = get_photo_by_id(db, photo_id)
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")
    old_description = photo.description
    updated = update_photo_fields(db, photo_id, **body.model_dump(exclude_none=True))
    db.commit()
    db.refresh(updated)
    if body.description is not None and body.description != old_description:
        from src.tasks.embedding_tasks import final_embedding_task

        final_embedding_task(photo_id, phase="edit")
    result = PhotoSchema.model_validate(updated)
    result.is_trash = get_photo_is_trash(db, photo_id)
    return result


@app.put("/api/photos/{photo_id}/flags", tags=["Photos"], response_model=PhotoSchema)
def update_photo_flags_endpoint(photo_id: int, body: PhotoFlagsUpdate, db: Session = Depends(get_db)):
    photo = get_photo_by_id(db, photo_id)
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")
    if body.is_doc is not None:
        set_photo_is_doc(db, photo_id, body.is_doc)
    if body.is_trash is not None:
        if body.is_trash:
            mark_photo_as_trash(db, photo_id)
        else:
            unmark_photo_as_trash(db, photo_id)
    db.commit()
    db.refresh(photo)
    result = PhotoSchema.model_validate(photo)
    result.is_trash = get_photo_is_trash(db, photo_id)
    return result


@app.post("/api/photos/{photo_id}/tags", tags=["Photos"], status_code=201, response_model=PhotoTagResponse)
def link_photo_tag_endpoint(photo_id: int, body: PhotoTagLink, db: Session = Depends(get_db)):
    if not get_photo_by_id(db, photo_id):
        raise HTTPException(status_code=404, detail="Photo not found")
    pt = link_photo_tag(db, photo_id, body.name)
    db.commit()
    db.refresh(pt)
    return PhotoTagResponse(id=pt.tag_id, name=pt.tag.name, confidence_score=pt.confidence_score)


@app.delete("/api/photos/{photo_id}/tags/{tag_id}", tags=["Photos"], status_code=204)
def unlink_photo_tag_endpoint(photo_id: int, tag_id: int, db: Session = Depends(get_db)):
    if not unlink_photo_tag(db, photo_id, tag_id):
        raise HTTPException(status_code=404, detail="Tag not linked to this photo")
    db.commit()


@app.post("/api/photos/{photo_id}/categories", tags=["Photos"], status_code=201, response_model=PhotoCategoryResponse)
def link_photo_category_endpoint(photo_id: int, body: PhotoCategoryLink, db: Session = Depends(get_db)):
    if not get_photo_by_id(db, photo_id):
        raise HTTPException(status_code=404, detail="Photo not found")
    pc = link_photo_category(db, photo_id, body.name)
    db.commit()
    db.refresh(pc)
    return PhotoCategoryResponse(id=pc.category_id, name=pc.category.name, confidence_score=pc.confidence_score)


@app.delete("/api/photos/{photo_id}/categories/{cat_id}", tags=["Photos"], status_code=204)
def unlink_photo_category_endpoint(photo_id: int, cat_id: int, db: Session = Depends(get_db)):
    if not unlink_photo_category(db, photo_id, cat_id):
        raise HTTPException(status_code=404, detail="Category not linked to this photo")
    db.commit()


@app.post("/api/photos/{photo_id}/reindex", tags=["Photos"])
async def reindex_photo_endpoint(
    photo_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    """Re-save a photo's description into the vector search index using existing metadata."""
    photo = get_photo_by_id(db, photo_id)
    if not photo:
        raise HTTPException(status_code=404, detail=f"Photo {photo_id} not found")
    background_tasks.add_task(final_embedding_task, photo_id)
    return {"status": "queued", "photo_id": photo_id}


@app.post("/api/photos/{photo_id}/run-pipeline", tags=["Photos"])
async def run_pipeline_for_photo_endpoint(
    photo_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    """Admit a full rerun; clear classifications only when execution begins."""
    from src.pipeline_queue import enqueue_photo_run

    if not get_photo_by_id(db, photo_id):
        raise HTTPException(status_code=404, detail=f"Photo {photo_id} not found")
    run_id = enqueue_photo_run(photo_id, "manual", clear_outputs=True)
    return {"status": "queued", "photo_id": photo_id, "run_id": run_id}


# ---------------------------------------------------------------------------
# Processing Page endpoints
# ---------------------------------------------------------------------------


@app.get("/api/pipeline/runs", tags=["Pipeline"], response_model=PipelineRunPageResponse)
def get_pipeline_runs_endpoint(
    bucket: str = Query("active", pattern="^(active|completed)$"),
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    """Return a page of photo runs with their complete task attempts and saved outputs."""
    import json
    import math

    from sqlalchemy import case, func

    from src.models import (
        Category,
        Photo,
        PhotoCategory,
        PhotoTag,
        PipelineQueueEntry,
        PipelineRun,
        PipelineTask,
        Tag,
    )

    active_statuses = ("queued", "running")
    statuses = (
        active_statuses
        if bucket == "active"
        else (
            "completed",
            "completed-with-errors",
            "paused",
            "interrupted",
        )
    )
    active_photos = db.query(PipelineRun.photo_id).filter(PipelineRun.status.in_(active_statuses))
    completed_statuses = ("completed", "completed-with-errors", "paused", "interrupted")
    completed_photos = db.query(PipelineRun.photo_id).filter(PipelineRun.status.in_(completed_statuses))
    active_total = active_photos.distinct().count()
    completed_total = completed_photos.filter(~PipelineRun.photo_id.in_(active_photos)).distinct().count()

    photo_query = db.query(PipelineRun.photo_id).filter(PipelineRun.status.in_(statuses))
    if bucket == "completed":
        photo_query = photo_query.filter(~PipelineRun.photo_id.in_(active_photos))

    total = photo_query.distinct().count()
    grouped_photos = photo_query.group_by(PipelineRun.photo_id)
    if bucket == "active":
        running_rank = func.max(case((PipelineRun.status == "running", 1), else_=0))
        running_start = func.min(case((PipelineRun.status == "running", PipelineRun.started_at), else_=None))
        oldest_queued_id = func.min(case((PipelineRun.status == "queued", PipelineRun.id), else_=None))
        grouped_photos = grouped_photos.order_by(
            running_rank.desc(),
            running_start.asc(),
            oldest_queued_id.asc(),
            func.max(PipelineRun.id).desc(),
        )
    else:
        grouped_photos = grouped_photos.order_by(func.max(PipelineRun.id).desc())
    photo_ids = [photo_id for (photo_id,) in grouped_photos.offset((page - 1) * size).limit(size).all()]

    if not photo_ids:
        return {
            "items": [],
            "total": total,
            "active_total": active_total,
            "completed_total": completed_total,
            "page": page,
            "size": size,
            "pages": max(1, math.ceil(total / size)),
        }

    history_runs = (
        db.query(PipelineRun)
        .filter(PipelineRun.photo_id.in_(photo_ids))
        .order_by(PipelineRun.photo_id, PipelineRun.id)
        .all()
    )
    runs_by_photo = {photo_id: [] for photo_id in photo_ids}
    for run in history_runs:
        runs_by_photo[run.photo_id].append(run)
    current_runs = {}
    for photo_id, photo_runs in runs_by_photo.items():
        matching = [run for run in photo_runs if run.status in statuses]
        running = [run for run in matching if run.status == "running"]
        current_runs[photo_id] = running[-1] if bucket == "active" and running else matching[-1]

    run_ids = [run.id for run in history_runs]
    queued_positions = {}
    if bucket == "active":
        queued_ids = db.query(PipelineRun.id).filter(PipelineRun.status == "queued").order_by(PipelineRun.id).all()
        queued_positions = {run_id: position for position, (run_id,) in enumerate(queued_ids, start=1)}
    queue_entries = {
        entry.run_id: entry
        for entry in db.query(PipelineQueueEntry).filter(PipelineQueueEntry.run_id.in_(run_ids)).all()
    }
    from src.incoming_pipeline import _TASK_PHASES, get_retry_task_names

    retry_tasks_by_run = {}
    for run_id, entry in queue_entries.items():
        if entry.retry_task_names:
            retry_task_names = json.loads(entry.retry_task_names)
        elif entry.retry_task_name:
            retry_task_names = get_retry_task_names(entry.retry_task_name)
        else:
            retry_task_names = []
        retry_tasks_by_run[run_id] = [
            {"task_name": task_name, "phase": _TASK_PHASES[task_name]}
            for task_name in retry_task_names
            if task_name in _TASK_PHASES
        ]
    photos = {photo.id: photo for photo in db.query(Photo).filter(Photo.id.in_(photo_ids)).all()}
    task_rows = (
        db.query(PipelineTask)
        .filter(PipelineTask.run_id.in_(run_ids))
        .order_by(PipelineTask.run_id, PipelineTask.id)
        .all()
    )
    tasks_by_run = {run_id: [] for run_id in run_ids}
    for task in task_rows:
        tasks_by_run[task.run_id].append(task)

    tags_by_photo = {photo_id: [] for photo_id in photo_ids}
    for photo_id, tag_name in (
        db.query(PhotoTag.photo_id, Tag.name)
        .join(Tag, Tag.id == PhotoTag.tag_id)
        .filter(PhotoTag.photo_id.in_(photo_ids))
        .order_by(Tag.name)
        .all()
    ):
        tags_by_photo[photo_id].append(tag_name)

    categories_by_photo = {photo_id: [] for photo_id in photo_ids}
    for photo_id, category_name in (
        db.query(PhotoCategory.photo_id, Category.name)
        .join(Category, Category.id == PhotoCategory.category_id)
        .filter(PhotoCategory.photo_id.in_(photo_ids))
        .order_by(Category.name)
        .all()
    ):
        categories_by_photo[photo_id].append(category_name)

    items = []
    for photo_id in photo_ids:
        run = current_runs[photo_id]
        photo = photos.get(photo_id)
        if photo is None:
            continue
        attempts = [
            {
                "run_id": attempt.id,
                "source": attempt.source,
                "status": attempt.status,
                "summary": attempt.summary,
                "created_at": attempt.created_at,
                "started_at": attempt.started_at,
                "finished_at": attempt.finished_at,
                "tasks": tasks_by_run[attempt.id],
            }
            for attempt in runs_by_photo[photo_id]
        ]
        items.append(
            {
                "run_id": run.id,
                "photo_id": photo_id,
                "attempt_count": len(attempts),
                "attempts": attempts,
                "source": run.source,
                "status": run.status,
                "summary": run.summary,
                "created_at": run.created_at,
                "started_at": run.started_at,
                "finished_at": run.finished_at,
                "queue_position": queued_positions.get(run.id),
                "wait_seconds": max(
                    0,
                    (
                        (run.started_at or run.finished_at or datetime.now(timezone.utc).replace(tzinfo=None))
                        - run.created_at
                    ).total_seconds(),
                ),
                "is_task_retry": bool(
                    queue_entries.get(run.id)
                    and (queue_entries[run.id].retry_task_name or queue_entries[run.id].retry_task_names)
                ),
                "retry_tasks": retry_tasks_by_run.get(run.id, []),
                "photo": {
                    "id": photo.id,
                    "file_path": photo.file_path,
                    "description": photo.description,
                    "translated_description": photo.translated_description,
                    "ocr_text": photo.ocr_text,
                    "tags": tags_by_photo[photo_id],
                    "categories": categories_by_photo[photo_id],
                },
                "tasks": tasks_by_run[run.id],
            }
        )

    return {
        "items": items,
        "total": total,
        "active_total": active_total,
        "completed_total": completed_total,
        "page": page,
        "size": size,
        "pages": max(1, math.ceil(total / size)),
    }


@app.get("/api/pipeline/runs/{run_id}/queue", tags=["Pipeline"])
def get_pipeline_run_queue_status_endpoint(run_id: int):
    """Expose queue position and elapsed wait for a persisted photo run."""
    from src.pipeline_queue import get_queue_details

    try:
        return {"run_id": run_id, **get_queue_details(run_id)}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/api/pipeline/retry-eligible", tags=["Pipeline"], status_code=202)
def retry_all_eligible_pipeline_tasks_endpoint():
    """Queue one bounded retry run per photo with unfinished task outcomes."""
    from src.pipeline_queue import enqueue_retryable_tasks

    return {"status": "queued", **enqueue_retryable_tasks(source="bulk-retry")}


@app.get("/api/pipeline/retry-eligible/count", tags=["Pipeline"])
def get_pipeline_retry_eligibility_endpoint():
    """Return the latest eligible task totals for the Processing page action."""
    from src.pipeline_queue import get_retryable_task_counts

    return get_retryable_task_counts()


@app.post("/api/pipeline/runs/{run_id}/resume", tags=["Pipeline"])
def resume_pipeline_run_endpoint(run_id: int):
    """Explicitly enqueue a replacement for the selected paused/interrupted run."""
    from src.pipeline_queue import PipelineRunNotFound, PipelineRunNotResumable, resume_run

    try:
        resumed_run_id = resume_run(run_id)
    except PipelineRunNotFound as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PipelineRunNotResumable as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return {"status": "queued", "run_id": resumed_run_id, "resumed_from_run_id": run_id}


@app.get("/api/pipeline/active", tags=["Pipeline"], response_model=List[PipelineTaskSchema])
def get_active_pipeline_tasks_endpoint(db: Session = Depends(get_db)):
    """Return all currently pending or running pipeline tasks (for the Processing Page)."""
    from src.pipeline_tracker import get_active_pipeline_tasks

    return get_active_pipeline_tasks(db)


@app.get("/api/pipeline/recent", tags=["Pipeline"], response_model=List[PipelineTaskSchema])
def get_recent_pipeline_tasks_endpoint(
    limit: int = 50,
    db: Session = Depends(get_db),
):
    """Return the most recently created pipeline tasks."""
    from src.pipeline_tracker import get_recent_pipeline_tasks

    return get_recent_pipeline_tasks(db, limit=limit)


@app.post("/api/pipeline/tasks/{task_id}/retry", tags=["Pipeline"])
async def retry_pipeline_task_endpoint(task_id: int, db: Session = Depends(get_db)):
    """Retry one failed pipeline task without clearing other photo results."""
    from src.embedding_indexes import REBUILD_SOURCE
    from src.incoming_pipeline import get_retry_task_names, is_retryable_pipeline_task
    from src.models import PipelineRun, PipelineTask
    from src.pipeline_queue import EMBEDDING_REINDEX_SOURCE, enqueue_photo_run

    task = db.query(PipelineTask).filter(PipelineTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail=f"Pipeline task {task_id} not found")
    if task.status != "failed":
        raise HTTPException(status_code=409, detail="Only failed pipeline tasks can be retried")
    if not is_retryable_pipeline_task(task.task_name):
        raise HTTPException(status_code=400, detail=f"Unsupported pipeline task: {task.task_name}")

    photo_id = task.photo_id
    task_name = task.task_name
    old_run = db.get(PipelineRun, task.run_id)
    if old_run and old_run.source == REBUILD_SOURCE:
        raise HTTPException(status_code=409, detail="Restart failed rebuilds from Search indexes in Models.")
    source = EMBEDDING_REINDEX_SOURCE if old_run and old_run.source == EMBEDDING_REINDEX_SOURCE else "retry"
    run_id = enqueue_photo_run(photo_id, source, retry_task_names=get_retry_task_names(task_name))
    return {"status": "queued", "task_id": task_id, "photo_id": photo_id, "task_name": task_name, "run_id": run_id}


@app.get("/api/photos/{photo_id}/pipeline", tags=["Pipeline"], response_model=List[PipelineTaskSchema])
def get_photo_pipeline_tasks_endpoint(photo_id: int, db: Session = Depends(get_db)):
    """Return all pipeline tasks for a specific photo."""
    from src.pipeline_tracker import get_photo_pipeline_tasks

    return get_photo_pipeline_tasks(db, photo_id)
