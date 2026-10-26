import os
from datetime import datetime

from huey import SqliteHuey
from loguru import logger

from src.db.database import SessionLocal
from src.db_service import (
    begin_folder_scanner,
    check_photo_hash_exists,
    create_photo_record,
    record_exact_duplicate,
    set_folder_scanner_total_steps,
    update_folder_scanner_progress,
)
from src.utils import check_if_file_is_image, generate_file_hash

folder_scan_queue = SqliteHuey(
    "folder_scan",
    filename=os.path.join(os.environ.get("QUEUE_DB_DIR", os.path.join(os.getcwd(), "..")), "folder_scan.sqlite3"),
)


@folder_scan_queue.task()
def start_folder_scanner_task(path: str) -> bool:
    """
    Scan a folder and admit new photos to the shared processing queue.

    Pass 1 (sync): walk directory, hash files, register new photos in DB.
    Pass 2: persist photo runs for the backend scheduler.
    """
    if not os.path.exists(path):
        logger.error(f"[folder_scan] Path does not exist: {path}")
        return False

    db = SessionLocal()
    try:
        folder_scanner = begin_folder_scanner(db, path)
        scanner_id = folder_scanner.id
    finally:
        db.close()

    # ── Pass 1: collect image files ────────────────────────────────────────
    image_paths = []
    try:
        for root, _, files in os.walk(path):
            for file in files:
                fp = os.path.join(root, file)
                if check_if_file_is_image(fp):
                    image_paths.append(fp)
    except Exception as exc:
        logger.error(f"[folder_scan] Could not enumerate '{path}': {exc}")
        db = SessionLocal()
        try:
            set_folder_scanner_total_steps(db, scanner_id, 0)
        finally:
            db.close()
        return False

    total_steps = len(image_paths)
    logger.info(f"[folder_scan] '{path}': {total_steps} images to admit")

    db = SessionLocal()
    try:
        set_folder_scanner_total_steps(db, scanner_id, total_steps)
    finally:
        db.close()

    # ── Pass 1: register photos, skip exact duplicates ─────────────────────
    new_photo_ids: list[int] = []

    for file_path in image_paths:
        logger.info(f"[folder_scan] Processing: {file_path}")
        queue_after_registration = False
        try:
            file_hash = generate_file_hash(file_path)
            stat = os.stat(file_path)
            file_created_at = datetime.fromtimestamp(getattr(stat, "st_birthtime", stat.st_ctime))

            db = SessionLocal()
            try:
                existing = check_photo_hash_exists(db, file_hash)
                if existing:
                    logger.info(f"[folder_scan] Exact duplicate: {file_path}")
                    record_exact_duplicate(db, existing.id, file_path)
                    db.commit()
                    continue

                photo = create_photo_record(db, file_hash, file_path, file_created_at)
                db.commit()
                new_photo_ids.append(photo.id)
                queue_after_registration = True
                logger.info(f"[folder_scan] Registered photo_id={photo.id}: {file_path}")
            except Exception as exc:
                logger.error(f"[folder_scan] DB error for {file_path}: {exc}")
                db.rollback()
            finally:
                db.close()

        except Exception as exc:
            logger.error(f"[folder_scan] Error processing {file_path}: {exc}")
        finally:
            if not queue_after_registration:
                db = SessionLocal()
                try:
                    update_folder_scanner_progress(db, scanner_id)
                finally:
                    db.close()

    if not new_photo_ids:
        logger.info("[folder_scan] No new photos to process.")
        return True

    # ── Pass 2: run all pipelines concurrently ─────────────────────────────
    logger.info(f"[folder_scan] Launching pipelines for {len(new_photo_ids)} photos")
    from src.pipeline_queue import enqueue_photo_run

    for photo_id in new_photo_ids:
        enqueue_photo_run(photo_id, "scanner", scanner_id)
        db = SessionLocal()
        try:
            update_folder_scanner_progress(db, scanner_id)
        finally:
            db.close()
    logger.info("[folder_scan] All pipelines queued.")
    return True
