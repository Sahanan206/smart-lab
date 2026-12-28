"""SmartLab JSON API for the dynamic GitHub Pages frontend."""

from __future__ import annotations

import os
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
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

app = FastAPI(
    title="SmartLab API",
    version="1.0.0",
    description="Educational biotechnology calculation service for SmartLab Pro.",
    docs_url="/docs" if enable_docs else None,
    redoc_url="/redoc" if enable_docs else None,
    openapi_url="/openapi.json" if enable_docs else None,
)

default_origins = "https://sahanan206.github.io"
raw_origins = os.getenv("SMARTLAB_CORS_ORIGINS", default_origins).strip() or default_origins
allowed_origins = [origin.strip().rstrip("/") for origin in raw_origins.split(",") if origin.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
    allow_credentials=False,
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next) -> Response:
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    if request.url.path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
    return response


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
        "version": "1.0.0",
        "status": "ok",
        "health": "/health",
    }
    if enable_docs:
        payload["docs"] = "/docs"
    return payload


@app.get("/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "service": "smartlab-api", "version": "1.0.0"}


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
