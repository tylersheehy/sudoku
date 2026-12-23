# Copies the server's newest nightly backup to this PC. It holds player data, so it is kept outside the project.
# It also deletes downloaded copies before they are 14 days old, as the privacy policy promises, so run it every week.
# Usage: powershell -ExecutionPolicy Bypass -File tools/download-backup.ps1 -Address your-name.duckdns.org -Key C:\path\to\key
param(
  [Parameter(Mandatory)][string]$Address,
  [Parameter(Mandatory)][string]$Key,
  [string]$User = 'ubuntu',
  [string]$Folder = (Join-Path $HOME 'sudoku-backups')
)
$ErrorActionPreference = 'Stop'
# Trusts the server the first time, and refuses if its identity ever changes. Never waits for typed answers.
$options = '-i', $Key, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=15'
$newest = ssh @options "$User@$Address" 'ls -1 /var/backups/sudoku/sudoku-*.db | tail -1'
if ($LASTEXITCODE -ne 0 -or $newest -notmatch '^/var/backups/sudoku/sudoku-[\d-]+\.db$') { throw 'No backup was found on the server.' }
New-Item -ItemType Directory -Force $Folder | Out-Null
scp -q @options "${User}@${Address}:$newest" $Folder
if ($LASTEXITCODE -ne 0) { throw 'The backup could not be downloaded.' }
$copy = Join-Path $Folder (Split-Path $newest -Leaf)
# Every SQLite file starts with this text.
$start = [byte[]](Get-Content $copy -Encoding Byte -TotalCount 15)
if ([Text.Encoding]::ASCII.GetString($start) -ne 'SQLite format 3') { throw "The downloaded file is damaged: $copy" }
Get-ChildItem $Folder -Filter 'sudoku-*.db' | Where-Object { $_.FullName -ne $copy } | ForEach-Object {
  if ($_.Name -match '^sudoku-(\d{8})-' -and [datetime]::ParseExact($Matches[1], 'yyyyMMdd', $null) -lt (Get-Date).AddDays(-7)) { Remove-Item $_.FullName }
}
Write-Host "Saved $copy ($([math]::Round((Get-Item $copy).Length / 1KB)) KB)"
