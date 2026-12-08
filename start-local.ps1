$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not (Test-Path 'site/index.html')) { throw '請先執行 build-local.ps1 建置網站。' }
Write-Host '本機網站：http://127.0.0.1:8765 （Ctrl+C 停止）'
python -I -X utf8 -m http.server 8765 --bind 127.0.0.1 --directory site
