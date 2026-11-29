from langchain_core.messages import HumanMessage
from loguru import logger

from src.ai.message_content import message_content_text
from src.image_preproc import model_image_url

OCR_PROMPT = (
    "Extract all text visible in this image. "
    "Return only the extracted text, preserving line breaks. "
    "Return an empty string if no text is present."
)


class RemoteOCR:
    """Extract text from images using a remote vision-capable LLM."""

    def __init__(self, llm):
        self.llm = llm

    def extract_text(self, file_path: str) -> str:
        image_b64 = model_image_url(file_path, "ocr")
        msg = HumanMessage(
            content=[
                {"type": "image_url", "image_url": {"url": image_b64}},
                {"type": "text", "text": OCR_PROMPT},
            ]
        )
        try:
            response = self.llm.invoke([msg])
            return message_content_text(response.content).strip()
        except Exception as exc:
            logger.error("[RemoteOCR] LLM call failed: {}", type(exc).__name__)
            raise
