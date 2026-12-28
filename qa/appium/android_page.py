"""Page Object Model for SmartLab Android (native shell + WebView)."""

from __future__ import annotations

from appium.webdriver.common.appiumby import AppiumBy
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait


class SmartLabAndroidPage:
    ROOT_CONTAINER = (AppiumBy.ID, "com.sahana.smartlab:id/root_container")
    SWIPE_REFRESH = (AppiumBy.ID, "com.sahana.smartlab:id/swipe_refresh")
    SWIPE_REFRESH_CLASS = (AppiumBy.CLASS_NAME, "androidx.swiperefreshlayout.widget.SwipeRefreshLayout")
    WEBVIEW = (AppiumBy.ID, "com.sahana.smartlab:id/webview")
    WEBVIEW_CLASS = (AppiumBy.CLASS_NAME, "android.webkit.WebView")
    PROGRESS_BAR = (AppiumBy.ID, "com.sahana.smartlab:id/progress_bar")
    ERROR_VIEW = (AppiumBy.ID, "com.sahana.smartlab:id/error_view")
    RETRY_BUTTON = (AppiumBy.ID, "com.sahana.smartlab:id/retry_button")

    def __init__(self, driver, timeout: int = 25) -> None:
        self.driver = driver
        self.wait = WebDriverWait(driver, timeout)

    def _safe_contexts(self) -> list[str]:
        try:
            return list(self.driver.contexts or [])
        except Exception:
            return []

    def wait_until_loaded(self) -> bool:
        try:
            self.wait.until(EC.presence_of_element_located(self.ROOT_CONTAINER))
        except Exception:
            return False

        # If main-frame DNS/TLS hit an initial hiccup, click Retry once and wait again.
        if self.has_error_view() and not self.is_loaded():
            self.retry_if_offline()

        try:
            self.wait.until(lambda _d: self.is_loaded())
            return True
        except Exception:
            return False

    def is_loaded(self) -> bool:
        if self.has_error_view():
            return False
        if len(self.driver.find_elements(*self.WEBVIEW)) > 0:
            return True
        if len(self.driver.find_elements(*self.WEBVIEW_CLASS)) > 0:
            return True
        return any("WEBVIEW" in ctx for ctx in self._safe_contexts())

    def has_error_view(self) -> bool:
        return len(self.driver.find_elements(*self.ERROR_VIEW)) > 0

    def retry_if_offline(self) -> bool:
        btns = self.driver.find_elements(*self.RETRY_BUTTON)
        if btns:
            btns[0].click()
            return True
        return False

    def has_root_and_swipe(self) -> bool:
        has_root = len(self.driver.find_elements(*self.ROOT_CONTAINER)) > 0
        has_swipe = (
            len(self.driver.find_elements(*self.SWIPE_REFRESH)) > 0
            or len(self.driver.find_elements(*self.SWIPE_REFRESH_CLASS)) > 0
        )
        return has_root and has_swipe

    def switch_to_webview(self) -> bool:
        contexts = self.driver.contexts or []
        for ctx in contexts:
            if "WEBVIEW" in ctx:
                self.driver.switch_to.context(ctx)
                return True
        return False

    def switch_to_native(self) -> None:
        self.driver.switch_to.context("NATIVE_APP")
