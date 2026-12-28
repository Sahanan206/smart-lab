# SmartLab Backend API

FastAPI calculation service for SmartLab Pro.

## Security & Reliability

- **Rate limiting:** Atomic Redis-backed sliding-window limiter shared across instances when `REDIS_URL` is configured (`60` req/min on `/api/v1/*`, `120` req/min on `/health`), with graceful fallback to a single-instance in-memory limiter when `REDIS_URL` is unset. Excess requests return `429 Too Many Requests` with `Retry-After` and `X-RateLimit-*` headers.
- **Client IP:** On Render, the limiter uses Cloudflare's edge-provided `CF-Connecting-IP` only when a Cloudflare `CF-Ray` marker is present. It ignores client-controlled `X-Forwarded-For`.
- **Payload size guard:** Rejects requests larger than `32 KB` (`413 Payload Too Large`).
- **CORS:** Defaults to `https://sahanan206.github.io` and wraps even `429`/`413` responses so browsers handle errors cleanly.
- **Security headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Cache-Control: no-store` on `/api/*`.
- **Docs disabled in production:** `/docs`, `/redoc`, and `/openapi.json` return `404` unless `SMARTLAB_ENABLE_DOCS=true`.

## Environment Variables

| Variable | Default | Purpose |
|---|---|---|
| `SMARTLAB_CORS_ORIGINS` | `https://sahanan206.github.io` | Comma-separated allowed browser origins |
| `SMARTLAB_ENABLE_DOCS` | `false` | Set `true` locally to expose `/docs`, `/redoc`, `/openapi.json` |
| `SMARTLAB_RATE_LIMIT_PER_MIN` | `60` | API requests allowed per IP per minute |
| `SMARTLAB_HEALTH_LIMIT_PER_MIN` | `120` | Health/root requests allowed per IP per minute |
| `SMARTLAB_MAX_BODY_BYTES` | `32768` | Maximum allowed request body size |
| `REDIS_URL` | unset (uses single-instance fallback) | Optional private Redis/Valkey connection URL for shared multi-instance rate limits |

## Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/` | Minimal service status |
| `GET` | `/health` | Service health check |
| `GET` | `/api/v1/conversions/options` | Supported unit conversion categories & factors |
| `POST` | `/api/v1/calculations/buffer` | Henderson–Hasselbalch buffer calculation |
| `POST` | `/api/v1/conversions` | Scientific unit conversion |
| `POST` | `/api/v1/calculations/media` | Dehydrated culture media mass |
| `POST` | `/api/v1/calculations/growth` | Theoretical logistic microbial growth simulation |

## Render Deployment

- **Branch:** `main`
- **Build Command:** `pip install -r backend/requirements.txt`
- **Start Command:** `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`
- **Environment Variables:** `SMARTLAB_CORS_ORIGINS=https://sahanan206.github.io`, optional `REDIS_URL=<private Redis/Valkey URL>`
