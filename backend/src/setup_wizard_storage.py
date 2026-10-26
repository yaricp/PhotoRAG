"""Persist folder choices collected before the backend starts.

The setup wizard only stages scanner paths in app_settings. The folder scan
queue creates its progress row once it begins work, when it can calculate the
correct total step count.
"""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Iterable, Mapping
from contextlib import closing


def _non_empty_path(value: object, label: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{label} must be a non-empty path")
    return value


def persist_wizard_folders(
    database_path: str,
    watchers: Iterable[Mapping[str, object]],
    scan_paths: Iterable[object],
) -> None:
    """Upsert watcher records and stage deduplicated scans in one transaction."""
    watcher_by_path: dict[str, str] = {}
    for watcher in watchers:
        path = _non_empty_path(watcher.get("path"), "watcher path")
        destination_path = _non_empty_path(
            watcher.get("destination_path"), "watcher destination path"
        )
        if path in watcher_by_path:
            raise ValueError(f"duplicate watcher source {path!r}")
        watcher_by_path[path] = destination_path

    unique_scans = list(dict.fromkeys(_non_empty_path(path, "scan path") for path in scan_paths))
    with closing(sqlite3.connect(database_path, timeout=30)) as db:
        with db:
            db.execute("BEGIN IMMEDIATE")
            ownership = db.execute(
                "SELECT value FROM app_settings WHERE key = ?",
                ("setup_wizard_watchers",),
            ).fetchone()
            owned_paths: list[str] = []
            ownership_is_valid = False
            if ownership:
                try:
                    stored_paths = json.loads(ownership[0])
                    if isinstance(stored_paths, list) and all(
                        isinstance(path, str) for path in stored_paths
                    ):
                        owned_paths = stored_paths
                        ownership_is_valid = True
                except (TypeError, json.JSONDecodeError):
                    pass

            current_paths = set(watcher_by_path)
            for path in owned_paths:
                if path not in current_paths:
                    db.execute("DELETE FROM watchers WHERE path = ?", (path,))

            next_owned_paths: list[str] = []
            for path, destination_path in watcher_by_path.items():
                existed_before = db.execute(
                    "SELECT 1 FROM watchers WHERE path = ?", (path,)
                ).fetchone() is not None
                db.execute(
                    """
                    INSERT INTO watchers (path, destination_path, status)
                    VALUES (?, ?, 'pending')
                    ON CONFLICT(path) DO UPDATE SET destination_path = excluded.destination_path
                    """,
                    (path, destination_path),
                )
                if path in owned_paths or not existed_before:
                    next_owned_paths.append(path)

            if next_owned_paths:
                db.execute(
                    """
                    INSERT INTO app_settings (key, value)
                    VALUES (?, ?)
                    ON CONFLICT(key) DO UPDATE SET value = excluded.value
                    """,
                    ("setup_wizard_watchers", json.dumps(next_owned_paths)),
                )
            elif ownership_is_valid:
                db.execute("DELETE FROM app_settings WHERE key = ?", ("setup_wizard_watchers",))

            if unique_scans:
                db.execute(
                    """
                    INSERT INTO app_settings (key, value)
                    VALUES (?, ?)
                    ON CONFLICT(key) DO UPDATE SET value = excluded.value
                    """,
                    (
                        "pending_folder_scans",
                        json.dumps({"scans": unique_scans}),
                    ),
                )
            else:
                db.execute("DELETE FROM app_settings WHERE key = ?", ("pending_folder_scans",))
