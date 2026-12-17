USE [Jaman];
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF USER_ID(N'IIS APPPOOL\api.jaman.ir') IS NULL
    THROW 50001, 'Missing Jaman API database user.', 1;
GRANT SELECT ON OBJECT::dbo.BlogCategories TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.BlogEntries TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.BlogRevisions TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.ContentVersions TO [IIS APPPOOL\api.jaman.ir];
COMMIT;
