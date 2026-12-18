# Windows PowerShell 5.1. Read-only. No network, IIS or SQL commands.
[CmdletBinding()]
param([string]$IisRoot)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$artifacts = Join-Path (Split-Path $PSScriptRoot) 'artifacts'
$release = 'v1.0.0-final'
$sites = [ordered]@{API='api.jaman.ir'; Admin='admin.jaman.ir'; Host='host.jaman.ir'; Guest='Jaman.ir'}
$checks = @(Get-Content -LiteralPath (Join-Path $artifacts "Jaman-IIS-$release.sha256"))
if ($checks.Count -ne $sites.Count) { throw 'Expected four checksums.' }
$failed = @()
foreach ($role in $sites.Keys) {
    $file = "Jaman-$role-IIS-$release.zip"
    $path = Join-Path $artifacts $file
    $sha = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($checks -cnotcontains "$sha  $file") { throw "Checksum mismatch for $file" }
    $zip = [IO.Compression.ZipFile]::OpenRead($path)
    try {
        $required = if ($role -eq 'API') {
            'web.config','Jaman.Api.dll','Jaman.Api.runtimeconfig.json','appsettings.Production.json'
        } else {
            'web.config','server.js','.next/BUILD_ID','node_modules/next/package.json'
        }
        foreach ($part in $required) {
            if (!$zip.GetEntry($part)) { throw "$file does not contain $part" }
        }
        Write-Output "$role ZIP=OK SHA256=OK"
        if (!$IisRoot) { continue }
        $folder = Join-Path $IisRoot $sites[$role]
        if (!(Test-Path -LiteralPath $folder -PathType Container)) {
            Write-Output "$role IIS=SITE_DIRECTORY_MISSING"
            $failed += $role
            continue
        }
        $diff = 0
        $total = 0
        $hash = [Security.Cryptography.SHA256]::Create()
        try {
            foreach ($entry in $zip.Entries) {
                if (!$entry.Name) { continue }
                if ($entry.FullName -match '(^[\\/]|:|(^|[\\/])\.\.([\\/]|$))') { throw 'Unsafe ZIP path' }
                $total++
                $local = [IO.Path]::Combine($folder,$entry.FullName)
                if (![IO.File]::Exists($local) -or [IO.FileInfo]::new($local).Length -ne $entry.Length) {
                    $diff++
                    continue
                }
                $stream = $entry.Open()
                try { $expected = [Convert]::ToBase64String($hash.ComputeHash($stream)) }
                finally { $stream.Dispose() }
                $stream = [IO.File]::OpenRead($local)
                try { $actual = [Convert]::ToBase64String($hash.ComputeHash($stream)) }
                finally { $stream.Dispose() }
                if ($expected -cne $actual) { $diff++ }
            }
        } finally { $hash.Dispose() }
        if ($diff) {
            $failed += $role
            Write-Output "$role IIS=DIFF MissingOrChanged=$diff Total=$total"
        } else {
            Write-Output "$role IIS=MATCH Files=$total"
        }
    } finally { $zip.Dispose() }
}
if ($failed.Count) { throw "Package comparison failed for $($failed -join ', ')" }
