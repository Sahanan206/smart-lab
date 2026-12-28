"""Page Object Model for SmartLab Android (native shell + WebView)."""

from __future__ import annotations

from appium.webdriver.common.appiumby import AppiumBy
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait


class SmartLabAndroidPage:
    ROOT_CONTAINER = (AppiumBy.ID, "com.sahana.smartlab:id/root_container")
    SWIPE_REFRESH = (AppiumBy.ID, "com.sahana.smartlab:id/swipe_refresh")
    WEBVIEW = (AppiumBy.ID, "com.sahana.smartlab:id/webview")
    PROGRESS_BAR = (AppiumBy.ID, "com.sahana.smartlab:id/progress_bar")
    ERROR_VIEW = (AppiumBy.ID, "com.sahana.smartlab:id/error_view")
    RETRY_BUTTON = (AppiumBy.ID, "com.sahana.smartlab:id/retry_button")

    def __init__(self, driver, timeout: int = 25) -> None:
        self.driver = driver
        self.wait = WebDriverWait(driver, timeout)

    def wait_until_loaded(self) -> bool:
        try:
            self.wait.until(EC.presence_of_element_located(self.ROOT_CONTAINER))
        except Exception:
            return False

        # If main-frame DNS/TLS hit an initial hiccup, click Retry once and wait again.
        if self.has_error_view() and not self.is_loaded():
            self.retry_if_offline()

        try:
            self.wait.until(EC.presence_of_element_located(self.WEBVIEW))
            return True
        except Exception:
            return False

    def is_loaded(self) -> bool:
        return len(self.driver.find_elements(*self.WEBVIEW)) > 0

    def has_error_view(self) -> bool:
        return len(self.driver.find_elements(*self.ERROR_VIEW)) > 0

    def retry_if_offline(self) -> bool:
        btns = self.driver.find_elements(*self.RETRY_BUTTON)
        if btns:
            btns[0].click()
            return True
        return False

    def has_root_and_swipe(self) -> bool:
        return (
            len(self.driver.find_elements(*self.ROOT_CONTAINER)) > 0
            and len(self.driver.find_elements(*self.SWIPE_REFRESH)) > 0
        )

    def switch_to_webview(self) -> bool:
        contexts = self.driver.contexts or []
        for ctx in contexts:
            if "WEBVIEW" in ctx:
                self.driver.switch_to.context(ctx)
                return True
        return False

    def switch_to_native(self) -> None:
        self.driver.switch_to.context("NATIVE_APP")
