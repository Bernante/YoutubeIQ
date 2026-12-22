# Stops the AI worker and no longer starts it at Windows sign-in.
$ErrorActionPreference = 'Stop'
$task = Get-ScheduledTask -TaskPath '\youtubeIQ AI\' -TaskName 'ai-worker' -ErrorAction SilentlyContinue
if (-not $task) { Write-Host 'The AI worker is not installed.'; exit 0 }
$task | Stop-ScheduledTask
$task | Unregister-ScheduledTask -Confirm:$false
Write-Host 'Removed the AI worker.'
