[CmdletBinding()]
param(
    [ValidateSet('Prepare', 'Dev', 'Build')]
    [string]$Action = 'Build',
    [string]$OfflinePobDirectory,
    [string]$WindowsCertificateThumbprint = $env:POE2_WINDOWS_CERT_THUMBPRINT,
    [string]$WindowsTimestampUrl = 'http://timestamp.digicert.com'
)

$ErrorActionPreference = 'Stop'
$desktop = $PSScriptRoot
$repo = Split-Path $desktop -Parent
$tauri = Join-Path $desktop 'src-tauri'
$toolsDir = Join-Path $desktop '.tools'
$payload = Join-Path $tauri 'payload'
$offlinePob = Join-Path $payload 'offline-pob2'
$nodeVersion = '24.22.3'
$nodePackage = "node-v$nodeVersion-win-x64"
$nodeHash = 'e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f'
$nodeDir = Join-Path $toolsDir $nodePackage
$nodeExe = Join-Path $nodeDir 'node.exe'
$signingArguments = @()
$signingThumbprint = $WindowsCertificateThumbprint.Replace(' ', '').Trim()
if ($signingThumbprint) {
    if ($signingThumbprint -notmatch '^[A-Fa-f0-9]{40}$') { throw 'The Windows code-signing certificate thumbprint must contain 40 hexadecimal characters.' }
    $certificate = Get-Item -LiteralPath "Cert:\CurrentUser\My\$signingThumbprint" -ErrorAction Stop
    if (!$certificate.HasPrivateKey -or $certificate.NotAfter -le (Get-Date) -or $certificate.NotBefore -gt (Get-Date) -or
        !($certificate.EnhancedKeyUsageList.ObjectId.Value -contains '1.3.6.1.5.5.7.3.3')) {
        throw 'The selected Windows certificate must have a private key, be within its validity period and support code signing.'
    }
    if ($WindowsTimestampUrl -notmatch '^https?://') { throw 'The Windows timestamp URL must use HTTP or HTTPS.' }
    $signingConfiguration = @{ bundle = @{ windows = @{
        certificateThumbprint = $signingThumbprint
        digestAlgorithm = 'sha256'
        timestampUrl = $WindowsTimestampUrl
        tsp = $true
    } } } | ConvertTo-Json -Depth 5 -Compress
    $signingArguments = @('--config', $signingConfiguration)
}

