"""SmartLab JSON API with rate limiting, payload guards, and strict security headers."""

from __future__ import annotations

import hashlib
import ipaddress
import logging
import os
import secrets
import time
from collections import OrderedDict, deque
from threading import Lock
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from redis.asyncio import Redis
from redis.exceptions import RedisError

from backend.calculations import (
    calculate_buffer,
    calculate_media,
    convert_units,
    get_conversion_options,
    simulate_growth,
)

load_dotenv()

logger = logging.getLogger(__name__)
API_VERSION = "1.1.1"
enable_docs = os.getenv("SMARTLAB_ENABLE_DOCS", "false").strip().lower() in {"1", "true", "yes"}
rate_limit_api = max(10, int(os.getenv("SMARTLAB_RATE_LIMIT_PER_MIN", "60")))
rate_limit_health = max(30, int(os.getenv("SMARTLAB_HEALTH_LIMIT_PER_MIN", "120")))
max_body_bytes = max(4096, int(os.getenv("SMARTLAB_MAX_BODY_BYTES", "32768")))
window_seconds = 60.0
max_tracked_clients = 5000
redis_url = os.getenv("REDIS_URL", "").strip()
if os.getenv("RENDER", "").lower() == "true" and not redis_url:
    logger.warning(
        "REDIS_URL is not configured on Render; falling back to single-instance ProcessRateLimitStore."
    )


class ProcessRateLimitStore:
    """Local-development sliding-window limiter."""

    def __init__(self, window: float = 60.0, max_clients: int = 5000) -> None:
        self._window = window
        self._max_clients = max_clients
        self._buckets: OrderedDict[str, deque[float]] = OrderedDict()
        self._lock = Lock()

    async def check(self, key: str, limit: int) -> tuple[bool, int, int]:
        """Return (allowed, remaining, retry_after_seconds)."""
        now = time.monotonic()
        cutoff = now - self._window
        with self._lock:
            bucket = self._buckets.get(key)
            if bucket is None:
                bucket = deque()
                self._buckets[key] = bucket
                if len(self._buckets) > self._max_clients:
                    self._buckets.popitem(last=False)
            else:
                self._buckets.move_to_end(key)

            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= limit:
                retry_after = max(1, int(round((bucket[0] + self._window) - now)))
                return False, 0, retry_after

            bucket.append(now)
            remaining = max(0, limit - len(bucket))
            return True, remaining, 0


_REDIS_LIMIT_SCRIPT = """
local key = KEYS[1]
local limit = tonumber(ARGV[1])
local member = ARGV[2]
local window_ms = tonumber(ARGV[3])
local clock = redis.call('TIME')
local now_ms = tonumber(clock[1]) * 1000 + math.floor(tonumber(clock[2]) / 1000)

redis.call('ZREMRANGEBYSCORE', key, '-inf', now_ms - window_ms)
local count = redis.call('ZCARD', key)
if count >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retry_ms = tonumber(oldest[2]) + window_ms - now_ms
  return {0, 0, math.max(1000, retry_ms)}
end

redis.call('ZADD', key, now_ms, member)
redis.call('PEXPIRE', key, window_ms)
return {1, limit - count - 1, 0}
"""


