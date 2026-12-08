$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not (Test-Path 'node_modules')) {
    npm ci
    if ($LASTEXITCODE -ne 0) { throw '安裝依賴失敗' }
}
python -I -X utf8 scripts/build_dashboard_data.py data dashboard/data
if ($LASTEXITCODE -ne 0) { throw '資料計算失敗' }
$env:SITE_URL = 'http://127.0.0.1:8765/'
$env:GA_MEASUREMENT_ID = ''
$env:NODE_OPTIONS = '--experimental-strip-types'
python -I -X utf8 scripts/build_site.py dashboard site
if ($LASTEXITCODE -ne 0) { throw '網站建置失敗' }
