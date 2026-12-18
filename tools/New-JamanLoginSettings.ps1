#requires -RunAsAdministrator
#requires -Version 5.1
param([string]$PoolName = 'api.jaman.ir')
$ErrorActionPreference = 'Stop'
if (-not [Environment]::Is64BitProcess) { throw 'Use 64-bit Windows PowerShell.' }
$dir = Join-Path $env:ProgramFiles 'JamanLogin'
if (Test-Path -LiteralPath $dir) { throw 'JamanLogin already exists. No settings have been changed.' }
$pool = ([Security.Principal.NTAccount]::new("IIS APPPOOL\$PoolName")).Translate([Security.Principal.SecurityIdentifier])
function New-JamanRandomBytes([int]$Size) {
    $buffer = [byte[]]::new($Size)
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($buffer); return ,$buffer } finally { $rng.Dispose() }
}
function Read-JamanPrivateValue([string]$Label) {
    $secure = Read-Host $Label -AsSecureString
    try { return [Net.NetworkCredential]::new('', $secure).Password } finally { $secure.Dispose() }
}
function New-JamanPanelHash {
    $password = Read-JamanPrivateValue 'Panel password (12-128 characters)'
    if ($password.Length -lt 12 -or $password.Length -gt 128 -or [string]::IsNullOrWhiteSpace($password)) { throw 'Invalid password length.' }
    if ($password -cne (Read-JamanPrivateValue 'Repeat password')) { throw 'Passwords differ.' }
    $salt = New-JamanRandomBytes 16
    $pbkdf = [Security.Cryptography.Rfc2898DeriveBytes]::new($password,$salt,600000,[Security.Cryptography.HashAlgorithmName]::SHA256)
    try { return [Convert]::ToBase64String([byte[]]($salt + $pbkdf.GetBytes(32))) } finally { $pbkdf.Dispose() }
}
$key = Read-JamanPrivateValue 'Kavenegar API key'
if ($key -cnotmatch '^[A-Za-z0-9_-]+$') { throw 'Invalid API key format.' }
$accounts = @()
$users = @{}
$role = 'admin'
do {
    $id = 'panel_' + [Guid]::NewGuid().ToString('N')
    $display = (Read-Host "$role display name").Trim()
    $phone = (Read-Host "$role mobile (09xxxxxxxxx)").Trim()
    if (!$display -or $display.Length -gt 60 -or $phone -notmatch '^09[0-9]{9}$') { throw 'Invalid name or mobile.' }
    if ($accounts | Where-Object { $_.Role -eq $role -and $users[$_.Id].Phone -eq $phone }) { throw 'Duplicate mobile.' }
    $users[$id] = @{ Phone=$phone; PasswordHash=(New-JamanPanelHash) }
    $accounts += @{ Id=$id; Name=$display; Role=$role }
    $role = 'host'
} while ((Read-Host 'Add a host account? (y/N)') -eq 'y')
$admin = $accounts[0].Id
$settings = @{
    Accounts=$accounts
    PanelLogin=@{ Enabled=$true; Users=$users }
    Management=@{ SuperAdmins=@($admin); HostModerators=@($admin); AccountModerators=@($admin); AdminModerators=@($admin) }
    HostVerification=@{ HashKey=[Convert]::ToBase64String((New-JamanRandomBytes 32)) }
    Otp=@{ Provider='Kavenegar'; Template='jamanVerificationSms'; ApiKey=$key; HashKey=[Convert]::ToBase64String((New-JamanRandomBytes 32)) }
}
$acl = [Security.AccessControl.DirectorySecurity]::new()
$acl.SetAccessRuleProtection($true,$false)
foreach ($sid in 'S-1-5-18','S-1-5-32-544') {
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
        [Security.Principal.SecurityIdentifier]::new($sid),'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
}
$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($pool,'ReadAndExecute','ContainerInherit,ObjectInherit','None','Allow'))
$null = New-Item -ItemType Directory -Path $dir
Set-Acl -LiteralPath $dir -AclObject $acl
$path = Join-Path $dir 'settings.json'
[IO.File]::WriteAllText($path, ($settings | ConvertTo-Json -Depth 7), [Text.UTF8Encoding]::new($false))
Write-Host "Prepared $path. IIS and SQL unchanged. No SMS sent."