class RedisRateLimitStore:
    """Atomic shared sliding-window limiter backed by Redis-compatible storage."""

    def __init__(self, url: str) -> None:
        self._redis = Redis.from_url(
            url,
            decode_responses=True,
            socket_connect_timeout=3,
            socket_timeout=3,
            health_check_interval=30,
        )

    async def check(self, key: str, limit: int) -> tuple[bool, int, int]:
        digest = hashlib.sha256(key.encode("utf-8")).hexdigest()
        redis_key = f"smartlab:rate-limit:{digest}"
        result = await self._redis.eval(
            _REDIS_LIMIT_SCRIPT,
            1,
            redis_key,
            limit,
            secrets.token_urlsafe(16),
            int(window_seconds * 1000),
        )
        retry_after = max(1, (int(result[2]) + 999) // 1000) if int(result[2]) else 0
        return bool(int(result[0])), int(result[1]), retry_after


rate_limiter = (
    RedisRateLimitStore(redis_url)
    if redis_url
    else ProcessRateLimitStore(window=window_seconds, max_clients=max_tracked_clients)
)


def _client_ip(request: Request) -> str:
    if os.getenv("RENDER", "").lower() == "true" and request.headers.get("cf-ray"):
        cf_client_ip = request.headers.get("cf-connecting-ip", "").strip()
        try:
            return str(ipaddress.ip_address(cf_client_ip))
        except ValueError:
            pass
    if request.client and request.client.host:
        try:
            return str(ipaddress.ip_address(request.client.host))
        except ValueError:
            return request.client.host[:64]
    return "unknown"


app = FastAPI(
    title="SmartLab API",
    version=API_VERSION,
    description="Educational biotechnology calculation service for SmartLab Pro.",
    docs_url="/docs" if enable_docs else None,
    redoc_url="/redoc" if enable_docs else None,
    openapi_url="/openapi.json" if enable_docs else None,
)


@app.middleware("http")
async def security_and_rate_limit(request: Request, call_next) -> Response:
    # Let CORS preflight requests pass smoothly without consuming API quota
    if request.method == "OPTIONS":
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response

    # Reject oversized payloads before parsing JSON
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > max_body_bytes:
                return JSONResponse(
                    status_code=413,
                    content={"detail": "Request payload is too large."},
                    headers={
                        "X-Content-Type-Options": "nosniff",
                        "X-Frame-Options": "DENY",
                        "Referrer-Policy": "strict-origin-when-cross-origin",
                    },
                )
        except ValueError:
            return JSONResponse(
                status_code=400,
                content={"detail": "Invalid Content-Length header."},
            )

    path = request.url.path
    is_api = path.startswith("/api/")
    limit = rate_limit_api if is_api else rate_limit_health
    scope = "api" if is_api else "general"
    try:
        allowed, remaining, retry_after = await rate_limiter.check(
            f"{scope}:{_client_ip(request)}", limit
        )
    except RedisError:
        logger.exception("Shared rate-limit store is unavailable")
        return JSONResponse(
            status_code=503,
            content={"detail": "Rate limiting is temporarily unavailable."},
            headers={
                "Retry-After": "5",
                "X-Content-Type-Options": "nosniff",
                "X-Frame-Options": "DENY",
                "Referrer-Policy": "strict-origin-when-cross-origin",
            },
        )

    if not allowed:
        return JSONResponse(
            status_code=429,
            content={
                "detail": f"Too many requests. Please wait {retry_after}s before trying again.",
                "retry_after": retry_after,
            },
            headers={
                "Retry-After": str(retry_after),
                "X-RateLimit-Limit": str(limit),
                "X-RateLimit-Remaining": "0",
                "X-Content-Type-Options": "nosniff",
                "X-Frame-Options": "DENY",
                "Referrer-Policy": "strict-origin-when-cross-origin",
            },
        )

    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("X-RateLimit-Limit", str(limit))
    response.headers.setdefault("X-RateLimit-Remaining", str(remaining))
    if is_api:
        response.headers.setdefault("Cache-Control", "no-store")
    return response


# Register CORSMiddleware AFTER http middleware so CORS wraps even 429/413 responses.
default_origins = "https://sahanan206.github.io"
raw_origins = os.getenv("SMARTLAB_CORS_ORIGINS", default_origins).strip() or default_origins
allowed_origins = [origin.strip().rstrip("/") for origin in raw_origins.split(",") if origin.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
    expose_headers=["Retry-After", "X-RateLimit-Limit", "X-RateLimit-Remaining"],
    allow_credentials=False,
)


def _to_dict(model: BaseModel) -> dict[str, Any]:
    return model.model_dump() if hasattr(model, "model_dump") else model.dict()


class BufferRequest(BaseModel):
    target_ph: float = Field(ge=0, le=14)
    pka: float = Field(ge=0, le=14)
    concentration_mm: float = Field(gt=0)
    volume_ml: float = Field(gt=0)
    acid_mw: float = Field(gt=0)
    base_mw: float = Field(gt=0)


class ConversionRequest(BaseModel):
    category: str = Field(min_length=1, max_length=64)
    conversion: str = Field(min_length=1, max_length=64)
    value: float


class MediaRequest(BaseModel):
    concentration_g_l: float = Field(gt=0)
    volume_l: float = Field(gt=0)


class GrowthRequest(BaseModel):
    initial_od: float = Field(gt=0)
    maximum_od: float = Field(gt=0)
    growth_rate: float = Field(gt=0)
    duration_hours: float = Field(gt=0, le=240)
    interval_hours: float = Field(gt=0, le=24)
    glucose_g_l: float = Field(ge=0)


@app.get("/")
def root() -> dict[str, Any]:
    payload: dict[str, Any] = {
        "service": "SmartLab API",
        "version": API_VERSION,
        "status": "ok",
        "health": "/health",
    }
    if enable_docs:
        payload["docs"] = "/docs"
    return payload


@app.get("/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "service": "smartlab-api", "version": API_VERSION}


@app.get("/api/v1/conversions/options")
def conversion_options() -> dict[str, Any]:
    return get_conversion_options()


@app.post("/api/v1/calculations/buffer")
def buffer(request: BufferRequest) -> dict[str, Any]:
    try:
        return calculate_buffer(**_to_dict(request))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/v1/conversions")
def conversion(request: ConversionRequest) -> dict[str, Any]:
    try:
        return convert_units(**_to_dict(request))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/v1/calculations/media")
def media(request: MediaRequest) -> dict[str, Any]:
    try:
        return calculate_media(**_to_dict(request))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/v1/calculations/growth")
def growth(request: GrowthRequest) -> dict[str, Any]:
    try:
        return simulate_growth(**_to_dict(request))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
