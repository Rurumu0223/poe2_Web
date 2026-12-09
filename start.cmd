@echo off
setlocal
set "POB_GUIDE_ROOT=%~dp0"
if not "%~1"=="" set "POB4AGENTS2_DIR=%~f1"
where node.exe >nul 2>&1
if not errorlevel 1 (
  node.exe "%POB_GUIDE_ROOT%server.mjs" --open
) else (
  powershell.exe -NoProfile -Command "$package = Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' | Sort-Object Version -Descending | Select-Object -First 1; if (-not $package) { Write-Error 'Node.js was not found.'; exit 1 }; $node = Join-Path $package.InstallLocation 'dependencies\node\bin\node.exe'; & $node (Join-Path $env:POB_GUIDE_ROOT 'server.mjs') --open; exit $LASTEXITCODE"
)
if errorlevel 1 pause
