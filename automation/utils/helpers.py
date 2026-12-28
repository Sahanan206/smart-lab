"""Logging, screenshot, console-log, and deployment validation helpers."""

from __future__ import annotations

import logging
import re
from pathlib import Path
from typing import Any
from urllib.parse import urljoin

import requests
from selenium.webdriver.remote.webdriver import WebDriver


def setup_logger(log_path: Path) -> logging.Logger:
    log_path.parent.mkdir(parents=True, exist_ok=True)
    logger = logging.getLogger("smartlab.selenium")
    logger.setLevel(logging.INFO)
    logger.handlers.clear()
    fh = logging.FileHandler(log_path, encoding="utf-8")
    fh.setFormatter(logging.Formatter("%(asctime)s [%(levelname)s] %(message)s"))
    logger.addHandler(fh)
    return logger


def capture_screenshot(driver: WebDriver, screenshots_dir: Path, test_id: str) -> str:
    screenshots_dir.mkdir(parents=True, exist_ok=True)
    safe = re.sub(r"[^A-Za-z0-9._-]", "_", test_id)
    dest = screenshots_dir / f"{safe}.png"
    try:
        driver.save_screenshot(str(dest))
        return f"../Screenshots/{dest.name}"
    except Exception:
        return ""


def collect_console_logs(driver: WebDriver) -> list[dict[str, Any]]:
    try:
        return driver.get_log("browser")
    except Exception:
        return []


def verify_live_deployment(base_url: str, timeout: int = 20) -> dict[str, Any]:
    """Verify HTTP 200, CSS assets, JS assets, and main SPA markup on LIVE URL."""
    diagnostics: dict[str, Any] = {"base_url": base_url, "ok": False, "checks": []}
    resp = requests.get(base_url, timeout=timeout, headers={"Cache-Control": "no-cache"})
    diagnostics["http_status"] = resp.status_code
    diagnostics["checks"].append(("GET index.html", resp.status_code == 200, f"HTTP {resp.status_code}"))
    if resp.status_code != 200:
        return diagnostics

    html = resp.text
    has_root = 'id="auth-screen"' in html and 'id="app-shell"' in html
    diagnostics["checks"].append(("Main page DOM markers", has_root, "auth-screen & app-shell present" if has_root else "missing SPA markers"))

    asset_urls = re.findall(r'(?:href|src)="((?:css|js|assets)/[^"]+)"', html)
    all_ok = has_root and len(asset_urls) > 0
    for rel in asset_urls:
        full = urljoin(base_url, rel)
        ar = requests.get(full, timeout=timeout)
        ok = ar.status_code == 200 and len(ar.content) > 0
        diagnostics["checks"].append((f"Asset {rel}", ok, f"HTTP {ar.status_code} ({len(ar.content)} bytes)"))
        if not ok:
            all_ok = False

    diagnostics["ok"] = all_ok
    return diagnostics
