# Release the monorepo (CLI and plugin share one version): preflight, gates,
# bump plugin.json, date CHANGELOG.md, commit, tag, push, install, verify.
#
# Usage: .\tools\release.ps1 -Version 0.16.0 [-DryRun]
#
# -DryRun runs preflight and the gates, prints the planned edits and changes
# nothing (no file edit, commit, tag or push).
#
# Native commands run through Invoke-Native: Windows PowerShell 5.1 turns a
# native command's stderr (git push progress, CRLF warnings) into a
# terminating error under ErrorActionPreference=Stop, so success is judged by
# the exit code only (backlog ANT-6, ANT-26). Files are written with LF.
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^\d+\.\d+\.\d+$')]
    [string]$Version,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$utf8 = New-Object System.Text.UTF8Encoding($false)
$manifest = Join-Path $repo 'anthill-claude\.claude-plugin\plugin.json'
$changelog = Join-Path $repo 'CHANGELOG.md'

function Fail([string]$msg) {
    Write-Host "release: FAILED - $msg"
    exit 1
}

# Runs a native command in $Dir, echoing its output; returns the exit code.
function Invoke-Native([string]$Dir, [string]$Exe, [string[]]$Arguments, [switch]$Quiet) {
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    Push-Location $Dir
    try {
        $out = & $Exe @Arguments 2>&1 | ForEach-Object { "$_" }
        $code = $LASTEXITCODE
    }
    finally {
        Pop-Location
        $ErrorActionPreference = $prev
    }
    if (-not $Quiet -and $out) { $out | ForEach-Object { Write-Host $_ } }
    $script:lastOutput = @($out)
    return $code
}

function Invoke-Git([string[]]$Arguments, [switch]$Quiet) {
    return (Invoke-Native $repo 'git' $Arguments -Quiet:$Quiet)
}

function Get-GitOut([string[]]$Arguments) {
    $null = Invoke-Git $Arguments -Quiet
    return (($script:lastOutput -join "`n").Trim())
}

function Parse-Semver([string]$v) {
    $p = $v.Split('.')
    return [version]::new([int]$p[0], [int]$p[1], [int]$p[2])
}

# --- Preflight ---
# Changes under .anthill/ are harness state: tolerated, and never staged (the
# release commit adds only plugin.json and CHANGELOG.md).
$null = Invoke-Git @('status', '--porcelain', '-uall') -Quiet
$dirty = @()
foreach ($line in $script:lastOutput) {
    if ($line.Length -lt 4) { continue }
    foreach ($p in ($line.Substring(3) -split ' -> ')) {
        $p = $p.Trim()
        if ($p.StartsWith('"') -and $p.EndsWith('"') -and $p.Length -ge 2) { $p = $p.Substring(1, $p.Length - 2) }
        if (-not $p.StartsWith('.anthill/')) { $dirty += $p }
    }
}
if ($dirty.Count -gt 0) { Fail "working tree not clean: $($dirty[0])" }
$branch = Get-GitOut @('branch', '--show-current')
if ($branch -ne 'main') { Fail "on branch '$branch', not main" }
if ((Invoke-Git @('fetch', 'origin', '--quiet') -Quiet) -ne 0) { Fail "git fetch failed" }
$head = Get-GitOut @('rev-parse', 'main')
$remote = Get-GitOut @('rev-parse', 'origin/main')
if ($head -ne $remote) { Fail "main ($head) != origin/main ($remote); push or pull first" }

$manifestText = [System.IO.File]::ReadAllText($manifest, $utf8)
if ($manifestText -notmatch '"version"\s*:\s*"(\d+\.\d+\.\d+)"') { Fail "version not found in plugin.json" }
$current = $Matches[1]
if ((Parse-Semver $Version) -le (Parse-Semver $current)) { Fail "version $Version is not greater than current $current" }
if (Get-GitOut @('tag', '-l', "v$Version")) { Fail "tag v$Version already exists locally" }
if (Get-GitOut @('ls-remote', '--tags', 'origin', "refs/tags/v$Version")) { Fail "tag v$Version already exists on origin" }
Write-Host "release: preflight OK (current $current -> $Version)"

# --- Gates ---
function Gate([string]$Dir, [string]$Exe, [string[]]$Arguments) {
    Write-Host ("release: gate: {0} {1}" -f $Exe, ($Arguments -join ' '))
    if ((Invoke-Native $Dir $Exe $Arguments) -ne 0) { Fail ("gate failed: {0} {1}" -f $Exe, ($Arguments -join ' ')) }
}
$plugin = Join-Path $repo 'anthill-claude'
Gate $repo 'go' @('build', '.', './anthill-cli/...')
Gate $repo 'go' @('vet', '.', './anthill-cli/...')
Gate $repo 'go' @('test', '-count=1', '.', './anthill-cli/...')
foreach ($hook in (Get-ChildItem (Join-Path $plugin 'hooks/scripts') -Filter *.mjs | Sort-Object Name)) {
    Gate $plugin 'node' @('--check', $hook.FullName)
}
Gate $plugin 'node' @('--test', 'tests/')
Gate $plugin 'claude' @('plugin', 'validate', '.')
Gate $plugin 'claude' @('plugin', 'test', '.')
Gate $repo 'claude' @('plugin', 'validate', '.')

