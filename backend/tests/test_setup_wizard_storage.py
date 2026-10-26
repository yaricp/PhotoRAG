import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

from src.setup_wizard_storage import persist_wizard_folders


class SetupWizardFolderPersistenceTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_path = str(Path(self.temp_dir.name) / "wizard.sqlite3")
        with sqlite3.connect(self.database_path) as db:
            db.executescript(
                """
                CREATE TABLE watchers (
                    id INTEGER PRIMARY KEY,
                    path TEXT UNIQUE,
                    destination_path TEXT,
                    status TEXT,
                    updated_at TEXT
                );
                CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
                CREATE TABLE folder_scanners (
                    id INTEGER PRIMARY KEY,
                    path TEXT UNIQUE,
                    total_steps INTEGER DEFAULT 0,
                    scanned_steps INTEGER DEFAULT 0
                );
                """
            )

    def tearDown(self):
        self.temp_dir.cleanup()

    def read_rows(self):
        with sqlite3.connect(self.database_path) as db:
            watchers = db.execute("SELECT path, destination_path, status FROM watchers ORDER BY path").fetchall()
            settings = dict(db.execute("SELECT key, value FROM app_settings"))
            scanners = db.execute("SELECT path FROM folder_scanners").fetchall()
        return watchers, settings, scanners

    def test_watch_only_creates_pending_watcher_without_scanner_or_pending_key(self):
        persist_wizard_folders(
            self.database_path,
            [{"path": "/photos/inbox", "destination_path": "/photos/library"}],
            [],
        )

        watchers, settings, scanners = self.read_rows()
        self.assertEqual(watchers, [("/photos/inbox", "/photos/library", "pending")])
        self.assertNotIn("pending_folder_scans", settings)
        self.assertEqual(scanners, [])

    def test_scan_only_stages_json_path_and_does_not_create_scanner(self):
        persist_wizard_folders(self.database_path, [], ["/photos/archive"])

        watchers, settings, scanners = self.read_rows()
        self.assertEqual(watchers, [])
        self.assertEqual(json.loads(settings["pending_folder_scans"]), {"scans": ["/photos/archive"]})
        self.assertEqual(scanners, [])

    def test_both_persists_watcher_and_scan_and_repeat_save_is_idempotent(self):
        watchers = [
            {"path": "/photos/inbox", "destination_path": "/photos/library"},
            {"path": "/photos/camera", "destination_path": "/photos/processed"},
        ]
        scans = ["/photos/archive", "/photos/old-library", "/photos/archive"]
        persist_wizard_folders(self.database_path, watchers, scans)
        persist_wizard_folders(self.database_path, watchers, scans)

        saved_watchers, settings, scanners = self.read_rows()
        self.assertEqual(
            saved_watchers,
            [
                ("/photos/camera", "/photos/processed", "pending"),
                ("/photos/inbox", "/photos/library", "pending"),
            ],
        )
        self.assertEqual(
            json.loads(settings["pending_folder_scans"]),
            {
                "scans": ["/photos/archive", "/photos/old-library"],
            },
        )
        self.assertEqual(scanners, [])

    def test_empty_deferred_selection_writes_nothing(self):
        persist_wizard_folders(self.database_path, [], [])

        watchers, settings, scanners = self.read_rows()
        self.assertEqual(watchers, [])
        self.assertEqual(settings, {})
        self.assertEqual(scanners, [])

    def test_replacing_wizard_choices_removes_only_previous_wizard_watcher_and_scan(self):
        with sqlite3.connect(self.database_path) as db:
            db.execute(
                "INSERT INTO watchers (path, destination_path, status) VALUES (?, ?, ?)",
                ("/photos/existing-user-watcher", "/photos/user-library", "active"),
            )
        persist_wizard_folders(
            self.database_path,
            [{"path": "/photos/wizard-inbox", "destination_path": "/photos/wizard-library"}],
            ["/photos/wizard-archive"],
        )

        persist_wizard_folders(self.database_path, [], [])

        watchers, settings, scanners = self.read_rows()
        self.assertEqual(watchers, [("/photos/existing-user-watcher", "/photos/user-library", "active")])
        self.assertNotIn("pending_folder_scans", settings)
        self.assertNotIn("setup_wizard_watchers", settings)
        self.assertEqual(scanners, [])

    def test_matching_preexisting_watcher_is_not_claimed_or_deleted(self):
        with sqlite3.connect(self.database_path) as db:
            db.execute(
                "INSERT INTO watchers (path, destination_path, status) VALUES (?, ?, ?)",
                ("/photos/shared", "/photos/user-library", "active"),
            )

        persist_wizard_folders(
            self.database_path,
            [{"path": "/photos/shared", "destination_path": "/photos/selected-library"}],
            [],
        )
        persist_wizard_folders(self.database_path, [], [])

        watchers, settings, _ = self.read_rows()
        self.assertEqual(watchers, [("/photos/shared", "/photos/selected-library", "active")])
        self.assertNotIn("setup_wizard_watchers", settings)

    def test_duplicate_watcher_sources_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "duplicate watcher source"):
            persist_wizard_folders(
                self.database_path,
                [
                    {"path": "/photos/inbox", "destination_path": "/photos/one"},
                    {"path": "/photos/inbox", "destination_path": "/photos/two"},
                ],
                [],
            )


if __name__ == "__main__":
    unittest.main()
