# Windows PowerShell 5.1. Run on the IIS server after copying the API release.
[CmdletBinding()]
param([switch]$Restart, [switch]$SelfTest)
$ErrorActionPreference = 'Stop'

function Get-JamanFailure([string]$Message) {
    # Never echo event text: exceptions may contain credentials, tokens or user data.
    $codes = @()
    if ($Message -match 'certificate chain was issued|0x80090325|-2146893019') { $codes += 'SQL_CERTIFICATE' }
    if ($Message -match '(?i)permission was denied|permission denied|Error Number:\s*229\b') { $codes += 'SQL_GRANT' }
    if ($Message -match 'Login failed for user|Error Number:\s*18456\b') { $codes += 'SQL_LOGIN' }
    if ($Message -match 'Cannot open database|Error Number:\s*4060\b') { $codes += 'SQL_DATABASE' }
    if ($Message -match 'Invalid (object|column) name|Error Number:\s*(207|208)\b') { $codes += 'SQL_SCHEMA' }
    if ($Message -match "Invalid (object|column) name\s+'([A-Za-z_][A-Za-z0-9_]{0,127}(?:\.[A-Za-z_][A-Za-z0-9_]{0,127})?)'") {
        $codes += ('SQL_' + $Matches[1].ToUpperInvariant() + '=' + $Matches[2])
    }
    if ($Message -match 'Error Number:\s*(-?\d+)') { $codes += ('SQL_NUMBER=' + $Matches[1]) }
    if ($Message -match 'server ''lpc:localhost''|Shared Memory Provider') { $codes += 'SHARED_MEMORY' }
    if ($Message -match 'on server ''localhost''') { $codes += 'PLAIN_LOCALHOST' }
    if ($Message -match 'settings\.json.*not found') { $codes += 'SETTINGS_MISSING' }
    if ($Message -match 'UnauthorizedAccessException|Access is denied') { $codes += 'ACCESS_DENIED' }
    if ($Message -match 'Existing panel identity does not match') { $codes += 'PANEL_IDENTITY_MISMATCH' }
    if ($Message -match 'Database contains local demonstration accounts') { $codes += 'DEMO_ACCOUNTS' }
    if ($Message -match 'Invalid or duplicate account|Duplicate panel account|Check PanelLogin') { $codes += 'PANEL_SETTINGS' }
    if ($Message -match 'Unhandled exception\.\s+([\w.]+Exception)') { $codes += $Matches[1] }
    if ($Message -match 'at (AccountSetup|ProductionSettings|PanelLogin|Access|SmsService|Program)\.') { $codes += $Matches[1] }
    if (!$codes.Count) { return 'OTHER_STARTUP_EVENT' }
    return ($codes -join ' ')
}

