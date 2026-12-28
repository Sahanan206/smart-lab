$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$logDir = Join-Path $root ".logs"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

# Locate Python 3.11+ or .venv
$python = Join-Path $root ".venv\Scripts\python.exe"
if (-not (Test-Path -LiteralPath $python)) {
    $candidate = "$env:LOCALAPPDATA\Programs\Python\Python311\python.exe"
    if (Test-Path -LiteralPath $candidate) { $python = $candidate } else { $python = "python" }
}

$apiPort = 8001
$webPort = 8080

# Start FastAPI backend if fastapi/uvicorn are installed
$hasUvicorn = $false
try {
    & $python -c "import fastapi, uvicorn" 2>$null
    if ($LASTEXITCODE -eq 0) { $hasUvicorn = $true }
} catch { $hasUvicorn = $false }

if ($hasUvicorn) {
    $api = Start-Process -FilePath $python -ArgumentList @(
        "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "$apiPort"
    ) -WorkingDirectory $root `
      -RedirectStandardOutput (Join-Path $logDir "api.log") `
      -RedirectStandardError (Join-Path $logDir "api.err.log") `
      -WindowStyle Hidden -PassThru
    Set-Content -LiteralPath (Join-Path $logDir "api.pid") -Value $api.Id
    Write-Output "FastAPI backend starting on http://127.0.0.1:$apiPort (docs: /docs)"
} else {
    Write-Output "Note: fastapi/uvicorn not installed in $python. Frontend will run with its built-in local engine."
    Write-Output "To enable the backend API: pip install -r backend/requirements.txt"
}

# Start static HTTP server for frontend/
$web = Start-Process -FilePath $python -ArgumentList @(
    "-m", "http.server", "$webPort", "--bind", "127.0.0.1", "--directory", (Join-Path $root "frontend")
) -WorkingDirectory $root `
  -RedirectStandardOutput (Join-Path $logDir "web.log") `
  -RedirectStandardError (Join-Path $logDir "web.err.log") `
  -WindowStyle Hidden -PassThru
Set-Content -LiteralPath (Join-Path $logDir "web.pid") -Value $web.Id

Write-Output "SmartLab frontend running at http://127.0.0.1:$webPort"
Write-Output "Stop both anytime with: .\stop_local.ps1"
