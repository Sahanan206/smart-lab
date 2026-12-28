"""Environment-driven Selenium configuration (forbids localhost)."""

from __future__ import annotations

import os
from urllib.parse import urlparse


def get_base_url() -> str:
    url = os.getenv("BASE_URL", "").strip()
    if not url:
        raise RuntimeError(
            "BASE_URL environment variable is required (e.g., https://sahanan206.github.io/smart-lab/)."
        )
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme not in {"http", "https"} or not host:
        raise RuntimeError(f"Invalid BASE_URL: {url}")
    if host in {"localhost", "127.0.0.1", "0.0.0.0", "::1"}:
        raise RuntimeError(f"Refusing to run Selenium against localhost ({host}). Set BASE_URL to the LIVE site.")
    return url if url.endswith("/") else url + "/"


def get_api_base_url() -> str:
    return os.getenv("API_BASE_URL", "https://smart-lab-v9i9.onrender.com").strip().rstrip("/")


HEADLESS = os.getenv("SELENIUM_HEADLESS", "true").lower() in {"1", "true", "yes"}
EXPLICIT_WAIT_S = int(os.getenv("SELENIUM_WAIT_SECONDS", "15"))
RETRY_COUNT = int(os.getenv("SELENIUM_RETRIES", "1"))
PAGE_LOAD_TIMEOUT_S = int(os.getenv("SELENIUM_PAGE_TIMEOUT", "30"))
