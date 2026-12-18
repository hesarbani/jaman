USE [Jaman];
GO
SET XACT_ABORT ON;
IF DB_NAME() <> N'Jaman' OR NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory WHERE MigrationId=N'20261215171337_BlogPublishing')
    THROW 51000, 'Expected Jaman with BlogPublishing already installed.', 1;
BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261218070047_HostPanelLogin'
)
BEGIN
    ALTER TABLE [HostEnrollments] ADD [PanelPasswordHash] varchar(64) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261218070047_HostPanelLogin'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261218070047_HostPanelLogin', N'10.0.8');
END;

COMMIT;
GO
