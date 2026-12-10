# asksimi installer for Windows (Claude Code). Installs or updates the skill:
#
#   irm https://raw.githubusercontent.com/Fsyong90/grill-with-ui/main/install.ps1 | iex
#
# It clones the repository to %USERPROFILE%\projects\asksimi (or pulls, if it is already
# there) and links it into %USERPROFILE%\.claude\skills\asksimi with a directory junction,
# which needs no administrator rights. Run it again at any time to update.
# Set $env:ASKSIMI_DIR first to keep the clone somewhere else.

$ErrorActionPreference = "Stop"
$repo   = "https://github.com/Fsyong90/grill-with-ui"
$dest   = if ($env:ASKSIMI_DIR) { $env:ASKSIMI_DIR } else { Join-Path $HOME "projects\asksimi" }
$skills = Join-Path $HOME ".claude\skills"
$link   = Join-Path $skills "asksimi"

function Fail($message) { Write-Host "asksimi: $message" -ForegroundColor Red; exit 1 }

# 1. What the skill needs: git to fetch it, Node.js 20 or newer to run it.
if (-not (Get-Command git -ErrorAction SilentlyContinue))  { Fail "git is not installed. Get it from https://git-scm.com/download/win and run this again." }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fail "Node.js is not installed. Get version 20 or newer from https://nodejs.org and run this again." }
$nodeVersion = (& node -p "process.versions.node").Trim()
if ([int]($nodeVersion.Split(".")[0]) -lt 20) { Fail "Node.js $nodeVersion is too old; asksimi needs version 20 or newer (https://nodejs.org)." }

# 2. Fetch or update the files.
if (Test-Path (Join-Path $dest ".git")) {
  Write-Host "Updating $dest"
  & git -C $dest pull --ff-only
  if ($LASTEXITCODE -ne 0) { Fail "could not update $dest (see git's message above). If you changed files there, undo that or delete the folder and run this again." }
} elseif (Test-Path $dest) {
  Fail "$dest exists but is not a git clone. Move or delete it, or set `$env:ASKSIMI_DIR to another folder, and run this again."
} else {
  Write-Host "Downloading to $dest"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dest) | Out-Null
  & git clone $repo $dest
  if ($LASTEXITCODE -ne 0) { Fail "git clone failed (see git's message above)." }
}

# 3. Link it into Claude Code's skills folder.
New-Item -ItemType Directory -Force -Path $skills | Out-Null
$existing = Get-Item -LiteralPath $link -Force -ErrorAction SilentlyContinue
if ($existing) {
  $target = @($existing.Target)[0]
  $same = $existing.LinkType -and $target -and ((Resolve-Path -LiteralPath $target).Path -eq (Resolve-Path -LiteralPath $dest).Path)
  if (-not $same) { Fail "$link already exists and does not point to $dest. Remove it and run this again." }
} else {
  New-Item -ItemType Junction -Path $link -Target $dest | Out-Null
}

# 4. Check that it runs.
& node (Join-Path $link "server.mjs") sessions | Out-Null
if ($LASTEXITCODE -ne 0) { Fail "the skill was installed but its server did not start. Run: node `"$link\server.mjs`" sessions" }

Write-Host "asksimi is installed (Node.js $nodeVersion)." -ForegroundColor Green
Write-Host "Start a new Claude Code session and run:  /asksimi <topic>"
