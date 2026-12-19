# dev-local.ps1 - Menjalankan KRKN.BOT di lokal (Windows) untuk tes UI.
#
# Cara pakai (PowerShell, di folder root proyek):
#   .\dev-local.ps1
#
# Lalu buka http://localhost:19887 - password ada di file .env.local
# Stop: tekan Ctrl+C (backend ikut dihentikan otomatis).
#
# File .env.local dibuat otomatis dengan nilai tes jika belum ada.
# Jangan isi API key asli kalau hanya ingin melihat UI.

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

# --- 1. Buat .env.local otomatis jika belum ada --------------------------------
$envFile = Join-Path $root ".env.local"
if (-not (Test-Path $envFile)) {
    Write-Host ".env.local belum ada - membuat dengan nilai tes..." -ForegroundColor Yellow
    $template = @(
        "# Konfigurasi LOKAL untuk tes UI (file ini tidak masuk git).",
        "",
        "# Port backend (API)",
        "PORT=8080",
        "# Port frontend (dashboard)",
        "FE_PORT=19887",
        "",
        "# development = bot TIDAK auto-start saat server nyala (aman untuk tes)",
        "NODE_ENV=development",
        "",
        "# Login dashboard",
        "DASHBOARD_PASSWORD=test123",
        "# Minimal 32 karakter, bebas. Jangan diubah-ubah di tengah jalan.",
        "SESSION_SECRET=localtestsecret1234567890abcdef",
        "",
        "# Lokasi state bot lokal (terpisah dari state produksi)",
        "DATA_PATH=C:\Users\gosdo\Desktop\AI\Bot\artifacts\api-server\data\local-state.json",
        "",
        "# Log level: info / debug / warn / error",
        "LOG_LEVEL=info",
        "",
        "# ---- API exchange: kosongkan kalau hanya tes UI ----",
        "# Kalau mau tes bot beneran, isi key dengan nominal kecil.",
        "",
        "KRAKEN_API_KEY=",
        "KRAKEN_API_SECRET=",
        "",
        "XT_API_KEY=",
        "XT_API_SECRET=",
        "",
        "MEXC_API_KEY=",
        "MEXC_API_SECRET=",
        "",
        "# AsterDex: API Wallet (Agent), bukan API key biasa.",
        "ASTER_USER=",
        "ASTER_SIGNER=",
        "ASTER_SIGNER_PRIVATE_KEY=",
        "",
        "TELEGRAM_BOT_TOKEN=",
        "TELEGRAM_CHAT_ID="
    )
    Set-Content -LiteralPath $envFile -Value $template -Encoding UTF8
    Write-Host ".env.local dibuat. Edit kalau perlu, lalu jalankan lagi." -ForegroundColor Green
}

# --- 2. Muat .env.local ke environment proses ini -------------------------------
Get-Content -LiteralPath $envFile -Encoding UTF8 | ForEach-Object {
    $line = $_.Trim()
    if ($line -eq "" -or $line.StartsWith("#")) { return }
    $idx = $line.IndexOf("=")
    if ($idx -gt 0) {
        [Environment]::SetEnvironmentVariable($line.Substring(0, $idx).Trim(), $line.Substring($idx + 1).Trim(), "Process")
    }
}

# --- 3. Install dependencies jika belum ada -------------------------------------
if (-not (Test-Path (Join-Path $root "node_modules"))) {
    Write-Host "node_modules belum ada - menjalankan pnpm install..." -ForegroundColor Yellow
    Push-Location $root
    pnpm install --ignore-scripts
    Pop-Location
}

# --- 4. Build API server ---------------------------------------------------------
Write-Host "Building API server..." -ForegroundColor Cyan
Push-Location (Join-Path $root "artifacts\api-server")
node ./build.mjs
if ($LASTEXITCODE -ne 0) { throw "Build API server gagal" }
Pop-Location

# --- 5. Jalankan backend di background -------------------------------------------
$dataDir = Join-Path $root "artifacts\api-server\data"
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
$apiLog = Join-Path $dataDir "dev-api.log"
Remove-Item -LiteralPath $apiLog, "$apiLog.err" -Force -ErrorAction SilentlyContinue

$backend = Start-Process -FilePath "node" `
    -ArgumentList "--enable-source-maps", "./dist/index.mjs" `
    -WorkingDirectory (Join-Path $root "artifacts\api-server") `
    -RedirectStandardOutput $apiLog `
    -RedirectStandardError "$apiLog.err" `
    -WindowStyle Hidden -PassThru

try {
    # --- 6. Jalankan frontend (foreground) --------------------------------------
    $fePort = $env:FE_PORT
    Write-Host ""
    Write-Host "=============================================" -ForegroundColor DarkGray
    Write-Host " Dashboard : http://localhost:$fePort" -ForegroundColor Green
    Write-Host " Password  : lihat DASHBOARD_PASSWORD di .env.local" -ForegroundColor Green
    Write-Host " Log API   : $apiLog" -ForegroundColor Gray
    Write-Host " Stop      : Ctrl+C" -ForegroundColor Gray
    Write-Host "=============================================" -ForegroundColor DarkGray
    Write-Host ""

    $env:PORT = $fePort     # vite.config.ts membaca PORT
    $env:BASE_PATH = "/"
    # Layout dashboard: "v2" = list ringkas, kosongkan untuk v1 (kartu)
    if ($env:DASHBOARD_LAYOUT -eq "v2") { $env:VITE_DASHBOARD_LAYOUT = "v2" }
    Push-Location (Join-Path $root "artifacts\kraken-bot")
    pnpm run dev
    Pop-Location
}
finally {
    Write-Host ""
    Write-Host "Menghentikan backend (PID $($backend.Id))..." -ForegroundColor Gray
    Stop-Process -Id $backend.Id -Force -ErrorAction SilentlyContinue
}
