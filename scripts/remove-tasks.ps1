# Removes the youtubeIQ jobs from Windows Task Scheduler. The data in data\ is kept.
$ErrorActionPreference = 'Stop'
$folder = '\youtubeIQ\'
$tasks = Get-ScheduledTask -TaskPath $folder -ErrorAction SilentlyContinue
if (-not $tasks) { Write-Host 'No youtubeIQ tasks registered.'; exit 0 }
foreach ($t in $tasks) {
  Unregister-ScheduledTask -TaskPath $folder -TaskName $t.TaskName -Confirm:$false
  Write-Host "Removed $folder$($t.TaskName)"
}
