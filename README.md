# SmartLab Pro — Web Application

Clean, separated **Frontend** + **Backend** biotechnology digital laboratory extracted from `pdd-app` — website only, dynamic, and ready for **GitHub Pages**.

## Repository Structure

```text
smart-lab/
├── .github/
│   └── workflows/
│       └── deploy-pages.yml      # Auto-deploys frontend/ to GitHub Pages
├── backend/                      # FastAPI REST API + Supabase schema
│   ├── __init__.py
│   ├── calculations.py           # Validated scientific calculation engine
│   ├── main.py                   # FastAPI server with CORS & /api/v1 routes
│   ├── requirements.txt          # Backend Python dependencies
│   ├── supabase_schema.sql       # Owner-scoped RLS schema for cloud history
│   ├── .env.example              # Environment variable template
│   └── README.md                 # Local run & cloud hosting guide
├── frontend/                     # Dynamic SPA hosted on GitHub Pages
│   ├── index.html                # Responsive dark SmartLab Pro shell
│   ├── config.js                 # Optional global API / Supabase defaults
│   ├── .nojekyll                 # Clean GitHub Pages serving
│   ├── assets/
│   │   └── favicon.svg
│   ├── css/
│   │   └── styles.css            # SmartLab Pro design system
│   └── js/
│       ├── app.js                # Router, modals, live status & history controller
│       ├── api.js                # Live FastAPI client with graceful local fallback
│       ├── auth.js               # Supabase Auth + RLS history / localStorage fallback
│       ├── calculations.js       # Exact validated JS mirror of backend math
│       ├── charts.js             # Interactive Chart.js growth plots
│       ├── utils.js              # CSV/JSON exports, escaping, formatting, toasts
│       └── modules/
│           ├── overview.js       # Dynamic dashboard & recent activity
│           ├── buffer.js         # Henderson–Hasselbalch buffer calculator
│           ├── converter.js      # Live unit converter with swap & reference table
│           ├── media.js          # Culture media preparation & batch records
│           ├── growth.js         # Logistic microbial growth simulator
│           └── history.js        # Search/filter, reload, delete & export history
├── run_local.ps1                 # Start backend + frontend locally (PowerShell)
├── stop_local.ps1                # Stop local servers
├── .gitignore
└── README.md
```

## Features

- **Dynamic Overview Dashboard** — Live saved-calculation count, backend engine status badge, quick module cards, and recent activity feed.
- **Buffer Preparation** — Henderson–Hasselbalch calculator with lab buffer presets (Phosphate, Tris-HCl, Acetate, HEPES, MES), molar-ratio visual bar, full table, and CSV export.
- **Scientific Unit Converter** — Instant conversion across Mass, Volume, Length, Amount, and Concentration with swap button and live category reference table.
- **Media Preparation** — LB Broth, Nutrient Broth, Nutrient Agar, and custom formulations with session batch records, notes, and CSV export.
- **Microbial Growth Simulator** — Interactive Chart.js logistic OD600 curve, Linear/Log scale toggle, doubling time (`t_d`), 90% carrying capacity marker, full scrollable data table, and CSV export.
- **History & Cloud Sync** — Works immediately with browser `localStorage` history (reload, filter, delete, export CSV/JSON). Connect **Supabase** in Settings for user accounts & cross-device owner-scoped RLS sync.
- **Backend API Integration** — Connect your hosted **FastAPI** server in **Settings** (or `frontend/config.js`) to run calculations live against `/api/v1/...`. If unconfigured or offline, SmartLab switches transparently to its validated local JS engine.

## Live URLs

- **Frontend (GitHub Pages):** `https://sahanan206.github.io/smart-lab/`
- **Backend API (Render):** `https://smart-lab-v9i9.onrender.com` ([`/health`](https://smart-lab-v9i9.onrender.com/health) · [`/docs`](https://smart-lab-v9i9.onrender.com/docs))

## Host on GitHub Pages

- **`main` branch** holds the organized source (`frontend/` + `backend/`). Render deploys the FastAPI backend from `main`.
- **`production` branch** holds the contents of `frontend/` directly at the repository root (with `.nojekyll`) for GitHub Pages branch deployment (`Deploy from a branch` → `production` / `/(root)`).

To publish future frontend changes from `main` to `production`:

```powershell
git checkout main
git subtree split --prefix=frontend -b temp-production
git push origin temp-production:production --force
git branch -D temp-production
```

Live URL: **`https://sahanan206.github.io/smart-lab/`**

## Run Locally (Frontend + Backend)

```powershell
# Optional: create venv and install backend dependencies
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements.txt

# Launch frontend (http://127.0.0.1:8080) and FastAPI (http://127.0.0.1:8001)
.\run_local.ps1
```

Open `http://127.0.0.1:8080`, click **Settings** (gear icon), enter `http://127.0.0.1:8001`, click **Test API connection**, then **Save & reconnect**.

Stop local servers anytime:

```powershell
.\stop_local.ps1
```

## Disclaimer

SmartLab tools are for **educational use only**. All calculations are estimates. Verify results against manufacturer instructions, approved laboratory SOPs, and experimental measurements before preparing any materials.
