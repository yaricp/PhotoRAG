"""Metadata and staged replacement for model-specific search indexes."""

import json
import re

from sqlalchemy import func, text

from src.models import AppSetting, PipelineRun
from src.vector_db_services import (
    _create_index,
    eligible_photos,
    embedding_table,
    table_exists,
)

INDEX_KEY = re.compile(r"photo_vec_[0-9a-f]{64}\Z")
METADATA_PREFIX = "embedding_index:"
REBUILD_SETTING = "embedding_index_rebuild"
REBUILD_SOURCE = "embedding-rebuild"


def _put(db, key, value):
    row = db.get(AppSetting, key)
    if row is None:
        db.add(AppSetting(key=key, value=json.dumps(value)))
    else:
        row.value = json.dumps(value)
    db.flush()


def remember_index(db, config):
    _put(
        db,
        METADATA_PREFIX + embedding_table(config),
        {
            "model": config.get("model_name"),
            "provider": config.get("model_provider") if config.get("mode") == "remote" else "local",
        },
    )


def rebuild_info(db):
    row = db.get(AppSetting, REBUILD_SETTING)
    return json.loads(row.value) if row else None


def staged_table(key):
    if not INDEX_KEY.fullmatch(key):
        raise ValueError("Invalid embedding index identifier")
    return key + "_stage"


def _coverage(db, table):
    if not table_exists(db, table):
        return 0
    return eligible_photos(db).filter(text(f"EXISTS (SELECT 1 FROM {table} WHERE rowid = photos.id)")).count()


def list_indexes(db, config):
    active_key = embedding_table(config)
    total = eligible_photos(db).count()
    rebuild = rebuild_info(db)
    metadata = {
        row.key.removeprefix(METADATA_PREFIX): json.loads(row.value)
        for row in db.query(AppSetting).filter(AppSetting.key.startswith(METADATA_PREFIX))
    }
    tables = db.execute(text("SELECT name FROM sqlite_master WHERE name LIKE 'photo_vec_%'")).scalars()
    keys = {key for key in tables if INDEX_KEY.fullmatch(key)}
    results = []
    for key in [active_key, *sorted(keys - {active_key})]:
        active = key == active_key
        entry = metadata.get(key, {})
        model = config.get("model_name") if active else entry.get("model")
        provider = (
            (config.get("model_provider") if config.get("mode") == "remote" else "local")
            if active
            else entry.get("provider")
        )
        status = rebuild if active and rebuild and rebuild["key"] == key else None
        results.append(
            {
                "key": key,
                "active": active,
                "model": model,
                "provider": provider,
                "indexed": _coverage(db, key),
                "total": total,
                "rebuild_state": status["state"] if status else None,
                "rebuilt": _coverage(db, staged_table(key)) if status and status["state"] == "running" else 0,
            }
        )
    return results


def remove_index(db, config, key):
    if not INDEX_KEY.fullmatch(key) or not table_exists(db, key):
        raise LookupError("Search index not found")
    if key == embedding_table(config):
        raise ValueError("The active search index cannot be deleted")
    db.execute(text(f"DROP TABLE {key}"))
    db.execute(text(f"DROP TABLE IF EXISTS {staged_table(key)}"))
    row = db.get(AppSetting, METADATA_PREFIX + key)
    if row:
        db.delete(row)


def start_rebuild(db, config, key):
    from src.pipeline_queue import admit_embedding_jobs

    if key != embedding_table(config):
        raise ValueError("Only the active search index can be rebuilt")
    current = rebuild_info(db)
    if current and current["state"] == "running":
        raise ValueError("A search index rebuild is already running")
    db.execute(text(f"DROP TABLE IF EXISTS {staged_table(key)}"))
    work = eligible_photos(db).all()
    previous_id = db.query(func.max(PipelineRun.id)).scalar() or 0
    admit_embedding_jobs(db, work, REBUILD_SOURCE)
    _put(
        db,
        REBUILD_SETTING,
        {
            "key": key,
            "after": previous_id,
            "state": "running" if work else "ready",
        },
    )


def finalize_rebuild(db):
    """Run under the queue writer lock. Publish only a complete replacement."""
    info = rebuild_info(db)
    if not info or info["state"] != "running":
        return
    runs = db.query(PipelineRun).filter(PipelineRun.id > info["after"], PipelineRun.source == REBUILD_SOURCE)
    if runs.filter(PipelineRun.status.in_(("queued", "running"))).first():
        return
    key = info["key"]
    stage = staged_table(key)
    total = eligible_photos(db).count()
    failed = runs.filter(PipelineRun.status != "completed").first() is not None
    if failed or _coverage(db, stage) != total:
        info["state"] = "failed"
    else:
        if total:
            # sqlite-vec shadow tables do not support ALTER TABLE RENAME.
            dimension = db.execute(text(f"SELECT length(embedding) / 4 FROM {stage} LIMIT 1")).scalar_one()
            db.execute(text(f"DROP TABLE IF EXISTS {key}"))
            _create_index(db, key, dimension)
            db.execute(text(f"INSERT INTO {key}(rowid, embedding) SELECT rowid, embedding FROM {stage}"))
        info["state"] = "ready"
    db.execute(text(f"DROP TABLE IF EXISTS {stage}"))
    _put(db, REBUILD_SETTING, info)


def mark_rebuild_failed(db):
    info = rebuild_info(db)
    if info and info["state"] == "running":
        db.execute(text(f"DROP TABLE IF EXISTS {staged_table(info['key'])}"))
        _put(db, REBUILD_SETTING, {**info, "state": "failed"})
