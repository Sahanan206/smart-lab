"""WebDriver factory with headless Chrome, console logging, and clean options."""

from __future__ import annotations

from selenium import webdriver
from selenium.webdriver.chrome.options import Options

from automation.config.settings import HEADLESS, PAGE_LOAD_TIMEOUT_S


def create_driver(viewport: tuple[int, int] = (1440, 900)) -> webdriver.Chrome:
    opts = Options()
    if HEADLESS:
        opts.add_argument("--headless=new")
    opts.add_argument("--no-sandbox")
    opts.add_argument("--disable-dev-shm-usage")
    opts.add_argument("--disable-gpu")
    opts.add_argument(f"--window-size={viewport[0]},{viewport[1]}")
    opts.add_argument("--disable-notifications")
    opts.set_capability("goog:loggingPrefs", {"browser": "ALL"})

    driver = webdriver.Chrome(options=opts)
    driver.set_page_load_timeout(PAGE_LOAD_TIMEOUT_S)
    return driver
