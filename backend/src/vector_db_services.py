import json
from hashlib import sha256
from typing import List, Optional, Tuple

import numpy as np
from loguru import logger
from sqlalchemy import text

from src.config import Embedding_Settings as ML_Settings
from src.models import Photo

_DIMENSION_MAP = {
    # OpenAI
    "text-embedding-3-large": 3072,
    "text-embedding-3-small": 1536,
    "text-embedding-ada-002": 1536,
    # Google
    "gemini-embedding-001": 3072,
    "text-embedding-004": 768,
    "text-multilingual-embedding": 768,
    # Nomic
    "nomic-embed-text": 768,
    "nomic": 768,
    "mxbai-embed-large": 1024,
    # BAAI / FlagEmbedding
    "bge-large": 1024,
    "bge-base": 768,
    "bge-small": 512,
    "bge-m3": 1024,
    # sentence-transformers common
    "all-mpnet-base": 768,
    "all-minilm-l12": 384,
    "all-minilm-l6": 384,
    "paraphrase-minilm": 384,
    "multilingual-e5-large": 1024,
    "multilingual-e5-base": 768,
    "multilingual-e5-small": 384,
    "e5-large": 1024,
    "e5-base": 768,
    "e5-small": 384,
    "gte-large": 1024,
    "gte-base": 768,
}


def get_embedding_dimension(model_name: str) -> int:
    """Return the output dimension for a known embedding model, defaulting to 768."""
    lower = model_name.lower()
    for key, dim in _DIMENSION_MAP.items():
        if key in lower:
            return dim
    return 768


def current_vss_dimension(db) -> int:
    """Read the dimension that the photo_embeddings_vss table was created with."""
    row = db.execute(
        text("SELECT sql FROM sqlite_master WHERE type='table' AND name='photo_embeddings_vss'")
    ).fetchone()
    if row and row[0]:
        import re

        m = re.search(r"FLOAT\[(\d+)\]", row[0], re.IGNORECASE)
        if m:
            return int(m.group(1))
    return 768


def embedding_config_dict(config) -> dict:
    if config is None:
        return {}
    return {key: getattr(config, key) for key in ("mode", "model_name", "model_provider", "url")}


def embedding_table(config: dict | None) -> str:
    settings = ML_Settings()
    config = config or {}
    mode = config.get("mode") or settings.EMBEDDING_MODE
    identity = (
        mode,
        (config.get("model_provider") or "").lower() if mode == "remote" else "",
        (config.get("url") or settings.EMBEDDING_API_URL).rstrip("/") if mode == "remote" else "",
        config.get("model_name") or settings.PHOTO_EMBEDDER_MODEL,
    )
    return "photo_vec_" + sha256(json.dumps(identity).encode()).hexdigest()


def table_exists(db, table: str) -> bool:
    return (
        db.execute(text("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = :name"), {"name": table}).scalar()
        is not None
    )


def _create_index(db, table: str, dimension: int) -> None:
    db.execute(text(f"CREATE VIRTUAL TABLE IF NOT EXISTS {table} USING vec0(embedding FLOAT[{dimension}])"))


def migrate_legacy_index(db, config: dict | None) -> None:
    """Adopt legacy vectors whose recorded model matches the pre-switch configuration."""
    if not table_exists(db, "photo_embeddings_vss"):
        return
    if table_exists(db, "photo_vec_migration"):
        return
    model = (config or {}).get("model_name") or ML_Settings().PHOTO_EMBEDDER_MODEL
    table = embedding_table(config)
    matching = db.execute(
        text("""
        SELECT 1 FROM photo_embedding_map m JOIN photo_embeddings_vss v ON v.rowid = m.id
        WHERE m.model = :model LIMIT 1
    """),
        {"model": model},
    ).scalar()
    if matching and not table_exists(db, table):
        _create_index(db, table, current_vss_dimension(db))
        db.execute(
            text(f"""
            INSERT INTO {table}(rowid, embedding)
            SELECT m.photo_id, v.embedding FROM photo_embedding_map m
            JOIN photo_embeddings_vss v ON v.rowid = m.id
            JOIN photos p ON p.id = m.photo_id
            WHERE m.model = :model AND m.id IN (
                SELECT MAX(m2.id) FROM photo_embedding_map m2
                JOIN photo_embeddings_vss v2 ON v2.rowid = m2.id
                WHERE m2.model = :model GROUP BY m2.photo_id
            )
        """),
            {"model": model},
        )
    db.execute(text("CREATE TABLE photo_vec_migration (completed INTEGER)"))


def eligible_photos(db):
    return db.query(Photo.id).filter(
        Photo.is_archived.is_(False), text("trim(photos.description, char(9, 10, 11, 12, 13, 32)) <> ''")
    )


