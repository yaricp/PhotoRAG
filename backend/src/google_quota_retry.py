"""Bounded scheduling delays for Gemini rate-limit and daily-quota retries."""

from __future__ import annotations

import random
import re
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

_PACIFIC = ZoneInfo("America/Los_Angeles")
_RETRY_IN = re.compile(r"retry\s+in\s+(\d+(?:\.\d+)?)\s*s", re.IGNORECASE)
_RETRY_DELAY = re.compile(r"retrydelay\s*[\"']?\s*[:=]\s*[\"']?\s*(\d+(?:\.\d+)?)\s*s", re.IGNORECASE)
_MAX_RETRY_HINT_SECONDS = 24 * 60 * 60
_MAX_EXPONENTIAL_SECONDS = 6 * 60 * 60


def google_quota_retry_delay(error: Exception | str, attempt: int, now: datetime | None = None) -> timedelta | None:
    """Return a jittered retry delay for a Gemini 429, or ``None`` otherwise.

    Gemini daily request limits reset at midnight Pacific. Those failures need
    to stay queued until the next reset; transient RPM/TPM failures honor the
    provider's RetryInfo when present, then use bounded exponential backoff.
    """
    message = str(error)
    lowered = message.lower()
    if not re.search(r"\b429\b", lowered) and "resource_exhausted" not in lowered:
        return None

    normalized = re.sub(r"[^a-z0-9]", "", lowered)
    if "perday" in normalized or "requestsperday" in normalized or "requestspersday" in normalized:
        current = now or datetime.now(timezone.utc)
        if current.tzinfo is None:
            current = current.replace(tzinfo=timezone.utc)
        current_pacific = current.astimezone(_PACIFIC)
        next_reset = current_pacific.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)
        delay = next_reset.astimezone(timezone.utc) - current.astimezone(timezone.utc) + timedelta(minutes=5)
        return delay + timedelta(seconds=random.uniform(0, 180))

    retry_match = _RETRY_IN.search(message) or _RETRY_DELAY.search(message)
    if retry_match:
        server_delay = min(float(retry_match.group(1)), _MAX_RETRY_HINT_SECONDS)
        jitter = random.uniform(0, min(30, max(1, server_delay * 0.1)))
        return timedelta(seconds=server_delay + jitter)

    exponent = min(max(attempt, 0), 10)
    base = min(30 * (2**exponent), _MAX_EXPONENTIAL_SECONDS)
    return timedelta(seconds=base + random.uniform(0, min(30, max(1, base * 0.2))))
