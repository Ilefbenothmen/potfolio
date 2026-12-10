$ErrorActionPreference = "Stop"
$keyPath = Join-Path $env:LOCALAPPDATA "IlefPortfolio\gemini-api-key.dpapi"

if (-not (Test-Path -LiteralPath $keyPath -PathType Leaf)) {
    exit 2
}

$encryptedKey = [System.IO.File]::ReadAllText($keyPath)
$secureKey = ConvertTo-SecureString -String $encryptedKey
$credential = [System.Management.Automation.PSCredential]::new("Gemini", $secureKey)
[Console]::Out.Write($credential.GetNetworkCredential().Password)
