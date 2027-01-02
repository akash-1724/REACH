# Separate synthetic source and restored copy. No development URLs or mounts.
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
if (!(Test-Path backend/tests/test_android_sos.py)) {
    throw 'This optional transfer rehearsal requires the Android SOS change. Use RestoreCheck for a standard backup.'
}
$root=(Get-Location).Path
. "$PSScriptRoot/reach.ps1" -Action Check
Assert-Engine
$env:TEST_PASSWORD=New-Secret
$suite=@('compose','--env-file','.env.example','-p',('reachsuite'+(New-Secret).Substring(0,12)),'-f','compose.test.yaml')
function Invoke-DatabaseTool { Invoke-Docker @suite exec -T testdb @args }
function Get-Snapshot($database) {
    foreach ($table in 'alembic_version','account','household','household_profile','caregiver_grant','incident','case_event','source_report','source_report_revision','intake_message') {
        $query = "SELECT count(*), md5(string_agg(row_to_json(t)::text,'' ORDER BY row_to_json(t)::text)) FROM $table t"
        $digest = Invoke-DatabaseTool psql -U tester -d $database -Atc $query
        if ($digest -like '0|*') { throw "Missing synthetic data in $table" }
        "$table $digest"
    }
}
try {
    Invoke-Docker @suite run --rm --build -T -v "${root}/scripts/check-transfer.py:/app/backend/check-transfer.py:ro" backend-test python check-transfer.py
    $original = Get-Snapshot reach_test_suite
    Invoke-DatabaseTool pg_dump -U tester -d reach_test_suite -Fc -f /tmp/transfer.dump
    Invoke-DatabaseTool createdb -U tester reach_test_copy
    Invoke-DatabaseTool pg_restore --exit-on-error --single-transaction -U tester -d reach_test_copy /tmp/transfer.dump
    if (Compare-Object $original (Get-Snapshot reach_test_copy)) { throw 'Restored data differs' }
    if (Compare-Object $original (Get-Snapshot reach_test_suite)) { throw 'Source changed during restore' }
    Write-Host 'Verified restored rows, history, receipts and return to original.'
} finally {
    Invoke-Docker @suite down
    Remove-Item Env:TEST_PASSWORD
}
