$ErrorActionPreference = "Stop"

$apiKey = Read-Host "Paste your Gemini API key (input is hidden)" -AsSecureString
if ($apiKey.Length -lt 10) {
    throw "The API key looks too short. No key was saved."
}

$directory = Join-Path $env:LOCALAPPDATA "IlefPortfolio"
$keyPath = Join-Path $directory "gemini-api-key.dpapi"
New-Item -ItemType Directory -Path $directory -Force | Out-Null
$encryptedKey = ConvertFrom-SecureString -SecureString $apiKey
[System.IO.File]::WriteAllText($keyPath, $encryptedKey, [System.Text.Encoding]::ASCII)

Write-Host "Gemini key saved encrypted for this Windows account."
Write-Host "It is stored outside the portfolio folder and is not added to Git."
