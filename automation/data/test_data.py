"""Reusable scientific calculation & validation test data."""

from __future__ import annotations

WEAK_PASSWORDS = [
    "abc",
    "12345678",
    "password",
    "PASSWORD1!",
    "password1!",
    "Password!",
    "Password1",
    "Short1!",
    "alllower123",
    "ALLUPPER123",
]

STRONG_PASSWORDS = [
    "SmartLab#2026",
    "BioTech!99Aa",
    "Buffer_pH7.4!",
    "Culture$2026X",
    "Growth@OD600a",
]

INVALID_EMAILS = [
    "",
    "plainaddress",
    "missing-at.com",
    "@nodomain.com",
    "user@",
    "user@domain",
    "user name@domain.com",
    "user@@domain.com",
    "user@.com",
    "user@domain..com",
]

BUFFER_TEST_CASES = [
    {"target_ph": 7.4, "pka": 7.2, "concentration_mm": 100, "volume_ml": 500, "acid_mw": 120, "base_mw": 142},
    {"target_ph": 8.0, "pka": 8.06, "concentration_mm": 50, "volume_ml": 500, "acid_mw": 157.6, "base_mw": 121.14},
    {"target_ph": 4.8, "pka": 4.76, "concentration_mm": 100, "volume_ml": 250, "acid_mw": 60.05, "base_mw": 82.03},
    {"target_ph": 7.5, "pka": 7.55, "concentration_mm": 25, "volume_ml": 1000, "acid_mw": 238.3, "base_mw": 260.29},
    {"target_ph": 6.1, "pka": 6.15, "concentration_mm": 50, "volume_ml": 500, "acid_mw": 195.24, "base_mw": 217.22},
]

MEDIA_TEST_CASES = [
    {"medium": "LB Broth", "concentration_g_l": 25.0, "volume_l": 0.5, "expected_g": 12.5},
    {"medium": "Nutrient Broth", "concentration_g_l": 13.0, "volume_l": 1.0, "expected_g": 13.0},
    {"medium": "Nutrient Agar", "concentration_g_l": 28.0, "volume_l": 0.25, "expected_g": 7.0},
    {"medium": "Custom", "concentration_g_l": 37.0, "volume_l": 2.0, "expected_g": 74.0},
]

RESPONSIVE_VIEWPORTS = [
    (360, 740),
    (390, 844),
    (412, 915),
    (480, 800),
    (600, 960),
    (768, 1024),
    (820, 1180),
    (912, 1368),
    (1024, 768),
    (1280, 720),
    (1366, 768),
    (1440, 900),
    (1536, 864),
    (1600, 900),
    (1920, 1080),
    (375, 667),
    (430, 932),
    (540, 720),
    (1180, 820),
    (2560, 1440),
]
