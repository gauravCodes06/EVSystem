<#
.SYNOPSIS
Single-command startup workflow for VoltRoute AI (ML verification + FastAPI + Web Workspace).
#>

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "== VoltRoute AI (Nagpur R2) Startup ==" -ForegroundColor Cyan

if (-not (Test-Path "ml/models/energy_consumption_model.joblib")) {
    Write-Host "Trained ML artifacts missing; running ml/training/run_all.py..." -ForegroundColor Yellow
    python ml/training/run_all.py
}

Write-Host "Starting FastAPI + Static Web Workspace on http://127.0.0.1:8000/ ..." -ForegroundColor Green
Write-Host "Command Center: http://127.0.0.1:8000/file.html | Docs: http://127.0.0.1:8000/docs" -ForegroundColor Gray
python -m uvicorn main:app --host 127.0.0.1 --port 8000
