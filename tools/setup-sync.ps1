# Run once on Sara's computer, after cloning. Safe to run again.
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$sync = Join-Path $PSScriptRoot 'sync.ps1'

# Log in to GitHub now, in the open, so the background runs never have to ask.
Write-Host 'Checking access to GitHub. A login window may open.'
$ErrorActionPreference = 'Continue'
git -C $repo push --dry-run origin HEAD:main
if ($LASTEXITCODE -ne 0) { Write-Host 'GitHub did not accept that login, so nothing was set up.' -ForegroundColor Red; exit 1 }
$ErrorActionPreference = 'Stop'

# conhost --headless keeps a window from flashing up on every run.
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$sync`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 1)
Register-ScheduledTask -TaskName 'Sara gallery sync' -Action $action -Trigger $trigger -Settings $settings -Description 'Sends new artworks to the website' -Force | Out-Null

$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Sara gallery.lnk'))
$link.TargetPath = $repo
$link.Save()
Write-Host 'Done. Use the "Sara gallery" folder on the desktop; changes are sent every five minutes.' -ForegroundColor Green
