USE [Jaman];
GO
SET XACT_ABORT ON;
IF DB_NAME() <> N'Jaman' OR NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory WHERE MigrationId=N'20261218070047_HostPanelLogin')
    THROW 51000, 'Upgrade Jaman to v1.0.8 first.', 1;
BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261218073721_SmsDelivery'
)
BEGIN
    CREATE TABLE [SmsJob] (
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
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261218073721_SmsDelivery'
)
BEGIN
    CREATE TABLE [SmsSettings] (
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
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261218073721_SmsDelivery'
)
BEGIN
    CREATE INDEX [IX_SmsJob_Status_DueUtc] ON [SmsJob] ([Status], [DueUtc]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261218073721_SmsDelivery'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261218073721_SmsDelivery', N'10.0.8');
END;

IF DATABASE_PRINCIPAL_ID(N'IIS APPPOOL\api.jaman.ir') IS NOT NULL
BEGIN
    GRANT SELECT, INSERT, UPDATE ON OBJECT::dbo.SmsSettings TO [IIS APPPOOL\api.jaman.ir];
    GRANT SELECT, INSERT, UPDATE ON OBJECT::dbo.SmsJob TO [IIS APPPOOL\api.jaman.ir];
END;
COMMIT;
GO
