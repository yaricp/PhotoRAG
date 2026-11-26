from base64 import b64decode
from io import BytesIO

import pytest
from PIL import Image

from src.image_preproc import model_image_url


@pytest.mark.parametrize(
    ("role", "expected"),
    [
        ("ollama_vision", (768, 384)),
        ("vision", (1536, 768)),
        ("clip", (768, 384)),
        ("document", (768, 384)),
        ("ollama_document", (1536, 768)),
        ("ocr", (2000, 1000)),
    ],
)
def test_model_payload_respects_role_budget(tmp_path, role, expected):
    path = tmp_path / "sample.png"
    Image.new("RGB", (2000, 1000)).save(path)
    original = path.read_bytes()
    header, encoded = model_image_url(str(path), role).split(",", 1)
    data = b64decode(encoded)
    with Image.open(BytesIO(data)) as image:
        assert image.size == expected
        assert header == f"data:{image.get_format_mimetype()};base64"
    assert path.read_bytes() == original
    if role == "ocr":
        assert data == original


def test_ocr_rotates_without_losing_resolution(tmp_path):
    path = tmp_path / "portrait.jpg"
    image = Image.new("RGB", (2000, 1000))
    exif = image.getexif()
    exif[274] = 6
    image.save(path, exif=exif)
    data = b64decode(model_image_url(str(path), "ocr").split(",", 1)[1])
    with Image.open(BytesIO(data)) as result:
        assert result.size == (1000, 2000)
        assert result.getexif().get(274, 1) == 1
