# Uses a unique LocalDB database with synthetic rows only.
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $env:ASPNETCORE_ENVIRONMENT = 'Development'
    $database = 'JamanUpgrade_' + [guid]::NewGuid().ToString('N')
    $connection = "Server=(localdb)\MSSQLLocalDB;Database=$database;Integrated Security=True;TrustServerCertificate=True"
    Write-Output "Testing $database"
    dotnet ef database update BookingIntegrity --project src/Jaman.Infrastructure --startup-project src/Jaman.Api --no-build --connection $connection
    if ($LASTEXITCODE) {throw 'Cannot migrate to previous schema'}
    $file = Join-Path ([System.IO.Path]::GetTempPath()) "$database.sql"
    dotnet ef migrations script --idempotent --project src/Jaman.Infrastructure --startup-project src/Jaman.Api --no-build -o $file
    if ($LASTEXITCODE) {throw 'Cannot generate migration script'}
    $cn = [System.Data.SqlClient.SqlConnection]::new($connection)
    try {
        $cn.Open()
        $cmd=$cn.CreateCommand()
        $cmd.CommandText=@'
DECLARE @stay uniqueidentifier=NEWID(), @booking uniqueidentifier=NEWID();
INSERT Stays(Id,Owner,Title,City,Kind,Description,Capacity,RateIrr,Picture,Status,Reason,Version)
VALUES(@stay,'legacy-host','test','city','home','description',2,100,0,'published','',NEWID());
INSERT Bookings(Id,Guest,StayId,Title,Arrival,Departure,Guests,TotalIrr,CreatedUtc,Status,Reason)
VALUES(@booking,'legacy-guest',@stay,'test','20300101','20300103',1,201,SYSUTCDATETIME(),'confirmed','');
INSERT Nights(StayId,Night,ReservationId) VALUES(@stay,'20300101',@booking),(@stay,'20300102',@booking);
INSERT Tickets(Id,Sender,Message,Reply,CreatedUtc) VALUES(NEWID(),'legacy-sender','test','',SYSUTCDATETIME());
'@
        [void]$cmd.ExecuteNonQuery()
        $sql=Get-Content -Raw -Encoding utf8 -LiteralPath $file
        foreach ($pass in 1,2) {
            foreach ($batch in ($sql -split '(?m)^GO\s*$')) {
                if(!$batch.Trim()){continue}
                $cmd.CommandText=$batch
                [void]$cmd.ExecuteNonQuery()
            }
        }
        $cmd.CommandText=@'
IF (SELECT COUNT(*) FROM Users) <> 3 OR (SELECT COUNT(*) FROM Nights) <> 2
   OR (SELECT COUNT(*) FROM BookingCharges) <> 2 OR (SELECT SUM(RateIrr) FROM BookingCharges) <> 201
   OR EXISTS(SELECT 1 FROM sys.foreign_keys WHERE is_disabled=1 OR is_not_trusted=1)
    THROW 50101, 'Migration lost data or constraints.', 1;
'@
        [void]$cmd.ExecuteNonQuery()
        $cmd.CommandText=Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'schema.sql')
        $cmd.ExecuteScalar()
        Write-Output 'PASS populated legacy schema, reapplication, account backfill, price allocation and occupancy'
    } finally { $cn.Dispose() }
} finally { Pop-Location }
