from __future__ import annotations

import asyncio
import hashlib

from starlette.requests import Request

from backend.main import ProcessRateLimitStore, RedisRateLimitStore, _client_ip


def _request(headers: dict[str, str] | None = None) -> Request:
    encoded_headers = [
        (name.lower().encode("ascii"), value.encode("ascii"))
        for name, value in (headers or {}).items()
    ]
    return Request(
        {
            "type": "http",
            "method": "GET",
            "scheme": "http",
            "path": "/health",
            "query_string": b"",
            "headers": encoded_headers,
            "client": ("203.0.113.8", 1234),
            "server": ("testserver", 80),
        }
    )


def test_untrusted_forwarded_for_uses_socket_peer(monkeypatch) -> None:
    monkeypatch.delenv("RENDER", raising=False)

    assert _client_ip(_request({"X-Forwarded-For": "198.51.100.7"})) == "203.0.113.8"


def test_render_uses_valid_cloudflare_client_ip(monkeypatch) -> None:
    monkeypatch.setenv("RENDER", "true")
    request = _request(
        {
            "CF-Ray": "test-ray",
            "CF-Connecting-IP": "2001:db8::7",
            "X-Forwarded-For": "198.51.100.7",
        }
    )

    assert _client_ip(request) == "2001:db8::7"


def test_render_without_cloudflare_marker_uses_socket_peer(monkeypatch) -> None:
    monkeypatch.setenv("RENDER", "true")
    request = _request({"CF-Connecting-IP": "198.51.100.7"})

    assert _client_ip(request) == "203.0.113.8"


def test_process_limiter_enforces_window() -> None:
    limiter = ProcessRateLimitStore(window=60, max_clients=10)

    first = asyncio.run(limiter.check("api:203.0.113.8", 1))
    second = asyncio.run(limiter.check("api:203.0.113.8", 1))

    assert first == (True, 0, 0)
    assert second[0] is False
    assert second[1] == 0
    assert second[2] > 0


def test_redis_limiter_hashes_client_key_and_uses_atomic_script() -> None:
    class FakeRedis:
        async def eval(self, script, key_count, redis_key, limit, member, window_ms):
            self.arguments = (script, key_count, redis_key, limit, member, window_ms)
            return [1, 59, 0]

    limiter = RedisRateLimitStore("redis://unused")
    fake = FakeRedis()
    limiter._redis = fake

    result = asyncio.run(limiter.check("api:203.0.113.8", 60))

    assert result == (True, 59, 0)
    script, key_count, redis_key, limit, member, window_ms = fake.arguments
    expected_hash = hashlib.sha256(b"api:203.0.113.8").hexdigest()
    assert key_count == 1
    assert redis_key == f"smartlab:rate-limit:{expected_hash}"
    assert limit == 60
    assert member
    assert window_ms == 60_000
    assert "ZREMRANGEBYSCORE" in script
    assert "redis.call('TIME')" in script


def test_render_imports_cleanly_without_redis_url(monkeypatch) -> None:
    import importlib
    import backend.main as main_mod

    monkeypatch.setenv("RENDER", "true")
    monkeypatch.delenv("REDIS_URL", raising=False)
    reloaded = importlib.reload(main_mod)

    assert isinstance(reloaded.rate_limiter, reloaded.ProcessRateLimitStore)
    assert reloaded.health()["version"] == reloaded.API_VERSION
