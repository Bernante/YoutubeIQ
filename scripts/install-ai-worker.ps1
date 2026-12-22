# Starts the AI worker (Claude on this laptop) at every Windows sign-in, and now. Run it once:
#   npm run ai-worker:install        (undo: npm run ai-worker:remove)
# Safe to run again: the task is replaced, never duplicated. It runs only while you are signed in; no password is stored.
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node -ErrorAction Stop).Source
Get-Command claude -ErrorAction Stop | Out-Null
$folder = '\youtubeIQ AI\' # not \youtubeIQ\, whose tasks are removed by tasks:remove
$name = 'ai-worker'

# conhost --headless: no window.
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless `"$node`" --disable-warning=ExperimentalWarning server\ai-worker.ts" -WorkingDirectory $root
# Every 5 minutes as well: starts it again if it stopped. While it runs, IgnoreNew skips these.
$triggers = @(
  (New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"),
  (New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5))
)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
# An older worker keeps its old code, and stopping the task leaves its node running: end that first.
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*server\ai-worker.ts*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Register-ScheduledTask -TaskPath $folder -TaskName $name -Action $action -Trigger $triggers `
  -Settings $settings -Principal $principal -Description "youtubeIQ AI worker ($root)" -Force | Out-Null
Start-ScheduledTask -TaskPath $folder -TaskName $name
Write-Host 'Done. The AI worker runs now and starts at every Windows sign-in.'
Write-Host 'Check it on the site: account menu > Account Settings > AI on your laptop says On within a minute.'