# --- Planned edits ---
$clText = [System.IO.File]::ReadAllText($changelog, $utf8) -replace "`r`n", "`n"
if ($clText -notmatch '(?m)^## Unreleased[ \t]*$') { Fail "no '## Unreleased' section in CHANGELOG.md" }
$today = Get-Date -Format 'yyyy-MM-dd'
$emdash = [char]0x2014
$dated = "## {0} {1} {2}" -f $Version, $emdash, $today
$mfLf = $manifestText -replace "`r`n", "`n"
$newManifest = [regex]::Replace($mfLf, '("version"\s*:\s*")\d+\.\d+\.\d+(")', ('${1}' + $Version + '${2}'))
$unrel = New-Object System.Text.RegularExpressions.Regex('(?m)^## Unreleased[ 	]*$')
$newChangelog = $unrel.Replace($clText, ("## Unreleased`n`n" + $dated), 1)

Write-Host "release: planned edits:"
Write-Host "  anthill-claude/.claude-plugin/plugin.json: version $current -> $Version"
Write-Host "  CHANGELOG.md: '## Unreleased' -> '$dated', new empty '## Unreleased' above it"
Write-Host "  commit 'Release v$Version', annotated tag v$Version, git push origin main, git push origin v$Version"
if ($DryRun) {
    Write-Host "release: DRY RUN - nothing changed"
    exit 0
}

# --- Bump ---
[System.IO.File]::WriteAllText($manifest, $newManifest, $utf8)
[System.IO.File]::WriteAllText($changelog, $newChangelog, $utf8)

# --- Re-run Go tests (version parse), commit, tag, push ---
Gate $repo 'go' @('test', '-count=1', '.', './anthill-cli/...')
if ((Invoke-Git @('add', 'anthill-claude/.claude-plugin/plugin.json', 'CHANGELOG.md')) -ne 0) { Fail "git add failed" }
if ((Invoke-Git @('commit', '-q', '-m', "Release v$Version")) -ne 0) { Fail "commit failed" }
if ((Invoke-Git @('tag', '-a', "v$Version", '-m', "v$Version")) -ne 0) { Fail "tag failed" }
if ((Invoke-Git @('push', 'origin', 'main')) -ne 0) { Fail "push main failed" }
if ((Invoke-Git @('push', 'origin', "v$Version")) -ne 0) { Fail "push tag failed" }

# --- Install and verify ---
if ((Invoke-Native $repo 'go' @('install', './anthill-cli/cmd/anthill')) -ne 0) { Fail "go install failed" }
$null = Invoke-Native $repo 'anthill' @('version') -Quiet
$reported = ($script:lastOutput -join ' ')
if ($reported -notmatch [regex]::Escape($Version)) { Fail "installed binary reports '$reported', expected $Version" }

$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("anthill-release-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
$saved = @{ GOBIN = $env:GOBIN; GOPROXY = $env:GOPROXY; GONOSUMDB = $env:GONOSUMDB }
try {
    $env:GOBIN = $tmp
    $env:GOPROXY = 'direct'
    $env:GONOSUMDB = 'github.com/Dwight-D/anthill'
    if ((Invoke-Native $tmp 'go' @('install', "github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@v$Version")) -ne 0) {
        Fail "public go install of v$Version failed"
    }
    $bin = Get-ChildItem $tmp -Filter 'anthill*' | Select-Object -First 1
    $null = Invoke-Native $tmp $bin.FullName @('version') -Quiet
    $public = ($script:lastOutput -join ' ')
    if ($public -notmatch [regex]::Escape($Version)) { Fail "public binary reports '$public', expected $Version" }
}
finally {
    $env:GOBIN = $saved.GOBIN; $env:GOPROXY = $saved.GOPROXY; $env:GONOSUMDB = $saved.GONOSUMDB
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}

Write-Host ("release: OK - v{0} tagged and pushed; installed: {1}; public module: {2}" -f $Version, $reported, $public)
Write-Host "Update steps:"
Write-Host "  /plugin marketplace update anthill"
Write-Host "  /plugin update anthill@anthill"
Write-Host "  restart Claude Code; in each consumer project run: anthill init"
