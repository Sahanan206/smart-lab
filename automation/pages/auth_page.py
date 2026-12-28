"""Page Object for the SmartLab Pro Auth Gate (Sign in / Create account / Reset)."""

from __future__ import annotations

from selenium.webdriver.common.by import By

from automation.pages.base_page import BasePage


class AuthPage(BasePage):
    AUTH_SCREEN = (By.ID, "auth-screen")
    APP_SHELL = (By.ID, "app-shell")
    BOOT_LOADER = (By.ID, "boot-loader")
    TAB_SIGNIN = (By.CSS_SELECTOR, '[data-auth-mode="signin"]')
    TAB_SIGNUP = (By.CSS_SELECTOR, '[data-auth-mode="signup"]')
    LINK_RESET = (By.CSS_SELECTOR, 'button[data-auth-mode="reset"]')
    NAME_INPUT = (By.ID, "a-name")
    EMAIL_INPUT = (By.ID, "a-email")
    PASSWORD_INPUT = (By.ID, "a-pass")
    CONFIRM_INPUT = (By.ID, "a-confirm")
    SUBMIT_BTN = (By.ID, "a-submit")
    GOOGLE_BTN = (By.ID, "a-google")
    PW_TOGGLE = (By.CSS_SELECTOR, ".pw-toggle")
    PW_METER = (By.ID, "su-meter")
    PW_MATCH = (By.ID, "su-match")
    MSG_BOX = (By.ID, "auth-msg")
    COOLDOWN_BOX = (By.ID, "cooldown-box")

    def wait_until_ready(self) -> None:
        self.visible(self.AUTH_SCREEN)

    def switch_to_signup(self) -> None:
        self.click(self.TAB_SIGNUP)
        self.visible(self.NAME_INPUT)

    def switch_to_signin(self) -> None:
        self.click(self.TAB_SIGNIN)
        self.visible(self.GOOGLE_BTN)

    def switch_to_reset(self) -> None:
        self.click(self.LINK_RESET)
        self.visible(self.SUBMIT_BTN)
