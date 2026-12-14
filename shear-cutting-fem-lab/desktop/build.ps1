# Build the Windows desktop program (run "python build.py" in the repository root first).
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$v = (Get-Content ..\project.json | ConvertFrom-Json).version
$env:GOOS = "windows"; $env:GOARCH = "amd64"
go build -trimpath -ldflags "-s -w -H windowsgui -X main.version=$v" -o ShearCuttingFEMLab-windows-x64.exe .
Write-Host "Built ShearCuttingFEMLab-windows-x64.exe ($v)"
