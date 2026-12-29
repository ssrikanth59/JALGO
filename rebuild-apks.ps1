param(
    [Parameter(Mandatory = $true)]
    [string]$ApiBaseUrl
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$CleanUrl = $ApiBaseUrl.Trim().TrimEnd("/")
if (-not $CleanUrl.EndsWith("/api/v1")) {
    $CleanUrl = "$CleanUrl/api/v1"
}

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "  Rebuilding JalGo APKs with Public HTTPS Backend:" -ForegroundColor Cyan
Write-Host "  $CleanUrl" -ForegroundColor Yellow
Write-Host "=====================================================" -ForegroundColor Cyan

# Ensure JDK 17 and Android SDK are configured
$env:JAVA_HOME = "C:\Program Files\Microsoft\jdk-17.0.21.103-hotspot"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"

$apps = @(
    @{ Dir = "admin-app";  Out = "jalgo-admin.apk" },
    @{ Dir = "shop-app";   Out = "jalgo-shop.apk" },
    @{ Dir = "driver-app"; Out = "jalgo-partner.apk" }
)

New-Item -ItemType Directory -Force -Path "$Root\release" | Out-Null

foreach ($app in $apps) {
    $appDir = "$Root\mobile\$($app.Dir)"
    Write-Host "`n---> Updating API URL in $($app.Dir)..." -ForegroundColor Green

    # Update app.json extra.apiBaseUrl
    $appJsonPath = "$appDir\app.json"
    $appJson = Get-Content $appJsonPath -Raw
    $appJson = [regex]::Replace($appJson, '"apiBaseUrl"\s*:\s*"[^"]*"', "`"apiBaseUrl`": `"$CleanUrl`"")
    Set-Content -Path $appJsonPath -Value $appJson -NoNewline

    # Update src/api.ts fallback URL
    $apiTsPath = "$appDir\src\api.ts"
    $apiTs = Get-Content $apiTsPath -Raw
    $apiTs = [regex]::Replace($apiTs, '"http[s]?://[^"]+/api/v1"', "`"$CleanUrl`"")
    Set-Content -Path $apiTsPath -Value $apiTs -NoNewline

    Write-Host "---> Building release APK for $($app.Dir)..." -ForegroundColor Green
    Push-Location "$appDir\android"
    try {
        .\gradlew.bat assembleRelease --no-daemon
        $apkSrc = "$appDir\android\app\build\outputs\apk\release\app-release.apk"
        $apkDst = "$Root\release\$($app.Out)"
        Copy-Item -Path $apkSrc -Destination $apkDst -Force
        Write-Host "---> Saved $apkDst" -ForegroundColor Cyan
    } finally {
        Pop-Location
    }
}

Write-Host "`nAll 3 APKs built successfully in $Root\release !" -ForegroundColor Green
