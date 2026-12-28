$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$logDir = Join-Path $root ".logs"

foreach ($name in @("api.pid", "web.pid")) {
    $file = Join-Path $logDir $name
    if (-not (Test-Path -LiteralPath $file)) { continue }
    $processId = 0
    if ([int]::TryParse((Get-Content -LiteralPath $file -Raw).Trim(), [ref]$processId)) {
        $proc = Get-Process -Id $processId -ErrorAction SilentlyContinue
        if ($proc) {
            Stop-Process -Id $processId -Force -ErrorAction SilentlyContinue
            Write-Output "Stopped $name (PID $processId)"
        }
    }
    Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue
}
Write-Output "SmartLab local servers stopped."
