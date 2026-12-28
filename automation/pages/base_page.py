"""Page Object Model base class with explicit waits."""

from __future__ import annotations

from selenium.webdriver.common.by import By
from selenium.webdriver.remote.webdriver import WebDriver
from selenium.webdriver.remote.webelement import WebElement
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

from automation.config.settings import EXPLICIT_WAIT_S


class BasePage:
    def __init__(self, driver: WebDriver, base_url: str, timeout: int = EXPLICIT_WAIT_S) -> None:
        self.driver = driver
        self.base_url = base_url
        self.wait = WebDriverWait(driver, timeout)

    def open(self, path_or_hash: str = "") -> None:
        self.driver.get(f"{self.base_url}{path_or_hash}")

    def visible(self, locator: tuple[str, str]) -> WebElement:
        return self.wait.until(EC.visibility_of_element_located(locator))

    def present(self, locator: tuple[str, str]) -> WebElement:
        return self.wait.until(EC.presence_of_element_located(locator))

    def click(self, locator: tuple[str, str]) -> None:
        self.wait.until(EC.element_to_be_clickable(locator)).click()

    def exists(self, locator: tuple[str, str]) -> bool:
        return len(self.driver.find_elements(*locator)) > 0

    def is_hidden(self, element_id: str) -> bool:
        el = self.driver.find_element(By.ID, element_id)
        return "hidden" in (el.get_attribute("class") or "").split()

    def js(self, script: str, *args):
        return self.driver.execute_script(script, *args)