function Get-JamanNewEvents($Events, $Boundary, $Root, $SiteId) {
    $escaped = [regex]::Escape($Root.TrimEnd('\'))
    $Events | Where-Object {
        $_.RecordId -gt $Boundary -and
        ($_.Message -match ("/LM/W3SVC/" + $SiteId + "/ROOT(?![\w/])") -or
         $_.Message -match ($escaped + '(?=\\|''|"|\s|$)'))
    }
}

function Compare-JamanPackage($Root, $Version) {
    if ($Version -notmatch '^\d+\.\d+\.\d+$') { return 'UNKNOWN_VERSION' }
    # The final release preserves the originally deployed assembly and its build number.
    $package = if ($Version -eq '1.0.13') { '1.0.0-final' } else { $Version }
    $file = Join-Path (Split-Path $PSScriptRoot) "artifacts\Jaman-API-IIS-v$package.zip"
    if (!(Test-Path -LiteralPath $file)) { return 'ZIP_NOT_FOUND' }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead($file)
    try {
        $diff = foreach ($part in 'Jaman.Api.dll','Jaman.Domain.dll','Jaman.Application.dll','Jaman.Infrastructure.dll','web.config','appsettings.Production.json') {
            $path = Join-Path $Root $part
            if (!(Test-Path -LiteralPath $path) -or !$zip.GetEntry($part)) { $part; continue }
            $stream = $zip.GetEntry($part).Open()
            try { $expected = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
            finally { $stream.Dispose() }
            if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $expected) { $part }
        }
        if ($diff) { return ('DIFF ' + ($diff -join ', ')) }
        return 'MATCH'
    } finally { $zip.Dispose() }
}

if ($SelfTest) {
    $events = @(
        [pscustomobject]@{RecordId=1;Message="C:\inetpub\api.jaman.ir\ SSL Provider 0x80090325"}
        [pscustomobject]@{RecordId=2;Message="C:\inetpub\api.jaman.ir.other\ error"}
        [pscustomobject]@{RecordId=3;Message="Application '/LM/W3SVC/37/ROOT' permission was denied. Error Number:229, password=private"}
        [pscustomobject]@{RecordId=4;Message="C:\inetpub\api.jaman.ir\ on server 'lpc:localhost'. Invalid object name 'dbo.SmsSettings'"}
    )
    $found = @(Get-JamanNewEvents $events 1 'C:\inetpub\api.jaman.ir' 37)
    if ($found.Count -ne 2 -or (Get-JamanFailure $found[0].Message) -ne 'SQL_GRANT SQL_NUMBER=229' -or
        (Get-JamanFailure $found[1].Message) -ne 'SQL_SCHEMA SQL_OBJECT=dbo.SmsSettings SHARED_MEMORY' -or
        (Get-JamanFailure $events[0].Message) -ne 'SQL_CERTIFICATE') { throw 'Self-test failed' }
    Write-Output 'PASS stale events, site isolation, SQL classification and secret filtering'
    return
}

function Get-JamanHttpStatus([string]$Path) {
    $req = [Net.HttpWebRequest]::Create("http://192.168.100.100:1725$Path")
    $req.Proxy = $null
    $req.AllowAutoRedirect = $false
    $req.Timeout = 45000
    $response = $null
    try {
        $response = $req.GetResponse()
        if ($Path -eq '/') {
            $reader = [IO.StreamReader]::new($response.GetResponseStream())
            try { $body = $reader.ReadToEnd() } finally { $reader.Dispose() }
            try { $info = $body | ConvertFrom-Json } catch { return 'NON_JSON' }
            if ($info.status -ne 'full' -or $info.version -notmatch '^\d+\.\d+\.\d+$') { return 'NOT_FULL' }
            $script:RunningVersion = $info.version
        }
        return [int]$response.StatusCode
    } catch [Net.WebException] {
        $response = $_.Exception.Response
        if ($response) { return [int]$response.StatusCode }
        return $_.Exception.Status.ToString()
    } finally { if ($response) { $response.Dispose() } }
}

Import-Module WebAdministration
$name = 'api.jaman.ir'
$sites = @(Get-Website)
$site = $sites | Where-Object { $_.Name -eq $name }
if (!$site -or $site.applicationPool -ne $name) { throw 'Check api.jaman.ir site and dedicated pool name.' }
$root = [Environment]::ExpandEnvironmentVariables($site.physicalPath)
if (!(Get-NetIPAddress -IPAddress '192.168.100.100' -ErrorAction SilentlyContinue)) { throw 'Run this on the Jaman IIS server.' }
$version = (Get-Item -LiteralPath (Join-Path $root 'Jaman.Api.dll')).VersionInfo.ProductVersion.Split('+')[0]
[xml]$web = Get-Content -LiteralPath (Join-Path $root 'web.config') -Raw
$local = $web.SelectSingleNode("//environmentVariable[@name='JamanLocalSql' and @value='true']")
$settings = Test-Path -LiteralPath (Join-Path $env:ProgramFiles 'JamanLogin\settings.json')
Write-Output "Disk=$version LocalSql=$([bool]$local) SettingsPresent=$settings"
if ($settings) {
    try {
        $login = Get-Content -LiteralPath (Join-Path $env:ProgramFiles 'JamanLogin\settings.json') -Raw -Encoding UTF8 | ConvertFrom-Json
        $provider = $login.Otp.Provider -eq 'Kavenegar'
        $keyPresent = ![string]::IsNullOrWhiteSpace($login.Otp.ApiKey)
        $template = ![string]::IsNullOrWhiteSpace($login.Otp.Template)
        Write-Output "Kavenegar=$provider KeyPresent=$keyPresent TemplatePresent=$template"
    } catch { Write-Output 'SETTINGS_UNREADABLE_OR_INVALID_JSON' }
    finally { $login = $null }
}
Write-Output ("Package=" + (Compare-JamanPackage $root $version))
$boundary = (Get-WinEvent -LogName Application -MaxEvents 1).RecordId
$start = (Get-Date).AddSeconds(-2)
if ($Restart) {
    if (@($sites | Where-Object { $_.applicationPool -eq $name }).Count -ne 1 -or
        @(Get-WebApplication | Where-Object { $_.applicationPool -eq $name }).Count -gt 0) {
        throw 'Shared pool detected. No restart performed.'
    }
    if ((Get-WebAppPoolState -Name $name).Value -ne 'Started') { throw 'API pool is not running.' }
    Restart-WebAppPool -Name $name
    Start-Sleep -Seconds 3
}
$script:RunningVersion = ''
$status = Get-JamanHttpStatus '/'
$ready = 'not_checked'
if ($status -eq 200) { $ready = Get-JamanHttpStatus '/api/v1/health/ready' }
Write-Output "HTTP=$status Running=$script:RunningVersion Ready=$ready"
if ($status -eq 200 -and $ready -eq 200 -and $script:RunningVersion -eq $version) {
    Write-Output 'PASS API and database ready'
    return
}
Start-Sleep -Seconds 3
$events = Get-WinEvent -FilterHashtable @{LogName='Application';StartTime=$start;Level=1,2,3} -ErrorAction SilentlyContinue
$recent = @(Get-JamanNewEvents $events $boundary $root $site.id | Select-Object -First 6)
if (!$recent.Count) { Write-Output 'NO_NEW_API_EVENT' }
foreach ($event in $recent) {
    Write-Output ("{0:s} Event={1} {2}" -f $event.TimeCreated,$event.Id,(Get-JamanFailure $event.Message))
}
exit 1
