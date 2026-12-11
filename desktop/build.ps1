[CmdletBinding()]
param(
    [ValidateSet('Prepare', 'Dev', 'Build')]
    [string]$Action = 'Build'
)

$ErrorActionPreference = 'Stop'
$desktop = $PSScriptRoot
$repo = Split-Path $desktop -Parent
$tauri = Join-Path $desktop 'src-tauri'
$toolsDir = Join-Path $desktop '.tools'
$payload = Join-Path $tauri 'payload'
$nodeVersion = '24.22.3'
$nodePackage = "node-v$nodeVersion-win-x64"
$nodeHash = 'e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f'
$nodeDir = Join-Path $toolsDir $nodePackage
$nodeExe = Join-Path $nodeDir 'node.exe'

& node (Join-Path $repo 'scripts/audit-data.mjs') --prepare
if ($LASTEXITCODE -ne 0) { throw 'Data matching validation failed before desktop packaging.' }

function Remove-StagingDirectory([string]$Directory) {
    if (!(Test-Path -LiteralPath $Directory)) { return }
    $absolute = (Resolve-Path -LiteralPath $Directory).ProviderPath
    $prefix = (Resolve-Path -LiteralPath $desktop).ProviderPath.TrimEnd('\') + '\'
    if (!$absolute.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase) -or
        (Get-Item -LiteralPath $absolute).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
        throw "Unexpected staging directory: $absolute"
    }
    Remove-Item -LiteralPath $absolute -Recurse -Force
}

New-Item -ItemType Directory -Path $toolsDir,$payload -Force | Out-Null
$zip = Join-Path $toolsDir "$nodePackage.zip"
if (!(Test-Path -LiteralPath $zip)) {
    $download = "$zip.partial"
    Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/v$nodeVersion/$nodePackage.zip" -OutFile $download
    if ((Get-FileHash -LiteralPath $download -Algorithm SHA256).Hash -ne $nodeHash) {
        Remove-Item -LiteralPath $download -Force
        throw 'The official Node.js ZIP failed SHA-256 verification.'
    }
    Move-Item -LiteralPath $download -Destination $zip -Force
}
if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $nodeHash) {
    throw "The cached Node.js ZIP failed SHA-256 verification: $zip"
}
if (!(Test-Path -LiteralPath $nodeExe) -or !(Test-Path -LiteralPath (Join-Path $nodeDir 'node_modules/npm/bin/npm-cli.js'))) {
    Remove-StagingDirectory $nodeDir
    Expand-Archive -LiteralPath $zip -DestinationPath $toolsDir -Force
}
if ((Get-FileHash -LiteralPath $nodeExe -Algorithm SHA256).Hash -ne '86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6') {
    throw "The extracted Node.js executable failed SHA-256 verification: $nodeExe"
}

$web = Join-Path $payload 'web'
Remove-StagingDirectory $web
New-Item -ItemType Directory -Path $web | Out-Null
Get-ChildItem -LiteralPath $repo -Filter '*.mjs' -File | Copy-Item -Destination $web
$appManifest = Join-Path $repo 'app-manifest.json'
if (Test-Path -LiteralPath $appManifest -PathType Leaf) {
    Copy-Item -LiteralPath $appManifest -Destination $web
}
foreach ($directory in 'dist', 'assets', 'l10n', 'scripts') {
    Copy-Item -LiteralPath (Join-Path $repo $directory) -Destination $web -Recurse
}
# The optional analysis modules are imported by newer web-server snapshots.
$agentModules = Join-Path $repo 'agents'
if (Test-Path -LiteralPath $agentModules -PathType Container) {
    Copy-Item -LiteralPath $agentModules -Destination $web -Recurse
}
Copy-Item -LiteralPath $nodeExe -Destination (Join-Path $payload 'node.exe') -Force
Copy-Item -LiteralPath (Join-Path $nodeDir 'LICENSE') -Destination (Join-Path $payload 'NODE-LICENSE.txt') -Force

if ($Action -eq 'Prepare') { return }

$cargoBin = Join-Path $env:USERPROFILE '.cargo/bin'
$previousPath = $env:PATH
$previousRoot = $env:POE2_WEB_DESKTOP_DEV_ROOT
$env:PATH = "$nodeDir;$cargoBin;$previousPath"
Push-Location -LiteralPath $desktop
try {
    if (!(Get-Command cargo -ErrorAction SilentlyContinue)) {
        throw 'Install the stable x86_64-pc-windows-msvc Rust toolchain before building.'
    }

    $npm = Join-Path $nodeDir 'node_modules/npm/bin/npm-cli.js'
    & $nodeExe $npm ci --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }

    $cli = Join-Path $desktop 'node_modules/@tauri-apps/cli/tauri.js'
    if ($Action -eq 'Dev') {
        $env:POE2_WEB_DESKTOP_DEV_ROOT = $repo
        & $nodeExe $cli dev
        if ($LASTEXITCODE -ne 0) { throw 'tauri dev failed.' }
        return
    }

    $target = 'x86_64-pc-windows-msvc'
    & $nodeExe $cli build --ci --target $target -- --locked
    if ($LASTEXITCODE -ne 0) { throw 'tauri build failed.' }

    $release = Join-Path $tauri "target/$target/release"
    $out = Join-Path $desktop 'out'
    $version = (Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $tauri 'tauri.conf.json') | ConvertFrom-Json).version
    $installers = @(Get-ChildItem -LiteralPath (Join-Path $release 'bundle/nsis') -Filter "*_${version}_x64-setup.exe" -File)
    if ($installers.Count -eq 0) { throw 'Tauri did not emit an NSIS installer.' }
    # Each build gets its own directory so a running portable copy keeps its payload.
    $buildName = 'build-{0}-{1}' -f (Get-Date -Format 'yyyyMMdd-HHmmss'), ([guid]::NewGuid().ToString('N').Substring(0, 8))
    $staging = Join-Path $out ".$buildName.tmp"
    $portable = Join-Path $staging 'poe2-web-desktop-portable'
    try {
        New-Item -ItemType Directory -Path $portable -Force | Out-Null
        Copy-Item -LiteralPath (Join-Path $release 'poe2-web-desktop.exe') -Destination $portable
        Copy-Item -LiteralPath $payload -Destination $portable -Recurse
        $installers | Copy-Item -Destination $staging
        $portableZip = Join-Path $staging "poe2-web-desktop-$version-x64-portable.zip"
        Compress-Archive -LiteralPath $portable -DestinationPath $portableZip -CompressionLevel Optimal
        Rename-Item -LiteralPath $staging -NewName $buildName
    } finally {
        Remove-StagingDirectory $staging
    }
    Write-Host "Windows build ready: $(Join-Path $out $buildName)"
} finally {
    Pop-Location
    $env:PATH = $previousPath
    $env:POE2_WEB_DESKTOP_DEV_ROOT = $previousRoot
}
