# Stops the AI worker and no longer starts it at Windows sign-in.
$ErrorActionPreference = 'Stop'
$task = Get-ScheduledTask -TaskPath '\youtubeIQ AI\' -TaskName 'ai-worker' -ErrorAction SilentlyContinue
if (-not $task) { Write-Host 'The AI worker is not installed.'; exit 0 }
$task | Unregister-ScheduledTask -Confirm:$false
# Removing the task leaves its node running.
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*server\ai-worker.ts*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Write-Host 'Removed the AI worker.'
