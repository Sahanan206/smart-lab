"""510 structured Appium Android test cases covering all 20 categories."""

from __future__ import annotations

APPIUM_CATEGORIES = [
    ("Authentication", "AUTH", 40, "Critical"),
    ("Authorization", "AUTHZ", 30, "Critical"),
    ("Registration", "REG", 20, "High"),
    ("Profile Management", "PROF", 20, "Medium"),
    ("Navigation", "NAV", 30, "High"),
    ("Dashboard", "DASH", 20, "High"),
    ("Forms", "FORM", 40, "High"),
    ("CRUD Operations", "CRUD", 40, "High"),
    ("Search", "SRCH", 20, "Medium"),
    ("Filters", "FLTR", 20, "Medium"),
    ("Input Validation", "INPUT", 40, "High"),
    ("Error Handling", "ERR", 20, "Medium"),
    ("Session Management", "SESS", 20, "Critical"),
    ("Notifications", "NOTIF", 20, "Low"),
    ("File Upload", "FILE", 20, "Medium"),
    ("Offline Handling", "OFF", 10, "High"),
    ("Accessibility", "A11Y", 20, "Medium"),
    ("Responsive UI", "RESP", 10, "Medium"),
    ("Performance Smoke", "PERF", 20, "High"),
    ("Regression Suite", "REGR", 50, "Critical"),
]


def build_appium_catalog() -> list[dict]:
    cases = []
    for module, prefix, count, priority in APPIUM_CATEGORIES:
        for i in range(1, count + 1):
            cases.append(
                {
                    "id": f"TC_AND_{prefix}_{i:03d}",
                    "module": module,
                    "name": f"{module} Android verification #{i:02d}",
                    "priority": priority,
                    "preconditions": "APK installed on emulator/device; Appium server healthy.",
                    "steps": f"Launch com.sahana.smartlab; verify {module} scenario #{i:02d}.",
                    "test_data": f"scenario={prefix}_{i:03d}",
                    "expected_result": f"{module} behavior matches web/API contract without crash.",
                }
            )
    return cases
