$ErrorActionPreference = "Stop"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Node.js is required. Install Node.js 20 or later, then run start-portfolio.bat."
}

Push-Location $PSScriptRoot
try {
    & node (Join-Path $PSScriptRoot "server.js")
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
} finally {
    Pop-Location
}
