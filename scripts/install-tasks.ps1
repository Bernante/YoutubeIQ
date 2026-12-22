# Registers the youtubeIQ jobs in Windows Task Scheduler for the current user.
#   hourly: every hour   daily: every night at 03:00
# Safe to run again: existing youtubeIQ tasks are replaced, never duplicated.
# Runs only while you are signed in to Windows (no password is stored). Missed runs start when the laptop wakes.
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node -ErrorAction Stop).Source
$folder = '\youtubeIQ\'

function Register-YiqTask([string]$name, $trigger) {
  # conhost --headless runs node without flashing a console window every hour.
  $action = New-ScheduledTaskAction -Execute 'conhost.exe' `
    -Argument "--headless `"$node`" --disable-warning=ExperimentalWarning server\job.ts $name" `
    -WorkingDirectory $root
  $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 40) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
  $principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
  Register-ScheduledTask -TaskPath $folder -TaskName $name -Action $action -Trigger $trigger `
    -Settings $settings -Principal $principal -Description "youtubeIQ $name job ($root)" -Force | Out-Null
  Write-Host "Registered $folder$name"
}

$nextHour = (Get-Date).Date.AddHours((Get-Date).Hour + 1)
Register-YiqTask 'hourly' (New-ScheduledTaskTrigger -Once -At $nextHour -RepetitionInterval (New-TimeSpan -Hours 1))
Register-YiqTask 'daily' (New-ScheduledTaskTrigger -Daily -At '03:00')

Get-ScheduledTask -TaskPath $folder | Format-Table TaskName, State -AutoSize
Write-Host 'Check runs later with: Get-ScheduledTaskInfo -TaskPath \youtubeIQ\ -TaskName hourly'
