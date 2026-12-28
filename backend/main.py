"""SmartLab JSON API with rate limiting, payload guards, and strict security headers."""

from __future__ import annotations

import os
import time
from collections import OrderedDict, deque
from threading import Lock
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from backend.calculations import (
    calculate_buffer,
    calculate_media,
    convert_units,
    get_conversion_options,
    simulate_growth,
)

load_dotenv()

enable_docs = os.getenv("SMARTLAB_ENABLE_DOCS", "false").strip().lower() in {"1", "true", "yes"}
rate_limit_api = max(10, int(os.getenv("SMARTLAB_RATE_LIMIT_PER_MIN", "60")))
rate_limit_health = max(30, int(os.getenv("SMARTLAB_HEALTH_LIMIT_PER_MIN", "120")))
max_body_bytes = max(4096, int(os.getenv("SMARTLAB_MAX_BODY_BYTES", "32768")))
window_seconds = 60.0
max_tracked_clients = 5000


class SlidingWindowRateLimiter:
    """Thread-safe, memory-bounded per-client sliding-window rate limiter."""

    def __init__(self, window: float = 60.0, max_clients: int = 5000) -> None:
        self._window = window
        self._max_clients = max_clients
        self._buckets: OrderedDict[str, deque[float]] = OrderedDict()
        self._lock = Lock()

    def check(self, key: str, limit: int) -> tuple[bool, int, int]:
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


rate_limiter = SlidingWindowRateLimiter(window=window_seconds, max_clients=max_tracked_clients)


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        # Take the leftmost non-empty client address behind proxy (Render)
        first = forwarded.split(",")[0].strip()
        if first:
            return first[:64]
    if request.client and request.client.host:
        return request.client.host[:64]
    return "unknown"


app = FastAPI(
    title="SmartLab API",
    version="1.1.0",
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
    allowed, remaining, retry_after = rate_limiter.check(f"{scope}:{_client_ip(request)}", limit)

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
        "version": "1.1.0",
        "status": "ok",
        "health": "/health",
    }
    if enable_docs:
        payload["docs"] = "/docs"
    return payload


@app.get("/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "service": "smartlab-api", "version": "1.1.0"}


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
