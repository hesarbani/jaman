# Read-only inventory for Windows PowerShell 5.1. Only report Jaman bindings.
function Get-JamanBindings {
    param([object[]]$Sites)
    foreach ($site in $Sites) {
        $others = @($Sites | Where-Object { $_.Name -ne $site.Name })
        $bindings = @($site.bindings.Collection)
        $matchesForSite = @($bindings | Where-Object {
            $_.protocol -in 'http','https' -and
            $_.bindingInformation -match ':(?:[a-z0-9-]+\.)*jaman\.ir$'
        })
        if (!$matchesForSite.Count) { continue }
        $path = [Environment]::ExpandEnvironmentVariables($site.physicalPath).TrimEnd('\')
        $sharedPath = @($others | Where-Object {
            [Environment]::ExpandEnvironmentVariables($_.physicalPath).TrimEnd('\') -eq $path
        }).Count -gt 0
        $sharedPool = @($others | Where-Object {
            $_.applicationPool -eq $site.applicationPool
        }).Count -gt 0
        $mixed = $bindings.Count -ne $matchesForSite.Count
        foreach ($binding in $matchesForSite) {
            $parts = $binding.bindingInformation.Split(':')
            [pscustomobject]@{
                Domain = $parts[-1]
                Protocol = $binding.protocol
                Port = $parts[-2]
                State = $site.state
                Site = if ($mixed) { '[mixed bindings]' } else { $site.name }
                Root = if ($mixed -or $sharedPath) { '[shared or mixed]' } else { $path }
                Pool = if ($mixed -or $sharedPool) { '[shared or mixed]' } else { $site.applicationPool }
                OtherBindings = $mixed
                SameRootAsAnotherSite = $sharedPath
                SamePoolAsAnotherSite = $sharedPool
            }
        }
    }
}
$os = Get-CimInstance -ClassName Win32_OperatingSystem -ErrorAction Stop
$system = Get-CimInstance -ClassName Win32_ComputerSystem -ErrorAction Stop
$drive = Get-CimInstance -ClassName Win32_LogicalDisk -Filter "DeviceID='$env:SystemDrive'" -ErrorAction Stop
$iis = Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Microsoft\InetStp' -ErrorAction SilentlyContinue
$runtime = Join-Path $env:ProgramFiles 'dotnet\shared\Microsoft.AspNetCore.App'
$versions = Get-ChildItem -LiteralPath $runtime -Directory -ErrorAction SilentlyContinue
$node = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
$sql = Get-Service -Name 'MSSQLSERVER','MSSQL$*' -ErrorAction SilentlyContinue
$sqlBuilds = @(
    foreach ($service in $sql) {
        $serviceKey = "HKLM:\SYSTEM\CurrentControlSet\Services\$($service.Name)"
        $command = (Get-ItemProperty -LiteralPath $serviceKey -ErrorAction SilentlyContinue).ImagePath
        $version = 'unknown'
        if ($command -match '^\s*"?([A-Za-z]:\\[^"]*?\\sqlservr\.exe)(?:"|\s|$)') {
            $binary = Get-Item -LiteralPath $Matches[1] -ErrorAction SilentlyContinue
            if ($binary.VersionInfo.ProductVersion) { $version = $binary.VersionInfo.ProductVersion }
        }
        "$version ($($service.Status))"
    }
)
$ports = @()
if (Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue) {
    $ports = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
        Where-Object { $_.LocalPort -in 80,443,3000,3001,3002,4000 } |
        Select-Object -ExpandProperty LocalPort -Unique)
}
[PSCustomObject]@{
    OS = $os.Caption
    OSVersion = $os.Version
    Architecture = $os.OSArchitecture
    LogicalProcessors = $system.NumberOfLogicalProcessors
    RAMGB = [math]::Round($system.TotalPhysicalMemory / 1GB, 1)
    FreeRAMGB = [math]::Round($os.FreePhysicalMemory / 1MB, 1)
    FreeSystemDiskGB = [math]::Round($drive.FreeSpace / 1GB, 1)
    HypervisorPresent = $system.HypervisorPresent
    IIS = $iis.VersionString
    AspNetCoreModuleV2 = Test-Path -LiteralPath (Join-Path $env:ProgramFiles 'IIS\Asp.Net Core Module\V2\aspnetcorev2.dll')
    AspNetCoreRuntimes = ($versions.Name -join ', ')
    NodeVersionOnPath = $node.FileVersionInfo.ProductVersion
    RunningSqlInstances = @($sql | Where-Object { $_.Status -eq 'Running' }).Count
    SqlEngineBuilds = if ($sqlBuilds.Count) { $sqlBuilds -join ', ' } else { 'No local SQL service detected' }
    ObservedListeningPorts = ($ports -join ', ')
} | Format-List

try {
    Import-Module WebAdministration -ErrorAction Stop
    $sites = @(Get-Website -ErrorAction Stop)
    $rows = @(Get-JamanBindings -Sites $sites)
    if ($rows.Count) { $rows | Format-List }
    else { 'No explicit jaman.ir or subdomain bindings found.' }
    $modules = @(Get-WebGlobalModule -ErrorAction Stop | Select-Object -ExpandProperty Name)
    $proxy = try {
        (Get-WebConfigurationProperty -PSPath 'MACHINE/WEBROOT/APPHOST' -Filter 'system.webServer/proxy' -Name 'enabled' -ErrorAction Stop).Value
    } catch { 'Unknown' }
    [pscustomobject]@{
        Rewrite = $modules -contains 'RewriteModule'
        ARR = $modules -contains 'ApplicationRequestRouting'
        ProxyEnabled = $proxy
        JamanServices = (Get-Service -Name '*jaman*' -ErrorAction SilentlyContinue |
            ForEach-Object { "$($_.Name) ($($_.Status))" }) -join ', '
    } | Format-List
} catch {
    Write-Warning 'IIS inventory incomplete. Check WebAdministration and use elevated Windows PowerShell 5.1.'
}
