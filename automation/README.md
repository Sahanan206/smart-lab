# SmartLab Selenium Live E2E Framework

Runs **470 test cases** across 14 categories strictly against the **LIVE GitHub Pages deployment** (`BASE_URL`) and live API (`API_BASE_URL`). Localhost URLs are rejected automatically.

## Run Locally (Against Live Site)

```powershell
python -m pip install -r qa/requirements.txt
$env:BASE_URL="https://sahanan206.github.io/smart-lab/"
$env:API_BASE_URL="https://smart-lab-v9i9.onrender.com"
python automation/run_selenium_suite.py
```

## Outputs (`Test Results/`)

- `Excel/Automation_Test_Report.xlsx` (6 sheets: Executed, Passed, Failed, Skipped, Execution Metrics, Defect Summary)
- `Excel/Passed_Test_Cases.xlsx`, `Failed_Test_Cases.xlsx`, `Summary_Report.xlsx`
- `HTML/execution-report.html`, `HTML/dashboard.html`
- `JSON/execution-results.json`
- `Summary/summary.md`
- `Screenshots/`, `Logs/`

## Pass / Fail Gate

- Fails if deployment verification fails, pass rate `< 95%`, or critical failures `> 5%`.
- Runs automatically on every push via [`.github/workflows/deploy-and-test.yml`](../.github/workflows/deploy-and-test.yml).