function Test-WindowsBuildSignature([string]$File) {
    if (!$signingThumbprint) { return }
    $signature = Get-AuthenticodeSignature -LiteralPath $File
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Thumbprint -ne $signingThumbprint -or
        !$signature.TimeStamperCertificate) {
        throw "The Windows signature or timestamp failed verification: $File ($($signature.Status))"
    }
}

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
Remove-StagingDirectory $offlinePob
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
Copy-Item -LiteralPath (Join-Path $repo 'credits.json') -Destination $web
if (Test-Path -LiteralPath $appManifest -PathType Leaf) {
    Copy-Item -LiteralPath $appManifest -Destination $web
}
foreach ($directory in 'dist', 'assets', 'l10n', 'scripts', 'licenses') {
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
    & $nodeExe $cli build --ci --target $target @signingArguments -- --locked
    if ($LASTEXITCODE -ne 0) { throw 'tauri build failed.' }

    $release = Join-Path $tauri "target/$target/release"
    $out = Join-Path $desktop 'out'
    $version = (Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $tauri 'tauri.conf.json') | ConvertFrom-Json).version
    $installers = @(Get-ChildItem -LiteralPath (Join-Path $release 'bundle/nsis') -Filter "*_${version}_x64-setup.exe" -File)
    if ($installers.Count -eq 0) { throw 'Tauri did not emit an NSIS installer.' }
    Test-WindowsBuildSignature (Join-Path $release 'poe2-web-desktop.exe')
    foreach ($installer in $installers) { Test-WindowsBuildSignature $installer.FullName }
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
        if ($OfflinePobDirectory) {
            $pobRoot = (Resolve-Path -LiteralPath $OfflinePobDirectory).ProviderPath
            $pobBin = Join-Path $pobRoot 'bin'
            $pobEngine = Join-Path $pobRoot 'runtime/engine'
            $engineFiles = @('PoE2', 'Data', '.pobtools_poe2_version.json')
            $pobVersionLine = & (Join-Path $pobBin 'pob2.exe') --version
            if ($LASTEXITCODE -ne 0 -or $pobVersionLine -notmatch '^pob2\s+v?(\d+\.\d+\.\d+)\s+\(poe2\)') {
                throw 'The offline payload requires a working Windows pob4agents2 installation.'
            }
            $pobVersion = $Matches[1]
            $toolFiles = @(& $nodeExe --input-type=module -e "import { pobToolFiles } from '../pob-updater.mjs'; for (const file of pobToolFiles(process.argv[1])) console.log(file)" $pobVersion)
            if ($LASTEXITCODE -ne 0 -or !$toolFiles.Count) { throw 'Could not determine the offline tool files.' }
            $manifestXml = Get-Content -LiteralPath (Join-Path $pobEngine 'PoE2/manifest.xml') -Raw
            if ($manifestXml -notmatch '<Version\s+number="(\d+\.\d+\.\d+)"') {
                throw 'The offline PoB2 engine is missing its version manifest.'
            }
            $engineVersion = $Matches[1]
            foreach ($source in @($pobBin, $pobEngine)) {
                if ((Get-Item -LiteralPath $source).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint) -or
                    @(Get-ChildItem -LiteralPath $source -Recurse -Force -Attributes ReparsePoint).Count -gt 0) {
                    throw "The offline payload cannot include linked files: $source"
                }
            }
            $bundleBin = Join-Path $offlinePob 'bin'
            $bundleEngine = Join-Path $offlinePob 'engine'
            New-Item -ItemType Directory -Path $bundleBin,$bundleEngine -Force | Out-Null
            foreach ($file in $toolFiles) {
                Copy-Item -LiteralPath (Join-Path $pobBin $file) -Destination $bundleBin -Recurse
            }
            foreach ($file in $engineFiles) {
                Copy-Item -LiteralPath (Join-Path $pobEngine $file) -Destination $bundleEngine -Recurse
            }
            $licenseScript = @'
import { writeFile } from 'node:fs/promises';
import { smartFetch } from '../net-fetch.mjs';
import { fetchWithGithubFallback } from '../update-sources.mjs';

const [destination, version] = process.argv.slice(2);
const url = 'https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/v' + version + '/LICENSE.md';
const result = await fetchWithGithubFallback(smartFetch, url, { timeoutMs: 12000, retries: 0 });
if (!result.ok || !result.body.toString().includes('Path of Building Community')) {
  throw new Error('Could not retrieve the license for the bundled PoB2 engine.');
}
await writeFile(destination, result.body);
'@
            $licenseScript | & $nodeExe --input-type=module - (Join-Path $bundleEngine 'LICENSE.md') $engineVersion
            if ($LASTEXITCODE -ne 0) { throw 'Could not bundle PoB2 license information.' }
            @(
                "pob4agents2 $pobVersion (GPL-3.0-only)"
                "https://github.com/Path-of-Agents/pob4agents/tree/poe2-v$pobVersion/poe2"
                "https://github.com/Path-of-Agents/pob4agents/archive/refs/tags/poe2-v$pobVersion.zip"
            ) | Set-Content -LiteralPath (Join-Path $bundleBin 'SOURCE-CODE.txt') -Encoding utf8
            "https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/tree/v$engineVersion" |
                Set-Content -LiteralPath (Join-Path $bundleEngine 'SOURCE-CODE.txt') -Encoding utf8
            & $nodeExe $cli bundle --ci --bundles nsis --target $target @signingArguments
            if ($LASTEXITCODE -ne 0) { throw 'Offline NSIS bundling failed.' }
            foreach ($installer in $installers) { Test-WindowsBuildSignature $installer.FullName }
            $fullSetup = Join-Path $staging "poe2-web-desktop-$version-x64-full-setup.exe"
            Copy-Item -LiteralPath $installers[0].FullName -Destination $fullSetup
        }
        Rename-Item -LiteralPath $staging -NewName $buildName
    } finally {
        Remove-StagingDirectory $offlinePob
        Remove-StagingDirectory $staging
    }
    Write-Host "Windows build ready: $(Join-Path $out $buildName)"
} finally {
    Pop-Location
    $env:PATH = $previousPath
    $env:POE2_WEB_DESKTOP_DEV_ROOT = $previousRoot
}
