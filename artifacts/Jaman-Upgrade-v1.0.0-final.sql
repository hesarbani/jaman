-- Jaman 1.0.0 final. Cumulative upgrade from BlogPublishing through FooterContent.
-- Run in SSMS as dbo after backup. Uses the existing dedicated API principal.
USE [Jaman];
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME() <> N'Jaman' OR SCHEMA_NAME() <> N'dbo' OR @@TRANCOUNT <> 0
    THROW 51000, 'Use a fresh window in Jaman with default schema dbo.', 1;
IF OBJECT_ID(N'dbo.__EFMigrationsHistory', N'U') IS NULL
    THROW 51001, 'Missing migration history. Verify database and instance.', 1;
IF DATABASE_PRINCIPAL_ID(N'IIS APPPOOL\api.jaman.ir') IS NULL
    THROW 51002, 'The dedicated API database user is missing.', 1;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @lock int;
    EXEC @lock=sys.sp_getapplock @Resource=N'JamanSchemaUpgrade', @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=5000;
    IF @lock < 0 THROW 51003, 'Another upgrade is running.', 1;
    IF NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory WHERE MigrationId=N'20261215171337_BlogPublishing')
        OR EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory WHERE MigrationId>N'20261218080347_FooterContent')
        THROW 51004, 'Unsupported database version. Expected BlogPublishing through FooterContent.', 1;
    SELECT MAX(MigrationId) AS BeforeUpgrade, OBJECT_ID(N'dbo.SmsSettings') AS SmsSettingsBefore,
        OBJECT_ID(N'dbo.SmsJob') AS SmsJobBefore FROM dbo.__EFMigrationsHistory;
    IF EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory WHERE MigrationId=N'20261218073721_SmsDelivery')
        AND (OBJECT_ID(N'dbo.SmsJob',N'U') IS NULL OR OBJECT_ID(N'dbo.SmsSettings',N'U') IS NULL)
        THROW 51005, 'History says SmsDelivery already ran but a table is missing. Check the backup.', 1;

-- 1.0.8
IF NOT EXISTS (
    SELECT * FROM dbo.[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261218070047_HostPanelLogin'
)
BEGIN
    ALTER TABLE dbo.[HostEnrollments] ADD [PanelPasswordHash] varchar(64) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM dbo.[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261218070047_HostPanelLogin'
)
BEGIN
    INSERT INTO dbo.[__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261218070047_HostPanelLogin', N'10.0.8');
END;


-- 1.0.9
IF NOT EXISTS (
    SELECT * FROM dbo.[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261218073721_SmsDelivery'
)
BEGIN
    CREATE TABLE dbo.[SmsJob] (
        [Id] uniqueidentifier NOT NULL,
        [Code] nvarchar(max) NOT NULL,
        [Recipient] nvarchar(max) NOT NULL,
        [Reference] uniqueidentifier NOT NULL,
        [Token] nvarchar(max) NOT NULL,
        [Second] nvarchar(max) NULL,
        [Third] nvarchar(max) NULL,
        [DueUtc] datetime2 NOT NULL,
        [Status] nvarchar(20) NOT NULL,
        CONSTRAINT [PK_SmsJob] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM dbo.[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261218073721_SmsDelivery'
)
BEGIN
    CREATE TABLE dbo.[SmsSettings] (
        [Id] int NOT NULL,
        [Revision] int NOT NULL,
        [ProtectedKey] nvarchar(max) NULL,
        [Names] nvarchar(max) NOT NULL,
        [Enabled] nvarchar(max) NOT NULL,
        [OperatorId] nvarchar(max) NULL,
        [UpdatedBy] nvarchar(max) NOT NULL,
        [UpdatedUtc] datetime2 NOT NULL,
        CONSTRAINT [PK_SmsSettings] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM dbo.[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261218073721_SmsDelivery'
)
BEGIN
    CREATE INDEX [IX_SmsJob_Status_DueUtc] ON dbo.[SmsJob] ([Status], [DueUtc]);
END;

IF NOT EXISTS (
    SELECT * FROM dbo.[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261218073721_SmsDelivery'
)
BEGIN
    INSERT INTO dbo.[__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261218073721_SmsDelivery', N'10.0.8');
END;

IF DATABASE_PRINCIPAL_ID(N'IIS APPPOOL\api.jaman.ir') IS NOT NULL
BEGIN
    GRANT SELECT, INSERT, UPDATE ON OBJECT::dbo.SmsSettings TO [IIS APPPOOL\api.jaman.ir];
    GRANT SELECT, INSERT, UPDATE ON OBJECT::dbo.SmsJob TO [IIS APPPOOL\api.jaman.ir];
END;


-- 1.0.10
IF NOT EXISTS (
    SELECT * FROM dbo.[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261218080347_FooterContent'
)
BEGIN
    ALTER TABLE dbo.[ContentVersions] DROP CONSTRAINT [CK_ContentVersions];
END;

IF NOT EXISTS (
    SELECT * FROM dbo.[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261218080347_FooterContent'
)
BEGIN
    EXEC(N'ALTER TABLE dbo.[ContentVersions] ADD CONSTRAINT [CK_ContentVersions] CHECK ([Revision]>0 AND [Position] BETWEEN 0 AND 999 AND [Kind] IN (''hero'',''banner'',''notice'',''article'',''faq'') AND [Slot] IN (''home'',''search'',''support'',''footerIntro'',''footerTravel'',''footerHelp'',''footerAbout'',''footerCity'',''footerSocial'',''footerApp'',''footerContact'') AND [Action] IN (''draft'',''publish'',''archive'',''restore'') AND ([EndUtc] IS NULL OR [StartUtc] IS NULL OR [EndUtc]>[StartUtc]))');
END;

IF NOT EXISTS (
    SELECT * FROM dbo.[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261218080347_FooterContent'
)
BEGIN
    INSERT INTO dbo.[__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261218080347_FooterContent', N'10.0.8');
END;
    IF COL_LENGTH('dbo.HostEnrollments','PanelPasswordHash') IS NULL
       OR COL_LENGTH('dbo.SmsSettings','ProtectedKey') IS NULL OR COL_LENGTH('dbo.SmsJob','DueUtc') IS NULL
       OR NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE parent_object_id=OBJECT_ID('dbo.ContentVersions')
           AND name='CK_ContentVersions' AND definition LIKE '%footerApp%' AND is_disabled=0 AND is_not_trusted=0)
        THROW 51006, 'Database structure does not match release. No changes committed.', 1;
    COMMIT TRANSACTION;
    SELECT N'PASS' AS UpgradeStatus, MAX(MigrationId) AS LatestMigration FROM dbo.__EFMigrationsHistory;
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
