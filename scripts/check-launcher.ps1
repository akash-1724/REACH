# Run in a fresh PowerShell process. Uses private scratch files, never the developer .env.
. "$PSScriptRoot/reach.ps1" -Action Setup
function Assert-Rejected([scriptblock]$command,[string]$expected) {
    try { & $command | Out-Null }
    catch {
        if ($_.Exception.Message -like "*$expected*") { return }
        throw
    }
    throw "Expected refusal for $expected"
}
Assert-Rejected { Assert-LocalContext 'tcp://example.invalid' } 'local Docker'
Assert-Rejected { Assert-Prerequisites '' '--wait-timeout' 12GB } 'Linux containers'
Assert-Rejected { Assert-Prerequisites 'linux' '--wait' 12GB } 'Update Docker Compose'
Assert-Rejected { Assert-Prerequisites 'linux' '--wait-timeout' 1GB } 'Free at least'
Assert-Prerequisites 'linux' '--wait-timeout' 12GB
Assert-Rejected { Select-OnlineDevice @() '' } 'Start an emulator'
Assert-Rejected { Select-OnlineDevice @('phone unauthorized') '' } 'accept USB'
Assert-Rejected { Select-OnlineDevice @('phone offline') '' } 'offline'
$listing = @('phone device model:phone','emulator-5554 device model:emulator')
Assert-Rejected { Select-OnlineDevice $listing 'unknown' } 'Choose an online'
if ((Select-OnlineDevice $listing 'phone') -ne 'phone') { throw 'Wrong selected device' }
$source = Join-Path $root '.env.example'
$first = $null
foreach ($index in 1,2) {
    $root = (New-Item -ItemType Directory -Path (Join-Path $env:TEMP ('REACH check '+[guid]::NewGuid()))).FullName
    Push-Location -LiteralPath $root
    try {
        Copy-Item $source .env.example
        $config = Initialize-Settings
        if ($first -and ($config.COMPOSE_PROJECT_NAME -eq $first.COMPOSE_PROJECT_NAME -or $config.POSTGRES_PASSWORD -eq $first.POSTGRES_PASSWORD)) { throw 'Reused identity' }
        $first = $config
        $hash = (Get-FileHash .env).Hash
        $null = Initialize-Settings
        if ($hash -ne (Get-FileHash .env).Hash) { throw 'Setup changed settings' }
        Add-Content .env 'API_PORT=8000' -Encoding ascii
        Assert-Rejected { Initialize-Settings } 'duplicate'
        Set-Content .env 'COMPOSE_FILE=override' -Encoding ascii
        Assert-Rejected { Initialize-Settings } 'Unexpected'
        Set-Content .env 'invalid input' -Encoding ascii
        Assert-Rejected { Initialize-Settings } 'Invalid'
    } finally {
        Pop-Location
        Remove-Item -LiteralPath "$root\.env","$root\.env.example" -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath $root
    }
}
Write-Host 'Launcher preflight checks passed.'
