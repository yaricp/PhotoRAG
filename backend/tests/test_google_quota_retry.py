from datetime import datetime, timedelta, timezone

from src.google_quota_retry import google_quota_retry_delay


def test_daily_google_quota_waits_until_after_the_next_pacific_reset(monkeypatch):
    monkeypatch.setattr("src.google_quota_retry.random.uniform", lambda low, high: 0)
    now = datetime(2026, 10, 26, 18, 0, tzinfo=timezone.utc)

    delay = google_quota_retry_delay(
        "429 RESOURCE_EXHAUSTED quotaId=GenerateRequestsPerDayPerProjectPerModel-FreeTier",
        attempt=0,
        now=now,
    )

    assert delay == timedelta(hours=13, minutes=5)


def test_transient_google_quota_uses_server_retry_delay_and_jitter(monkeypatch):
    monkeypatch.setattr("src.google_quota_retry.random.uniform", lambda low, high: 0)

    delay = google_quota_retry_delay(
        "429 RESOURCE_EXHAUSTED. Please retry in 37.5s.",
        attempt=0,
        now=datetime(2026, 10, 26, 18, 0, tzinfo=timezone.utc),
    )

    assert delay == timedelta(seconds=37.5)
    retry_info_delay = google_quota_retry_delay(
        "429 RESOURCE_EXHAUSTED. {'retryDelay': '37s'}",
        attempt=0,
        now=datetime(2026, 10, 26, 18, 0, tzinfo=timezone.utc),
    )
    assert retry_info_delay == timedelta(seconds=37)


def test_transient_google_quota_uses_bounded_exponential_backoff_without_server_hint(monkeypatch):
    monkeypatch.setattr("src.google_quota_retry.random.uniform", lambda low, high: 0)
    now = datetime(2026, 10, 26, 18, 0, tzinfo=timezone.utc)

    assert google_quota_retry_delay("429 RESOURCE_EXHAUSTED", attempt=0, now=now) == timedelta(seconds=30)
    assert google_quota_retry_delay("429 RESOURCE_EXHAUSTED", attempt=3, now=now) == timedelta(minutes=4)
    assert google_quota_retry_delay("401 UNAUTHENTICATED", attempt=3, now=now) is None
