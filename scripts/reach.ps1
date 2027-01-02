param([ValidateSet('Setup','Start','Stop','Restart','Check','Backup','Test','Backend','Android','Logs','Menu','RestoreCheck')][string]$Action='Menu',
      [string]$Serial, [string]$Dump, [switch]$NoBrowser, [switch]$DbClient)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path $PSScriptRoot)
$root = (Get-Location).Path
$base = @('compose','--env-file','.env','-f','compose.yaml')
if ($DbClient) { $base += @('-f','compose.client.yaml') }

function Invoke-Docker {
    & docker @args
    if ($LASTEXITCODE) { throw "Docker operation failed. Check Docker Desktop and the messages above." }
}
function Invoke-Project { Invoke-Docker @base @args }
function New-Secret {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return [BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()
}
function Assert-LocalContext($endpoint) {
    if ($env:DOCKER_HOST -or $endpoint -notmatch '^npipe:') { throw 'Choose the local Docker Desktop context and unset DOCKER_HOST.' }
}
function Assert-Prerequisites($engine, $help, $freeBytes) {
    if ($engine -ne 'linux') { throw 'Start Docker Desktop in Linux containers mode.' }
    if (!($help -match '--wait-timeout')) { throw 'Update Docker Compose to a version with up --wait-timeout.' }
    if ($freeBytes -lt 10GB) { throw 'Free at least 10 GiB on the project drive. Also check Docker disk space.' }
}
function Assert-Engine {
    if (!(Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Install Docker Desktop first.' }
    $endpoint = Invoke-Docker context inspect --format '{{.Endpoints.docker.Host}}'
    Assert-LocalContext $endpoint
    $engine = & docker info --format '{{.OSType}}'
    if ($LASTEXITCODE) { throw 'Open Docker Desktop and wait for its engine to start.' }
    Invoke-Docker compose version
    $free = if ($Action -eq 'Setup') { (Get-Item .).PSDrive.Free } else { [long]::MaxValue }
    Assert-Prerequisites $engine (Invoke-Docker compose up --help) $free
    if ($Action -eq 'Setup') {
        Invoke-Docker desktop version
        if (!(Get-CimInstance Win32_ComputerSystem).HypervisorPresent) { throw 'Enable virtualization and restart Windows.' }
        if (Get-Command wsl.exe -ErrorAction SilentlyContinue) {
            wsl.exe --status | Out-Null
            if ($LASTEXITCODE) { Write-Warning 'WSL is unavailable. Check your Hyper-V backend.' }
        }
        else { Write-Warning 'WSL unavailable. Verify the Hyper-V backend.' }
    }
}
function Initialize-Settings {
    $values = @{}
    $allowed = @(Get-Content .env.example | Where-Object { $_ -match '^[A-Z_]+=' } | ForEach-Object { ($_ -split '=')[0] })
    if (Test-Path .env) {
        foreach ($line in Get-Content .env) {
            if ($line -match '^\s*(#|$)') { continue }
            if ($line -notmatch '^([A-Z_]+)=([A-Za-z0-9_.-]*)$' -or $values.ContainsKey($Matches[1])) {
                throw 'Invalid or duplicate .env entry. Compare with .env.example. Use plain letters, digits, dots, underscores and hyphens.'
            }
            if ($Matches[1] -cnotin $allowed) { throw 'Unexpected .env key. Use only entries from .env.example.' }
            $values[$Matches[1]] = $Matches[2]
        }
    }
    $new = @()
    foreach ($line in Get-Content .env.example) {
        if ($line -notmatch '^([A-Z_]+)=(.*)$') { continue }
        $key = $Matches[1]
        $value = $Matches[2]
        if (Test-Path "Env:$key") { throw "Unset the shell override $key in this terminal before starting." }
        if ($values.ContainsKey($key)) { continue }
        if ($Action -ne 'Setup') { throw "Missing $key. Run Setup-REACH.bat." }
        if ($key -eq 'COMPOSE_PROJECT_NAME') { $value = 'reach'+(New-Secret).Substring(0,12) }
        if ($key -eq 'POSTGRES_PASSWORD') { $value = New-Secret }
        if ($key -eq 'VITE_POLL') { $value = 'true' }
        $new += "$key=$value"
        $values[$key] = $value
    }
    if ($values.COMPOSE_PROJECT_NAME -notmatch '^reach[a-z0-9]{12}$' -or $values.POSTGRES_PASSWORD -notmatch '^[a-zA-Z0-9_.-]{32,}$') {
        throw 'Invalid project ID or password. Recover the original .env for an existing database.'
    }
    foreach ($name in 'POSTGRES_USER','POSTGRES_DB') {
        if ($values[$name] -cnotmatch '^[a-z][a-z0-9_]{0,62}$') { throw "Invalid $name in .env" }
    }
    foreach ($name in 'API_PORT','WEB_PORT','DB_PORT') {
        if ($values[$name] -notmatch '^[1-9]\d{0,4}$' -or [int]$values[$name] -gt 65535) { throw "Invalid $name" }
    }
    if (@($values.API_PORT,$values.WEB_PORT,$values.DB_PORT | Sort-Object -Unique).Count -ne 3) { throw 'Choose three different ports.' }
    if ($values.REACH_ENABLE_GOOGLE_SIGN_IN -eq 'true' -and (!$values.REACH_GOOGLE_CLIENT_ID -or !$values.REACH_GOOGLE_CLIENT_SECRET)) { throw 'Google requires both private credentials.' }
    if ($new.Count) {
        if (Test-Path .env) {
            if ((Read-Host 'Add missing entries to .env without replacing existing ones? Type YES') -cne 'YES') { throw 'Setup cancelled' }
            Add-Content .env (@('')+$new) -Encoding ascii
        } else {
            $file = [IO.File]::Open("$root\.env",'CreateNew','Write','None')
            try { $bytes=[Text.Encoding]::ASCII.GetBytes(($new -join [Environment]::NewLine)+[Environment]::NewLine); $file.Write($bytes,0,$bytes.Length) }
            finally { $file.Dispose() }
        }
    }
    return $values
}
function Test-Ready([string]$url) {
    try { return (Invoke-RestMethod "$url/api/v1/health/ready" -TimeoutSec 5).status -eq 'ready' }
    catch { return $false }
}
function Start-Stack([string]$mode) {
    $full = $mode -eq 'Start'
    $config = Invoke-Project config --format json | ConvertFrom-Json
    if ($config.name -ne $settings.COMPOSE_PROJECT_NAME -or $config.services.web.environment.REACH_API_TARGET -cne 'http://api:8000') { throw 'Unexpected project or API target.' }
    foreach ($network in $config.networks.PSObject.Properties.Value) {
        if ($network.external) { throw 'External networks are not supported.' }
    }
    foreach ($entry in $config.services.PSObject.Properties) {
        $service = $entry.Value
        if ($service.network_mode -or $service.privileged) { throw 'Unsupported service isolation settings.' }
        foreach ($port in $service.ports) {
            if ($port.host_ip -ne '127.0.0.1') { throw 'Only loopback publications are supported.' }
            if (!$full -and $port.target -eq 5173) { continue }
            $owned = Invoke-Project ps -q $entry.Name
            $used = Get-NetTCPConnection -State Listen -LocalPort $port.published -ErrorAction SilentlyContinue
            if ($used -and !($owned -and ((Invoke-Project port $entry.Name $port.target) -eq "127.0.0.1:$($port.published)"))) {
                throw "Port $($port.published) is busy. Select a free port in .env and retry."
            }
        }
    }
    Write-Host 'Building locked dependencies and checking the database...'
    $services=@('api','migrate')
    if ($full) { $services+='web' }
    Invoke-Project build @services
    Invoke-Project stop web api
    Invoke-Project up -d --wait --wait-timeout 120 db
    Invoke-Project run --rm --no-deps migrate
    Invoke-Project up -d --no-deps --wait --wait-timeout 120 api
    if (!(Test-Ready $api)) { throw 'API unavailable. Check logs.' }
    Write-Host "API ready at $api"
    if ($full) {
        Invoke-Project up -d --no-deps --wait --wait-timeout 120 web
        if (!(Test-Ready $web)) { throw 'Dashboard proxy unavailable.' }
        Write-Host "Dashboard ready at $web"
        if (!$NoBrowser) { Start-Process $web }
    }
    Set-Content .reach/mode $mode
}

function Find-PlatformTool {
    $adb = @("$env:ANDROID_HOME\platform-tools\adb.exe","$env:ANDROID_SDK_ROOT\platform-tools\adb.exe","$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe") | Where-Object { Test-Path $_ -PathType Leaf } | Select-Object -First 1
    if (!$adb) { $adb = (Get-Command adb -ErrorAction SilentlyContinue).Source }
    if (!$adb) { throw 'Install Android SDK Platform Tools or set ANDROID_HOME.' }
    return $adb
}
function Disconnect-OwnedDevice {
    if (!(Test-Path .reach/reverse)) { return }
    $adb = Find-PlatformTool
    $device,$hostPort = (Get-Content .reach/reverse -Raw).Trim().Split(' ')
    $entries = & $adb -s $device reverse --list
    if ($LASTEXITCODE) { Write-Warning 'Reconnect the original device to clean up its forwarding.'; return }
    if ($entries -match "\s+tcp:8000\s+tcp:$hostPort\s*$") {
        & $adb -s $device reverse --remove tcp:8000
        if ($LASTEXITCODE) { throw 'Unable to remove the device mapping.' }
    }
    Remove-Item -LiteralPath .reach/reverse
}
function Select-OnlineDevice($listing, $requested) {
    $devices = @($listing | Where-Object { $_ -match '^(\S+)\s+device(\s|$)' } | ForEach-Object { ($_ -split '\s+')[0] })
    if (!$devices.Count) {
        if ($listing -match '\sunauthorized') { throw 'Unlock the connected device and accept USB debugging.' }
        if ($listing -match '\soffline') { throw 'Reconnect the offline device and wait until it finishes booting.' }
        throw 'Start an emulator or enable USB debugging.'
    }
    if (!$requested) {
        if ($devices.Count -eq 1) { return $devices[0] }
        $requested = Read-Host 'Enter device serial'
    }
    if ($requested -cnotin $devices) { throw 'Choose an online device from the list.' }
    return $requested
}
function Connect-Device {
    $adb = Find-PlatformTool
    $listing = & $adb devices -l
    $listing | Out-Host
    $Serial = Select-OnlineDevice $listing $Serial
    $mapping = & $adb -s $Serial reverse --list | Where-Object { $_ -match '\s+tcp:8000\s' }
    if ($LASTEXITCODE) { throw 'Cannot read device forwarding. Reconnect the device.' }
    if (!$mapping) {
        if (Test-Path .reach/reverse) {
            Disconnect-OwnedDevice
            if (Test-Path .reach/reverse) { throw 'Previous device mapping is still active.' }
        }
        & $adb -s $Serial reverse --no-rebind tcp:8000 "tcp:$($settings.API_PORT)"
        if ($LASTEXITCODE) { throw 'ADB reverse failed. Check USB authorization.' }
        Set-Content .reach/reverse "$Serial $($settings.API_PORT)"
    } elseif ($mapping.Trim() -notlike "* tcp:$($settings.API_PORT)") { throw 'Device port 8000 is already forwarded elsewhere.' }
    # Keep stdin open until the response arrives. Closing immediately can reset ADB reverse.
    $result = & $adb -s $Serial shell "(printf 'GET /api/v1/health/ready HTTP/1.0\r\nHost: 127.0.0.1\r\n\r\n'; sleep 3) | toybox nc -w 5 127.0.0.1 8000"
    if ("$result" -notmatch '200 OK' -or "$result" -notmatch 'ready') {
        if (!$mapping) { Disconnect-OwnedDevice }
        throw 'Device probe failed. Check the reverse mapping and device network tools.'
    }
    Write-Host "Device ready. Use -PreachApiPort=8000 -PreachBrowserOrigin=$web"
}
function Save-Database {
    New-Item backups -ItemType Directory -Force | Out-Null
    $name = 'reach-'+[datetime]::UtcNow.ToString('yyyyMMdd-HHmmss-fff')+'.dump'
    $path = "backups/$name"
    try {
        Invoke-Project exec -T db pg_dump -U $settings.POSTGRES_USER -d $settings.POSTGRES_DB -Fc -f "/tmp/$name"
        Invoke-Project exec -T db pg_restore --list "/tmp/$name" | Out-Null
        Invoke-Project cp "db:/tmp/$name" "$path.partial"
        $owner = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        & icacls.exe "$path.partial" /inheritance:r /grant:r "*${owner}:(F)" | Out-Null
        if ($LASTEXITCODE) { throw 'Could not restrict backup access. Use a local NTFS folder.' }
        $hash=(Get-FileHash "$path.partial").Hash
        Move-Item "$path.partial" $path
        Set-Content "$path.sha256" $hash
        Write-Host "Saved $path. Run RestoreCheck before relying on it."
    } finally { Invoke-Project exec -T db rm -f "/tmp/$name" }
}
function Invoke-Suite([string]$job) {
    $env:TEST_PASSWORD = New-Secret
    $suite = @('compose','--env-file','.env.example','-p',('reachsuite'+(New-Secret).Substring(0,12)),'-f','compose.test.yaml')
    try {
        if ($job -eq 'restore') {
            if (!$Dump -or (Get-FileHash -LiteralPath $Dump).Hash -ne (Get-Content -LiteralPath "$Dump.sha256" -Raw).Trim()) { throw 'Select a verified dump and checksum.' }
            if ((Read-Host 'Restore this trusted dump in a disposable database? Type YES') -cne 'YES') { throw 'Restore cancelled.' }
            Invoke-Docker @suite up -d --wait testdb
            Invoke-Docker @suite cp $Dump testdb:/tmp/restore.dump
            Invoke-Docker @suite exec -T testdb pg_restore --no-owner --no-privileges --exit-on-error -U tester -d reach_test_suite /tmp/restore.dump
            Invoke-Docker @suite exec -T testdb psql -U tester -d reach_test_suite -c 'SELECT * FROM alembic_version'
        } elseif ($job -eq 'migration') {
            Invoke-Docker @suite run --rm --build -T -v "${root}/scripts/check-migrations.py:/tmp/check.py:ro" backend-test python /tmp/check.py
        } else { Invoke-Docker @suite run --rm --build $job }
    } finally {
        Invoke-Docker @suite down
        Remove-Item Env:TEST_PASSWORD
    }
}
function Invoke-Action([string]$choice) {
    switch ($choice) {
        Setup {
            Start-Stack Start
            if ((Read-Host 'Create the first administrator? Type YES or press Enter to skip') -ceq 'YES') {
                $user = Read-Host 'Administrator username'
                Invoke-Project exec api python -m reach_api.manage bootstrap $user
            }
            Write-Host 'For roles and synthetic scopes see docs/team/docker-quickstart.md.'
        }
        Restart {
            $last = if (Test-Path .reach/mode) { Get-Content .reach/mode } else { 'Start' }
            if ($last -notin 'Android','Backend','Start') { throw 'Select a start mode again.' }
            Invoke-Action $last
        }
        Stop { Invoke-Project stop; Disconnect-OwnedDevice }
        Logs {
            Invoke-Project logs --tail 60 | ForEach-Object {
                $line = $_
                foreach ($key in 'POSTGRES_PASSWORD','REACH_GOOGLE_CLIENT_SECRET','REACH_GOOGLE_CLIENT_ID') {
                    if ($settings[$key]) { $line = $line.Replace($settings[$key], '[redacted]') }
                }
                $line -replace '(?i)(cookie|authorization|password|access_token|id_token|code)[=:]\s*\S+', '$1=[redacted]'
            }
        }
        Check {
            Invoke-Project ps
            if (!(Test-Ready $api)) { throw 'API or database unavailable.' }
            if ((Get-Content .reach/mode -ErrorAction SilentlyContinue) -eq 'Start' -and !(Test-Ready $web)) { throw 'Dashboard unavailable.' }
            Write-Host 'Ready'
        }
        Backup { Save-Database }
        RestoreCheck { Invoke-Suite restore }
        Test { foreach ($job in 'migration','backend-test','dashboard-test','browser-test') { Invoke-Suite $job } }
        Android { Start-Stack Android; Connect-Device }
        Backend { Start-Stack Backend }
        Start { Start-Stack Start }
    }
}
function Invoke-LockedAction([string]$choice) {
    try { $lock = [IO.File]::Open("$root\.reach\launcher.lock",'OpenOrCreate','ReadWrite','None') }
    catch { throw 'Another operation is running or this folder is not writable. Wait and try again.' }
    try {
        $settings = Initialize-Settings
        $api = "http://127.0.0.1:$($settings.API_PORT)"
        $web = "http://127.0.0.1:$($settings.WEB_PORT)"
        Invoke-Action $choice
    } finally { $lock.Dispose() }
}
if ($MyInvocation.InvocationName -eq '.') { return }
try {
    Assert-Engine
    New-Item .reach -ItemType Directory -Force | Out-Null
    if ($Action -ne 'Menu') { Invoke-LockedAction $Action }
    else {
        $choices = @('Start','Backend','Android','Test','Check','Logs','Restart','Stop','Backup')
        while ($true) {
            Write-Host '1 Full start   2 Backend only   3 Android   4 Tests   5 Status'
            Write-Host '6 Logs         7 Restart        8 Stop      9 Backup  10 Exit'
            $number = Read-Host 'Choose a number'
            if ($number -eq '10') { break }
            if ($number -match '^[1-9]$') { Invoke-LockedAction $choices[([int]$number-1)] }
        }
    }
} catch { Write-Host "REACH stopped this operation. $($_.Exception.Message)" -ForegroundColor Red; exit 1 }