def missing_embeddings(db, config):
    query = eligible_photos(db)
    table = embedding_table(config)
    if table_exists(db, table):
        query = query.filter(text(f"NOT EXISTS (SELECT 1 FROM {table} WHERE rowid = photos.id)"))
    return query


def has_embedding(db, photo_id: int, config: dict | None) -> bool:
    table = embedding_table(config)
    return (
        table_exists(db, table)
        and db.execute(text(f"SELECT 1 FROM {table} WHERE rowid = :id"), {"id": photo_id}).scalar() is not None
    )


def store_photo_embedding(
    db,
    photo_id: int,
    embedding: List[float],
    config: dict | None,
    *,
    only_missing: bool = False,
    rebuilding: bool = False,
) -> int:
    from src.embedding_indexes import rebuild_info, staged_table

    table = embedding_table(config)
    with db.begin():
        db.execute(text("BEGIN IMMEDIATE"))
        photo = db.get(Photo, photo_id)
        if photo is None:
            return photo_id
        if only_missing and has_embedding(db, photo_id, config):
            return photo_id
        rebuild = rebuild_info(db)
        stage = staged_table(table) if rebuild and rebuild["state"] == "running" and rebuild["key"] == table else None
        if rebuilding and (not stage or photo.is_archived):
            return photo_id
        destinations = [stage] if rebuilding else [table, stage] if stage else [table]
        data = np.asarray(embedding, dtype=np.float32).tobytes()
        for destination in destinations:
            _create_index(db, destination, len(embedding))
            db.execute(text(f"DELETE FROM {destination} WHERE rowid = :id"), {"id": photo_id})
            db.execute(
                text(f"INSERT INTO {destination}(rowid, embedding) VALUES (:id, :embedding)"),
                {"id": photo_id, "embedding": data},
            )
    return photo_id


def delete_photo_vectors(db, photo_id: int) -> None:
    tables = db.execute(text("SELECT name FROM sqlite_master WHERE sql LIKE '%USING vec0(%'")).scalars().all()
    for table in tables:
        suffix = table.removesuffix("_stage").removeprefix("photo_vec_")
        if table.startswith("photo_vec_") and len(suffix) == 64 and all(c in "0123456789abcdef" for c in suffix):
            db.execute(text(f"DELETE FROM {table} WHERE rowid = :id"), {"id": photo_id})
    if "photo_embeddings_vss" in tables:
        legacy_ids = (
            db.execute(text("SELECT id FROM photo_embedding_map WHERE photo_id = :id"), {"id": photo_id})
            .scalars()
            .all()
        )
        for vector_id in legacy_ids:
            db.execute(text("DELETE FROM photo_embeddings_vss WHERE rowid = :id"), {"id": vector_id})


def _gemini_embedding_001(config: dict | None) -> bool:
    config = config or {}
    model = (config.get("model_name") or "").removeprefix("models/")
    return config.get("model_provider") in {"google", "google_genai"} and model == "gemini-embedding-001"


def search_similar_photos(
    db,
    query_embedding: List[float],
    limit: int = 10,
    similarity_limit: Optional[float] = None,
    config: dict | None = None,
) -> List[Tuple[int, float]]:
    try:
        embedding_bytes = np.array(query_embedding, dtype=np.float32).flatten().tobytes()
        gemini_auto = similarity_limit is None and _gemini_embedding_001(config)
        threshold = similarity_limit if similarity_limit is not None else ML_Settings().EMBEDDING_SIMILARITY_LIMIT
        if gemini_auto:
            threshold = 0.89

        table = embedding_table(config)
        if not table_exists(db, table):
            return []
        rows = db.execute(
            text(f"""
                SELECT candidate.rowid, candidate.distance
                FROM (
                    SELECT rowid, distance FROM {table}
                    WHERE embedding MATCH :embedding AND k = :k
                    ORDER BY distance
                ) AS candidate
                JOIN photos ON photos.id = candidate.rowid
                WHERE photos.is_archived IS FALSE
                ORDER BY candidate.distance
            """),
            {"embedding": embedding_bytes, "k": limit},
        ).all()
        if gemini_auto and rows:
            # On the test library, Gemini ranked the right photo first but
            # also assigned low distances to unrelated photos. Keep the hard
            # cutoff for weak queries and narrow the window around strong hits.
            threshold = min(threshold, rows[0].distance + 0.045)
        logger.debug(f"Vector search: dim={len(query_embedding)} threshold={threshold:.3f}")
        return [(photo_id, distance) for photo_id, distance in rows if distance < threshold]
    except Exception as exc:
        logger.error(f"Error searching embeddings: {exc}")
        return []
