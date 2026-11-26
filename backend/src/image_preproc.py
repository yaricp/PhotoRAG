"""Prepare an upright inference copy without modifying the source image."""

import base64
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps

_BUDGETS = {"clip": 768, "vision": 1536, "ollama_vision": 768, "document": 768, "ollama_document": 1536, "ocr": None}


def fit_image(image: Image.Image, max_side: int | None = None) -> Image.Image:
    result = ImageOps.exif_transpose(image)
    if max_side is not None:
        result.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    return result


def model_image_url(file_path: str, role: str) -> str:
    data = Path(file_path).read_bytes()
    with Image.open(BytesIO(data)) as source:
        mime = source.get_format_mimetype()
        limit = _BUDGETS[role]
        if (
            limit is not None
            and max(source.size) > limit
            or source.getexif().get(274, 1) != 1
            or mime not in {"image/jpeg", "image/png", "image/webp"}
        ):
            image = fit_image(source, limit).convert("RGB")
            output = BytesIO()
            image.save(output, format="PNG" if role == "ocr" else "JPEG", quality=90)
            data = output.getvalue()
            mime = "image/png" if role == "ocr" else "image/jpeg"
    return f"data:{mime};base64,{base64.b64encode(data).decode('ascii')}"
