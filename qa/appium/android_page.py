"""Page Object Model for SmartLab Android (native shell + WebView)."""

from __future__ import annotations

from appium.webdriver.common.appiumby import AppiumBy


class SmartLabAndroidPage:
    ROOT_CONTAINER = (AppiumBy.ID, "com.sahana.smartlab:id/root_container")
    SWIPE_REFRESH = (AppiumBy.ID, "com.sahana.smartlab:id/swipe_refresh")
    WEBVIEW = (AppiumBy.ID, "com.sahana.smartlab:id/webview")
    PROGRESS_BAR = (AppiumBy.ID, "com.sahana.smartlab:id/progress_bar")
    ERROR_VIEW = (AppiumBy.ID, "com.sahana.smartlab:id/error_view")
    RETRY_BUTTON = (AppiumBy.ID, "com.sahana.smartlab:id/retry_button")

    def __init__(self, driver) -> None:
        self.driver = driver

    def is_loaded(self) -> bool:
        return len(self.driver.find_elements(*self.WEBVIEW)) > 0

    def switch_to_webview(self) -> bool:
        contexts = self.driver.contexts or []
        for ctx in contexts:
            if "WEBVIEW" in ctx:
                self.driver.switch_to.context(ctx)
                return True
        return False

    def switch_to_native(self) -> None:
        self.driver.switch_to.context("NATIVE_APP")
