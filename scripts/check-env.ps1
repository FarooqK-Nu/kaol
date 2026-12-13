Write-Host "=== KAOL Environment Pre-flight Check ===" -ForegroundColor Cyan

# 1. Git branch
$branch = git branch --show-current
Write-Host "Git Branch: $branch" -ForegroundColor Yellow

# 2. Bun
try {
    $bunVer = bun --version
    Write-Host "[OK] Bun: v$bunVer" -ForegroundColor Green
} catch {
    Write-Host "[FAIL] Bun is not installed!" -ForegroundColor Red
}

# 3. Python 3.11 Virtualenv
$venvPython = "services/ml-service/.venv/Scripts/python.exe"
if (Test-Path $venvPython) {
    $pyVer = & $venvPython -c "import sys; print(sys.version.split()[0])"
    Write-Host "[OK] ML Service Python: v$pyVer (3.11 Environment)" -ForegroundColor Green
} else {
    Write-Host "[FAIL] ML Service Python .venv not found!" -ForegroundColor Red
}

# 3b. fontTools (needed by the Quran data build)
if (Test-Path $venvPython) {
    & $venvPython -c "import fontTools" 2>$null
    if ($LASTEXITCODE -eq 0) {
        Write-Host "[OK] fontTools is installed" -ForegroundColor Green
    } else {
        Write-Host "[WARN] fontTools missing - run pip install -r services/ml-service/requirements.txt" -ForegroundColor Yellow
    }
}

# 3c. Quran data
if (Test-Path "data/quran/build/ayahs.json") {
    Write-Host "[OK] Quran data built (data/quran/build/ayahs.json)" -ForegroundColor Green
} else {
    Write-Host "[WARN] Quran data not built - run .\scripts\setup-quran-data.ps1" -ForegroundColor Yellow
}

# 3d. FFmpeg & ffprobe
try {
    $ffmpegOut = ffmpeg -version 2>$null
    $ffmpegOk = ($LASTEXITCODE -eq 0)
    $ffmpegVer = ($ffmpegOut | Select-Object -First 1)
    if ($ffmpegOk -and $ffmpegVer) {
        Write-Host "[OK] FFmpeg: $ffmpegVer" -ForegroundColor Green
    } else {
        Write-Host "[FAIL] ffmpeg not found on PATH!" -ForegroundColor Red
    }
} catch {
    Write-Host "[FAIL] ffmpeg not found on PATH!" -ForegroundColor Red
}

try {
    $ffprobeOut = ffprobe -version 2>$null
    $ffprobeOk = ($LASTEXITCODE -eq 0)
    $ffprobeVer = ($ffprobeOut | Select-Object -First 1)
    if ($ffprobeOk -and $ffprobeVer) {
        Write-Host "[OK] ffprobe: $ffprobeVer" -ForegroundColor Green
    } else {
        Write-Host "[FAIL] ffprobe not found on PATH!" -ForegroundColor Red
    }
} catch {
    Write-Host "[FAIL] ffprobe not found on PATH!" -ForegroundColor Red
}

# 4. Docker & Containers
try {
    $dockerVer = docker --version
    Write-Host "[OK] Docker CLI: $dockerVer" -ForegroundColor Green
    $psOut = docker compose ps --format json | ConvertFrom-Json
    foreach ($c in $psOut) {
        Write-Host "  -> Container $($c.Name): $($c.Status)" -ForegroundColor Cyan
    }
} catch {
    Write-Host "[FAIL] Docker daemon is not reachable!" -ForegroundColor Red
}

Write-Host "=== Pre-flight Check Completed ===" -ForegroundColor Cyan
