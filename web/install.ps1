# Wrapped for Claude, one-line install for Windows (PowerShell):
#   irm https://<this site>/install.ps1 | iex
# Downloads the "wrapped" program into a temporary folder, checks it against the published SHA256SUMS,
# and runs "wrapped local": it reads your Claude Code data on this computer and opens your Wrapped in the
# browser with the totals after the "#" in the address, which browsers do not send to any server. Nothing
# is uploaded unless you ask for a phone link or press "Create share link". The temporary folder is
# removed when it stops.
param([switch]$Agent)
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$Origin = "__WRAPPED_ORIGIN__" # filled in by the server that serves this file
if (-not $Origin) { throw "This copy of the script has no site address in it. Download it from the Wrapped site." }

$name = "wrapped-windows-amd64.exe"
$dir = Join-Path ([IO.Path]::GetTempPath()) ("wrapped-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $dir | Out-Null
try {
  $exe = Join-Path $dir "wrapped.exe"
  Write-Host "Downloading $name from $Origin ..."
  $sums = (Invoke-WebRequest -UseBasicParsing -Uri "$Origin/dl/SHA256SUMS").Content
  if ($sums -is [byte[]]) { $sums = [Text.Encoding]::ASCII.GetString($sums) }
  $want = ""
  foreach ($line in ($sums -split "`n")) {
    $f = $line.Trim() -split "\s+"
    if ($f.Count -eq 2 -and $f[1] -eq $name) { $want = $f[0].ToLower() }
  }
  if (-not $want) { throw "No checksum for $name on $Origin, so nothing was downloaded." }
  # The checksum in the address names this exact build, so caches on the way can keep it.
  Invoke-WebRequest -UseBasicParsing -Uri "$Origin/dl/$want/$name" -OutFile $exe
  $got = (Get-FileHash -Algorithm SHA256 -Path $exe).Hash.ToLower()
  if (-not $want -or $want -ne $got) { throw "The download does not match its checksum, so it was not run." }
  $wrappedArgs = @()
  if ($Agent) { $wrappedArgs += "--agent" }
  & $exe local --public $Origin @wrappedArgs
} finally {
  Remove-Item -Recurse -Force -Path $dir -ErrorAction SilentlyContinue
}
