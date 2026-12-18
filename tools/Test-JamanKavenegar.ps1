#requires -Version 5.1
# Standalone delivery check. No server, database, or Jaman session is involved.
[CmdletBinding(SupportsShouldProcess)]
param()
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Net.Http
$phone = (Read-Host 'Your own mobile number (09xxxxxxxxx)').Trim()
if ($phone -cnotmatch '^09[0-9]{9}$') { throw 'Enter 11 English digits starting with 09.' }
if (-not $PSCmdlet.ShouldProcess($phone, 'Send one real SMS using jamanVerificationSms')) { return }
if ((Read-Host 'One real SMS may be charged. Type SEND to continue') -cne 'SEND') { return }

$handler = [Net.Http.HttpClientHandler]::new()
$handler.AllowAutoRedirect = $false
$handler.UseCookies = $false
$client = [Net.Http.HttpClient]::new($handler)
$client.Timeout = [TimeSpan]::FromSeconds(12)
$client.MaxResponseContentBufferSize = 8192
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$secret = Read-Host 'Kavenegar API key (hidden)' -AsSecureString
try {
    $key = [Net.NetworkCredential]::new('', $secret).Password.Trim()
    if ($key -cnotmatch '^[A-Za-z0-9_-]+$') { Write-Warning 'Invalid API key format.'; return }
    $bytes = [byte[]]::new(4)
    do {
        $rng.GetBytes($bytes)
        $value = [BitConverter]::ToUInt32($bytes, 0)
    } while ($value -ge 4294000000)
    $code = ($value % 1000000).ToString('D6',[Globalization.CultureInfo]::InvariantCulture)
    $fields = [Collections.Generic.Dictionary[string,string]]::new()
    $fields.Add('receptor',$phone)
    $fields.Add('template','jamanVerificationSms')
    $fields.Add('token',$code)
    $fields.Add('type','sms')
    $form = [Net.Http.FormUrlEncodedContent]::new($fields)
    $timer = [Diagnostics.Stopwatch]::StartNew()
    $response = $client.PostAsync("https://api.kavenegar.com/v1/$key/verify/lookup.json",$form).GetAwaiter().GetResult()
    $http = [int]$response.StatusCode
    $result = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult() | ConvertFrom-Json
    $status = [int]$result.return.status
    if (!$response.IsSuccessStatusCode -or $status -ne 200 -or !$result.entries) {
        Write-Warning "Request rejected. HTTP $http, Kavenegar status $status."
        return
    }
    Write-Host 'Request accepted. Check your phone.'
    $answer = Read-Host 'SMS code (6 English digits, 120 seconds)' -AsSecureString
    if ($timer.Elapsed.TotalSeconds -ge 120) { Write-Warning 'Code expired.' }
    elseif ([Net.NetworkCredential]::new('', $answer).Password -ceq $code) {
        Write-Host 'PASS: SMS received and code matched.' -ForegroundColor Green
    } else { Write-Warning 'Code did not match.' }
} catch {
    # Provider URLs contain the key. Never print the exception, URL or response body.
    Write-Warning 'Could not confirm delivery. Check the provider panel before retrying.'
} finally {
    if ($answer) { $answer.Dispose() }
    if ($response) { $response.Dispose() }
    if ($form) { $form.Dispose() }
    $secret.Dispose()
    $client.Dispose()
    $rng.Dispose()
    $key = $code = $fields = $result = $null
}
