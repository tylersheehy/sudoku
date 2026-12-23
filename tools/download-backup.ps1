# Copies the server's newest nightly backup to this PC. It holds player data, so it is kept outside the project.
# Usage: powershell -ExecutionPolicy Bypass -File tools/download-backup.ps1 -Address your-name.duckdns.org -Key C:\path\to\key
param(
  [Parameter(Mandatory)][string]$Address,
  [Parameter(Mandatory)][string]$Key,
  [string]$User = 'ubuntu',
  [string]$Folder = (Join-Path $HOME 'sudoku-backups')
)
$ErrorActionPreference = 'Stop'
$newest = ssh -i $Key "$User@$Address" 'ls -1 /var/backups/sudoku/sudoku-*.db | tail -1'
if ($LASTEXITCODE -ne 0 -or $newest -notmatch '^/var/backups/sudoku/sudoku-[\d-]+\.db$') { throw 'No backup was found on the server.' }
New-Item -ItemType Directory -Force $Folder | Out-Null
scp -i $Key "${User}@${Address}:$newest" $Folder
if ($LASTEXITCODE -ne 0) { throw 'The backup could not be downloaded.' }
$copy = Join-Path $Folder (Split-Path $newest -Leaf)
# Every SQLite file starts with this text.
$start = [byte[]](Get-Content $copy -Encoding Byte -TotalCount 15)
if ([Text.Encoding]::ASCII.GetString($start) -ne 'SQLite format 3') { throw "The downloaded file is damaged: $copy" }
Write-Host "Saved $copy ($([math]::Round((Get-Item $copy).Length / 1KB)) KB)"
