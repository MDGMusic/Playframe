param([Parameter(Mandatory=$true)][int]$ApplicationProcessId, [int]$Seconds=10)
$ErrorActionPreference = 'Stop'
if ($Seconds -lt 1 -or $Seconds -gt 60) { throw 'Use a 1–60 second sample.' }
function Read-ApplicationSample {
    $records = @(Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId)
    $ids = [System.Collections.Generic.HashSet[int]]::new()
    [void]$ids.Add($ApplicationProcessId)
    do {
        $added = $false
        foreach ($record in $records) {
            if ($ids.Contains([int]$record.ParentProcessId) -and $ids.Add([int]$record.ProcessId)) { $added = $true }
        }
    } while ($added)
    $processes = @(foreach ($identifier in $ids) { Get-Process -Id $identifier -ErrorAction SilentlyContinue })
    [pscustomobject]@{
        At = [datetime]::UtcNow
        CpuSeconds = ($processes | Measure-Object CPU -Sum).Sum
        WorkingSetMB = [math]::Round(($processes | Measure-Object WorkingSet64 -Sum).Sum / 1MB, 1)
        PrivateMB = [math]::Round(($processes | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB, 1)
        ProcessCount = $processes.Count
        Ids = @($processes.Id)
    }
}
$before = Read-ApplicationSample
Start-Sleep -Seconds $Seconds
$after = Read-ApplicationSample
$elapsed = ($after.At - $before.At).TotalSeconds
$logical = [Environment]::ProcessorCount
[pscustomobject]@{
    SampleSeconds = [math]::Round($elapsed, 2)
    CpuSecondsDelta = [math]::Round($after.CpuSeconds - $before.CpuSeconds, 3)
    WholeMachineCpuPercent = [math]::Round(100 * ($after.CpuSeconds - $before.CpuSeconds) / ($elapsed * $logical), 2)
    LogicalProcessors = $logical
    WorkingSetMB = $after.WorkingSetMB
    PrivateMB = $after.PrivateMB
    ProcessCount = $after.ProcessCount
    ProcessIds = $after.Ids
} | ConvertTo-Json
