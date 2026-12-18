#requires -Version 5.1
param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$apiDir = Join-Path $root 'API\src\Jaman.Api'
$webDir = Join-Path $root 'jaman\guest-web'
$sdk = Join-Path $env:TEMP 'jaman-sdk'
if (Test-Path "$sdk\dotnet.exe") {
    $env:DOTNET_ROOT = $sdk
    $env:DOTNET_CLI_HOME = Join-Path $env:TEMP 'jaman-cli'
    $env:PATH = "$sdk;$env:PATH"
}
$dotnet = (Get-Command dotnet.exe).Source
$node = (Get-Command node.exe).Source
if ([version](& $node -p 'process.versions.node') -lt [version]'22.13.0') {
    $cached = Get-ChildItem "$env:LOCALAPPDATA\npm-cache\_npx\*\node_modules\node\bin\node.exe" -ErrorAction SilentlyContinue |
        Where-Object { $_.VersionInfo.FileMajorPart -ge 22 } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if (!$cached) { throw 'Node 22.13 or later is required.' }
    $node = $cached.FullName
}
Push-Location $root
try {
    & $dotnet build $apiDir --no-restore -c Debug --verbosity quiet
    if ($LASTEXITCODE) { throw 'Build failed.' }
} finally { Pop-Location }

function New-JamanProcessInfo($exe,$arguments,$dir) {
    $info = [Diagnostics.ProcessStartInfo]::new($exe,$arguments)
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.WorkingDirectory = $dir
    return $info
}
function Wait-JamanLocalUrl($proc,$url) {
    for ($i=0; $i -lt 50; $i++) {
        if ($proc.HasExited) { throw "Local process exited. Check the port and dependencies for $url" }
        try {
            $res = Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 5
            if ($res.StatusCode -eq 200) { return }
        } catch { Start-Sleep -Milliseconds 400 }
    }
    throw "Timeout waiting for $url"
}
foreach ($port in 3400,4400) {
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,$port)
    try { $listener.Start() } finally { $listener.Stop() }
}
$site = 'http://127.0.0.1:3400'
$api = 'http://127.0.0.1:4400'
$next = Join-Path $root 'node_modules\next\dist\bin\next'
$front = New-JamanProcessInfo $node ('"'+$next+'" dev --webpack -H 127.0.0.1 -p 3400') $webDir
$front.EnvironmentVariables['NEXT_PUBLIC_JAMAN_API'] = $api
$front.EnvironmentVariables['NEXT_PUBLIC_JAMAN_FIXTURES'] = '1'
$front.EnvironmentVariables['NEXT_TELEMETRY_DISABLED'] = '1'
$work = Join-Path $env:TEMP ('jaman-local-sms-'+[Guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $work
$backend = New-JamanProcessInfo $dotnet ('"'+$apiDir+'\bin\Debug\net10.0\Jaman.Api.dll"') $work
$config = @{
    ASPNETCORE_ENVIRONMENT='Development'; DOTNET_ENVIRONMENT='Development'; ASPNETCORE_URLS=$api
    LocalDemo='true'; SqlDemo='false'; JamanPanelConfig='false'; ConnectionStrings__Jaman='unused'
    Otp__Provider='Kavenegar'; Otp__Template='jamanVerificationSms'; Otp__TestMode='false'; Otp__LocalDelivery='true'
}
foreach ($name in $config.Keys) { $backend.EnvironmentVariables[$name] = $config[$name] }
$webProcess = $apiProcess = $secret = $null
try {
    if ($CheckOnly) {
        $phone = '09120000000'
        $backend.EnvironmentVariables['Otp__ApiKey'] = 'offline-check'
    } else {
        $phone = (Read-Host 'Your mobile number (09xxxxxxxxx)').Trim()
        if ($phone -notmatch '^09[0-9]{9}$') { throw 'Use 11 English digits starting with 09.' }
        $secret = Read-Host 'Kavenegar API key (hidden)' -AsSecureString
        $backend.EnvironmentVariables['Otp__ApiKey'] = [Net.NetworkCredential]::new('', $secret).Password.Trim()
        if ($backend.EnvironmentVariables['Otp__ApiKey'] -notmatch '^[A-Za-z0-9_-]+$') { throw 'Invalid key format.' }
    }
    $backend.EnvironmentVariables['Otp__LocalRecipient'] = $phone
    $apiProcess = [Diagnostics.Process]::Start($backend)
    $backend.EnvironmentVariables.Remove('Otp__ApiKey')
    Wait-JamanLocalUrl $apiProcess "$api/api/v1/mode"
    $webProcess = [Diagnostics.Process]::Start($front)
    Wait-JamanLocalUrl $webProcess "$site/auth/login"
    if ($CheckOnly) {
        try {
            $null = Invoke-WebRequest "$api/api/v1/auth/otp/verify" -UseBasicParsing -Method Post -Headers @{Origin=$site} -ContentType 'application/json' -Body '{"phone":"09121111111","challenge":"00000000-0000-0000-0000-000000000000","code":"000000"}'
            throw 'Unexpected success'
        } catch { if ([int]$_.Exception.Response.StatusCode -ne 403) { throw } }
        Write-Host 'PASS local login page and recipient restriction. No SMS requested.'
    } else {
        Write-Host "Open $site/auth/login in your browser. SMS requests may incur charges." -ForegroundColor Green
        $null = Read-Host 'Press Enter to stop both local processes'
    }
} finally {
    if ($secret) { $secret.Dispose() }
    if ($webProcess -and !$webProcess.HasExited) {
        & taskkill.exe /PID $webProcess.Id /T /F | Out-Null
    }
    if ($apiProcess -and !$apiProcess.HasExited) { $apiProcess.Kill() }
    $backend.EnvironmentVariables.Remove('Otp__ApiKey')
    if (Test-Path "$work\jaman-demo-v3.db") {
        $apiProcess.WaitForExit()
        foreach ($file in 'jaman-demo-v3.db','jaman-demo-v3.db-wal','jaman-demo-v3.db-shm') {
            $path = Join-Path $work $file
            if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path }
        }
    }
}
