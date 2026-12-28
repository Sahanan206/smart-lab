# SmartLab Backend API

FastAPI calculation service extracted and cleaned up from `pdd-app`.

## Structure

- `main.py` — FastAPI REST endpoints and CORS configuration
- `calculations.py` — Validated scientific calculation engine
- `supabase_schema.sql` — Owner-scoped Row Level Security schema for Supabase `calculation_history`
- `requirements.txt` — Python dependencies
- `.env.example` — Environment variable template

## Run Locally

From the repository root (`smart-lab/`):

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements.txt
uvicorn backend.main:app --host 127.0.0.1 --port 8001 --reload
```

- Health check: `http://127.0.0.1:8001/health`
- Interactive API docs: `http://127.0.0.1:8001/docs`

## Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/` | API info |
| `GET` | `/health` | Service health status |
| `GET` | `/api/v1/conversions/options` | Supported conversion categories & factors |
| `POST` | `/api/v1/calculations/buffer` | Henderson–Hasselbalch buffer calculation |
| `POST` | `/api/v1/conversions` | Scientific unit conversion |
| `POST` | `/api/v1/calculations/media` | Dehydrated culture media mass |
| `POST` | `/api/v1/calculations/growth` | Theoretical logistic microbial growth simulation |

## Hosting the Backend (to pair with GitHub Pages)

GitHub Pages serves only static files (`frontend/`), so host `backend/` on any Python web host such as **Render**, **Railway**, or **Fly.io**:

- **Root directory:** repository root
- **Build command:** `pip install -r backend/requirements.txt`
- **Start command:** `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`
- **Environment variable:** `SMARTLAB_CORS_ORIGINS=https://sahanan206.github.io`

Then paste your deployed backend URL into the **Settings** modal inside the SmartLab web app (or set `API_BASE_URL` in `frontend/config.js`).

## Optional Supabase Cloud History

1. Open your Supabase project → **SQL Editor**.
2. Run [`supabase_schema.sql`](supabase_schema.sql).
3. Enter your **Project URL** and **Anon / Publishable Key** in the web app's **Settings** modal (or `frontend/config.js`). Never put the service-role key in frontend code.
