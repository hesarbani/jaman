USE [Jaman];
GO
SET XACT_ABORT ON;
IF DB_NAME() <> N'Jaman' OR NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory WHERE MigrationId=N'20261218073721_SmsDelivery')
    THROW 51000, 'Upgrade Jaman to v1.0.9 first.', 1;
BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261218080347_FooterContent'
)
BEGIN
    ALTER TABLE [ContentVersions] DROP CONSTRAINT [CK_ContentVersions];
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261218080347_FooterContent'
)
BEGIN
    EXEC(N'ALTER TABLE [ContentVersions] ADD CONSTRAINT [CK_ContentVersions] CHECK ([Revision]>0 AND [Position] BETWEEN 0 AND 999 AND [Kind] IN (''hero'',''banner'',''notice'',''article'',''faq'') AND [Slot] IN (''home'',''search'',''support'',''footerIntro'',''footerTravel'',''footerHelp'',''footerAbout'',''footerCity'',''footerSocial'',''footerApp'',''footerContact'') AND [Action] IN (''draft'',''publish'',''archive'',''restore'') AND ([EndUtc] IS NULL OR [StartUtc] IS NULL OR [EndUtc]>[StartUtc]))');
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261218080347_FooterContent'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261218080347_FooterContent', N'10.0.8');
END;

COMMIT;
GO
