# Run explicitly with a booted REACH_API_37 and APKs built for port and origin 8000.
param([Parameter(Mandatory)][string]$Serial)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
if (!(Test-Path backend/tests/run_android_sos.py) -or !(Test-Path android/verify-reporting.ps1)) {
    throw 'This optional check requires the Android SOS change and its Compose-compatible test fixture. Use Android mode for ordinary API connectivity.'
}
$adb = Join-Path $env:ANDROID_HOME 'platform-tools/adb.exe'
if ($Serial -notmatch '^emulator-\d+$' -or
    (& $adb -s $Serial emu avd name | Select-Object -First 1).Trim() -ne 'REACH_API_37' -or
    (& $adb -s $Serial shell getprop sys.boot_completed) -ne '1') { throw 'Boot REACH_API_37 and check the serial.' }
if ($env:DOCKER_HOST -or (docker context inspect --format '{{.Endpoints.docker.Host}}') -notmatch '^npipe:') {
    throw 'Use the local Docker Desktop engine.'
}
if (Get-NetTCPConnection -State Listen -LocalPort 18138 -ErrorAction SilentlyContinue) { throw 'Fixture port 18138 is busy.' }
$project='reachsuite'+[guid]::NewGuid().ToString('N')
$env:TEST_PASSWORD = [guid]::NewGuid().ToString('N')
$argsCompose=@('compose','--env-file','.env.example','-p',$project,'-f','compose.test.yaml','--profile','android')
$folder=New-Item -ItemType Directory -Path (Join-Path $env:TEMP $project)
try {
    docker @argsCompose up -d --build android-test
    if ($LASTEXITCODE) { throw 'Could not start isolated Android service.' }
    $ready=$false
    for ($i=0;$i -lt 60;$i++) {
        try {
            $ready=(Invoke-RestMethod 'http://127.0.0.1:18138/api/v1/health/ready' -TimeoutSec 2).status -eq 'ready'
        } catch { $ready=$false }
        if ($ready) { break }
        Start-Sleep 2
    }
    if (!$ready) { throw 'Fixture did not become ready.' }
    docker @argsCompose cp android-test:/tmp/fixture/password "$($folder.FullName)/password"
    if ($LASTEXITCODE) { throw 'Could not prepare instrumentation.' }
    & ./android/verify-reporting.ps1 -Serial $Serial -Fixture $folder.FullName
} finally {
    Remove-Item -LiteralPath (Join-Path $folder.FullName 'password') -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $folder.FullName -ErrorAction SilentlyContinue
    docker @argsCompose down
    Remove-Item Env:TEST_PASSWORD
}
