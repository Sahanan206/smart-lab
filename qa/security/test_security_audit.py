from __future__ import annotations

from qa.security.run_security_audit import (
    build_security_test_cases,
    probe_live_api,
    run_sast_checks,
)


class _Response:
    def __init__(self, remaining: int, status: int = 200, headers: dict | None = None) -> None:
        self.status = status
        self.headers = {"X-RateLimit-Remaining": str(remaining)}
        self.headers.update(headers or {})

    def __enter__(self) -> _Response:
        return self

    def __exit__(self, *_args) -> None:
        return None


def test_sast_has_no_critical_high_or_medium_findings() -> None:
    findings = run_sast_checks()

    blocking = [
        finding
        for finding in findings
        if finding["severity"] in {"Critical", "High", "Medium"}
    ]
    assert not blocking
    assert any(f["id"] == "SEC-001" and f["severity"] == "Info" for f in findings)
    assert any(f["id"] == "SEC-002" and f["severity"] == "Low" for f in findings)
    assert any(f["id"] == "SEC-004" and f["severity"] == "Info" for f in findings)
    assert not any(f["id"] == "SEC-006" for f in findings)


def test_live_probe_checks_forwarded_header_bucket(monkeypatch) -> None:
    requests = []

    def fake_urlopen(request, timeout):
        requests.append(request)
        return _Response(120 - len(requests))

    monkeypatch.setattr("qa.security.run_security_audit.urllib.request.urlopen", fake_urlopen)

    probes = probe_live_api("https://api.example.test")
    spoof_probe = next(probe for probe in probes if probe["probe"] == "Forwarded-IP spoof resistance")
    spoofed_requests = [
        {name.lower() for name in request.headers}
        for request in requests
        if "198.51.100.73" in request.headers.values()
    ]

    assert spoof_probe["status"] == "PASS"
    assert len(requests) == 10
    assert any("x-forwarded-for" in headers for headers in spoofed_requests)
    assert any("cf-connecting-ip" in headers for headers in spoofed_requests)

    cases = build_security_test_cases(probes)
    assert len(cases) == 470
    assert next(case for case in cases if case["id"] == "SEC_DAST_002")["status"] == "PASS"


def test_live_probe_fails_when_forged_forwarded_ip_gets_new_bucket(monkeypatch) -> None:
    requests = []

    def fake_urlopen(request, timeout):
        requests.append(request)
        remaining = 119 if len(requests) == 9 else 120 - len(requests)
        return _Response(remaining)

    monkeypatch.setattr("qa.security.run_security_audit.urllib.request.urlopen", fake_urlopen)

    probes = probe_live_api("https://api.example.test")
    spoof_probe = next(probe for probe in probes if probe["probe"] == "Forwarded-IP spoof resistance")
    spoof_case = next(
        case
        for case in build_security_test_cases(probes)
        if case["id"] == "SEC_DAST_002"
    )

    assert spoof_probe["status"] == "FAIL"
    assert spoof_case["status"] == "FAIL"


def test_live_probe_accepts_cloudflare_edge_block_of_managed_ip_header(monkeypatch) -> None:
    requests = []

    def fake_urlopen(request, timeout):
        requests.append(request)
        if len(requests) == 10:
            return _Response(
                0,
                status=403,
                headers={"Server": "cloudflare", "X-Frame-Options": "SAMEORIGIN"},
            )
        return _Response(120 - len(requests))

    monkeypatch.setattr("qa.security.run_security_audit.urllib.request.urlopen", fake_urlopen)

    probes = probe_live_api("https://api.example.test")

    assert next(
        probe for probe in probes if probe["probe"] == "Forwarded-IP spoof resistance"
    )["status"] == "PASS"


def test_live_probe_does_not_treat_application_403_as_edge_block(monkeypatch) -> None:
    requests = []

    def fake_urlopen(request, timeout):
        requests.append(request)
        if len(requests) == 10:
            return _Response(
                0,
                status=403,
                headers={"Server": "cloudflare", "CF-Ray": "test-ray", "X-Frame-Options": "DENY"},
            )
        return _Response(120 - len(requests))

    monkeypatch.setattr("qa.security.run_security_audit.urllib.request.urlopen", fake_urlopen)

    probes = probe_live_api("https://api.example.test")

    assert next(
        probe for probe in probes if probe["probe"] == "Forwarded-IP spoof resistance"
    )["status"] == "FAIL"


def test_dast_cases_are_skipped_without_live_probes() -> None:
    cases = build_security_test_cases([])

    assert sum(case["status"] == "SKIP" for case in cases) == 40
