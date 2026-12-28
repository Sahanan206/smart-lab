# SmartLab Backend API

FastAPI calculation service for SmartLab Pro.

## Files

- `main.py` — FastAPI REST endpoints, strict CORS default (`https://sahanan206.github.io`), security response headers, and OpenAPI docs disabled unless `SMARTLAB_ENABLE_DOCS=true`
- `calculations.py` — Validated scientific calculation engine
- `database.rules.json` — Firebase Realtime Database Security Rules (strict per-user isolation: only `auth.uid === $uid` can read/write/delete, validates encrypted `AES-GCM-256` payload shape)
- `requirements.txt` — Python dependencies
- `.env.example` — Environment variable template

## Environment Variables

| Variable | Default | Purpose |
|---|---|---|
| `SMARTLAB_CORS_ORIGINS` | `https://sahanan206.github.io` | Comma-separated allowed browser origins |
| `SMARTLAB_ENABLE_DOCS` | `false` | Set `true` locally to expose `/docs`, `/redoc`, `/openapi.json` |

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
- **Environment Variable:** `SMARTLAB_CORS_ORIGINS=https://sahanan206.github.io`
