# Builds data/quran/build and data/quran/fonts from the pinned QUL assets.
# Usage: .\scripts\setup-quran-data.ps1 [-offline] [-forceFonts] [-printChecksums]
param(
    [switch]$offline,
    [switch]$forceFonts,
    [switch]$printChecksums
)

$repoRoot = Split-Path -Parent $PSScriptRoot
$mlService = Join-Path $repoRoot "services/ml-service"
$venvPython = Join-Path $mlService ".venv/Scripts/python.exe"

if (-not (Test-Path $venvPython)) {
    Write-Host "[FAIL] ML service .venv not found at $venvPython. Create it and install requirements.txt first." -ForegroundColor Red
    exit 1
}

$buildArgs = @()
if ($offline) { $buildArgs += "--offline" }
if ($forceFonts) { $buildArgs += "--force-fonts" }
if ($printChecksums) { $buildArgs += "--print-checksums" }

Push-Location $mlService
try {
    & $venvPython -m scripts.build_quran_data @buildArgs
    exit $LASTEXITCODE
} finally {
    Pop-Location
}
