# SmartLab Pro

Clean, separated **Frontend** and **Backend** biotechnology digital laboratory — website only, no extra scripts, no exposed internal files, and wired for automatic deployment on push.

## Live URLs

- **Frontend (GitHub Pages):** https://sahanan206.github.io/smart-lab/
- **Backend API (Render):** https://smart-lab-v9i9.onrender.com (`/health`)

## Repository Structure

```text
smart-lab/
├── .github/workflows/
│   └── deploy-pages.yml      # Verifies frontend & backend, then deploys frontend/ to GitHub Pages
├── backend/                  # FastAPI calculation API (deployed on Render from main)
│   ├── __init__.py
│   ├── calculations.py       # Validated scientific calculation engine
│   ├── main.py               # FastAPI server with strict CORS, security headers, disabled /docs in prod
│   ├── requirements.txt      # Python dependencies
│   ├── database.rules.json   # Firebase Realtime Database Rules (strict per-user isolation)
│   ├── .env.example          # Environment variable template
│   └── README.md             # Backend run & Render deployment notes
├── mobile/                   # Android Studio app (synced with live web, backend, and Firebase)
│   ├── app/src/main/         # MainActivity, layouts, adaptive icon, FileProvider
│   ├── gradle/               # Version catalog & Gradle wrapper
│   ├── build.gradle.kts
│   ├── settings.gradle.kts
│   └── README.md
├── frontend/                 # Public static SPA (only web assets — deployed to GitHub Pages)
│   ├── .nojekyll
│   ├── index.html
│   ├── config.js             # Points to https://smart-lab-v9i9.onrender.com (no secrets)
│   ├── assets/favicon.svg
│   ├── css/styles.css
│   └── js/
│       ├── app.js
│       ├── api.js
│       ├── auth.js
│       ├── calculations.js
│       ├── charts.js
│       ├── utils.js
│       └── modules/
│           ├── overview.js
│           ├── buffer.js
│           ├── converter.js
│           ├── media.js
│           ├── growth.js
│           └── history.js
├── .gitignore
└── README.md
```

## Automatic Deployment & CI/CD

- **Frontend + Live Selenium E2E (`deploy-and-test.yml`):** On every push to `main`, validates frontend/backend, stamps cache-busters, deploys `frontend/` to GitHub Pages, verifies live HTTP/CSS/JS, runs **470 live Selenium tests** against `https://sahanan206.github.io/smart-lab/`, and uploads 30-day Excel/HTML/JSON/Markdown/Screenshot artifacts.
- **Security & Load Audit (`security-review.yml`):** Runs Gitleaks, Trivy, Semgrep, Dependency Review, **470 security/API/DAST test cases**, and a **100-VU baseline load benchmark** — uploads `Vulnerability Test Results/` for 30 days.
- **Android Appium E2E (`android-e2e.yml`):** Builds debug APK, starts Android Emulator + Appium server, runs **510 Appium test cases**, and uploads APK + Excel/HTML/JSON/Markdown reports for 30 days.
- **Backend → Render:** Auto-deploys `backend/` from `main` using `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`.

### Audit & Performance Deliverables

- [`Vulnerability Test Results/`](Vulnerability%20Test%20Results/) — `backend-inventory.md`, `security-review.md`, `executive-summary.md`, `dependency-report.md`, `performance-report.md`, `remediation-guide.md`, `endpoint-inventory.xlsx`, `findings.xlsx` (6 sheets), `test-cases.xlsx` (470 cases), `k6-load-test.js`, `artillery-load-test.yml`, `jmeter-test-plan.jmx`.
- [`automation/`](automation/README.md) — Live Selenium POM framework (470 cases).
- [`qa/appium/`](qa/appium/README.md) — Android Appium POM framework (510 cases).

## Run Locally

```powershell
# Backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements.txt
$env:SMARTLAB_CORS_ORIGINS="http://127.0.0.1:8080"
$env:SMARTLAB_ENABLE_DOCS="true"
uvicorn backend.main:app --host 127.0.0.1 --port 8001 --reload

# Frontend (in another terminal)
python -m http.server 8080 --bind 127.0.0.1 --directory frontend
```

## Disclaimer

SmartLab tools are for **educational use only**. All calculations are estimates. Verify results against manufacturer instructions, approved laboratory SOPs, and experimental measurements before preparing any materials.
