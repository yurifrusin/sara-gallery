# Sends changes in this folder to GitHub and fetches changes made elsewhere.
# setup-sync.ps1 makes Windows run this every five minutes.
$repo = Split-Path -Parent $PSScriptRoot
$log = Join-Path $repo 'sync-log.txt'
function Say($text) { Add-Content -Path $log -Value "$(Get-Date -Format 'yyyy-MM-dd HH:mm')  $text" }
Set-Location $repo
if ((Test-Path $log) -and (Get-Item $log).Length -gt 200KB) { Remove-Item $log }

# Never open a login window in the background.
$env:GIT_TERMINAL_PROMPT = '0'
$env:GCM_INTERACTIVE = 'never'

# If a file is still being copied or saved, wait for the next run.
$folders = 'artworks', 'thumbnails', 'captions' | Where-Object { Test-Path $_ }
$files = @(Get-ChildItem $folders -Recurse -File)
foreach ($f in $files) {
    try { [IO.File]::Open($f.FullName, 'Open', 'Read', 'Read').Close() }
    catch { Say "Waiting: $($f.Name) is still in use"; exit 0 }
}

# A run that was cut off, for example by switching the computer off, is cleared first.
if ((Test-Path '.git/rebase-merge') -or (Test-Path '.git/rebase-apply')) { git rebase --abort 2>&1 | Out-Null }

# Everything sent is public, so remove the place where each new photo was taken.
. (Join-Path $PSScriptRoot 'strip-location.ps1')
$checkedList = Join-Path $repo '.git/location-checked.txt'
$known = @{}
if (Test-Path $checkedList) { foreach ($line in [IO.File]::ReadAllLines($checkedList)) { $known[$line] = $true } }
$checked = foreach ($f in $files | Where-Object { $_.Extension -match '^\.jpe?g$' }) {
    $key = "$($f.FullName)|$($f.Length)|$($f.LastWriteTimeUtc.Ticks)"
    if (-not $known[$key]) {
        try { if (Remove-PhotoLocation $f.FullName) { Say "Removed the location from $($f.Name)" } }
        catch { Say "Waiting: could not check $($f.Name) for a location. $_"; exit 1 }
        $f.Refresh()
        $key = "$($f.FullName)|$($f.Length)|$($f.LastWriteTimeUtc.Ticks)"
    }
    $key
}
[IO.File]::WriteAllLines($checkedList, [string[]]@($checked))

git add -A -- artworks thumbnails captions artworks.csv 2>&1 | Out-Null
# GitHub refuses very large files, and one of them would hold up everything else.
foreach ($f in $files | Where-Object { $_.Length -gt 50MB }) {
    git reset -q -- $f.FullName 2>&1 | Out-Null
    Say "NOT SENT: $($f.Name) is over 50 MB. Please save a smaller copy."
}
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) {
    $count = @(git diff --cached --name-only).Count
    git -c user.name="Sara's computer" -c user.email="sync@users.noreply.github.com" commit -q -m "Update from Sara's computer" 2>&1 | Out-Null
    Say "Sending $count changed file(s)"
}

# If the spreadsheet was changed in two places at once, the version on this computer wins.
$result = git -c user.name="Sara's computer" -c user.email="sync@users.noreply.github.com" pull --rebase --autostash -X theirs origin main 2>&1
if ($LASTEXITCODE -ne 0) {
    if ((Test-Path '.git/rebase-merge') -or (Test-Path '.git/rebase-apply')) { git rebase --abort 2>&1 | Out-Null }
    Say "Could not fetch; will try again. $result"
    exit 1
}
if ([int](git rev-list --count origin/main..HEAD) -gt 0) {
    $result = git push origin HEAD:main 2>&1
    if ($LASTEXITCODE -ne 0) { Say "Could not send; will try again. $result"; exit 1 }
    Say 'Sent. The website updates in a few minutes.'
}
