from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

from src.graphs.tools import (
    get_photo_details,
    search_photos_metadata,
    search_photos_semantic,
)


@pytest.fixture
def mock_db():
    with patch("src.graphs.tools.SessionLocal") as mock:
        yield mock


@pytest.mark.asyncio
async def test_search_photos_semantic_success(mock_db):
    mock_session = mock_db.return_value

    mock_photo = SimpleNamespace(
        id=1,
        hash="semantic-photo",
        file_path="/Users/sensitive-person/Pictures/private/test.jpg",
        description="A cat",
    )

    with patch("src.graphs.tools.get_photos_by_vector", return_value=[(mock_photo, 0.1)]):
        result = await search_photos_semantic.ainvoke({"query": "cat", "k": 1})
        assert '"id":1' in result
        assert '"description":"A cat"' in result
        assert '"file_path":"test.jpg"' in result
        assert "sensitive-person" not in result


def test_search_photos_semantic_empty(mock_db):
    mock_session = mock_db.return_value
    with patch("src.graphs.tools.get_photos_by_vector", return_value=[]):
        result = search_photos_semantic.invoke({"query": "dog"})
        assert "No photos found" in result


def test_search_photos_metadata_success(mock_db):
    mock_session = mock_db.return_value

    mock_photo = MagicMock()
    mock_photo.id = 2
    mock_photo.file_path = "nature.jpg"
    mock_photo.description = "Forest"

    with patch("src.graphs.tools.get_all_photos", return_value=([mock_photo], 1)):
        result = search_photos_metadata.invoke({"category_id": 1})
        assert "Found 1 photos" in result
        assert "ID: 2" in result


def test_get_photo_details_success(mock_db):
    mock_session = mock_db.return_value

    mock_photo = MagicMock()
    mock_photo.id = 3
    mock_photo.hash = "photo-hash"
    mock_photo.file_path = "/Users/sensitive-person/Pictures/private/office.jpg"
    mock_photo.captured_at = "2023-01-01"
    mock_photo.description = "Work"
    mock_photo.ocr_text = "Hello"
    mock_photo.is_doc = True
    mock_photo.translated_description = None
    mock_photo.offset_time = None
    mock_photo.camera = MagicMock(make="Canon", model="EOS")
    mock_photo.camera.serial_number = None
    mock_photo.geoposition = None
    mock_photo.tags_rel = []
    mock_photo.categories_rel = []

    with patch("src.graphs.tools.get_photo_by_id", return_value=mock_photo):
        result = get_photo_details.invoke({"photo_id": 3})
        assert '"id":3' in result
        assert '"make":"Canon"' in result
        assert '"is_doc":true' in result
        assert '"file_path":"office.jpg"' in result
        assert "sensitive-person" not in result
        assert "/Pictures/private/" not in result
