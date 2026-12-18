using Jaman.Domain.Platform;
using Jaman.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

internal static class AccountSetup
{
    internal static async Task Initialize(IServiceProvider services, Account[] accounts, bool demo, string? issuer)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<JamanDbContext>();
#if DEBUG
        if (demo && !db.Database.IsSqlServer() && !await db.Database.EnsureCreatedAsync())
        {
            if(!await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('GuestProfiles') WHERE name='SettingsRevision'").AnyAsync())
                await db.Database.ExecuteSqlRawAsync("""
                ALTER TABLE GuestProfiles ADD COLUMN DefaultGuests INTEGER CHECK(DefaultGuests BETWEEN 1 AND 100);
                ALTER TABLE GuestProfiles ADD COLUMN TripStyle TEXT CHECK(TripStyle IN ('nature','culture','family'));
                ALTER TABLE GuestProfiles ADD COLUMN TripPace TEXT CHECK(TripPace IN ('full','slow'));
                ALTER TABLE GuestProfiles ADD COLUMN IgnoreFavorites INTEGER NOT NULL DEFAULT 0;
                ALTER TABLE GuestProfiles ADD COLUMN SettingsRevision INTEGER NOT NULL DEFAULT 0 CHECK(SettingsRevision>=0);
                """);
            if(!await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('GuestProfiles') WHERE name='ProfileRevision'").AnyAsync())
                await db.Database.ExecuteSqlRawAsync("""
                ALTER TABLE GuestProfiles ADD COLUMN FirstName TEXT;
                ALTER TABLE GuestProfiles ADD COLUMN LastName TEXT;
                ALTER TABLE GuestProfiles ADD COLUMN Gender TEXT CHECK(Gender IN ('female','male','other'));
                ALTER TABLE GuestProfiles ADD COLUMN HomeCityId TEXT REFERENCES Cities(Id);
                ALTER TABLE GuestProfiles ADD COLUMN Avatar BLOB;
                ALTER TABLE GuestProfiles ADD COLUMN ProfileUpdatedUtc TEXT;
                ALTER TABLE GuestProfiles ADD COLUMN ProfileRevision INTEGER NOT NULL DEFAULT 0 CHECK(ProfileRevision>=0);
                CREATE INDEX IF NOT EXISTS IX_GuestProfiles_HomeCityId ON GuestProfiles(HomeCityId);
                """);
            if(!await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('GuestProfiles') WHERE name='VerifiedNationalHash'").AnyAsync())
                await db.Database.ExecuteSqlRawAsync("""
                ALTER TABLE GuestProfiles ADD COLUMN VerifiedUtc TEXT;
                ALTER TABLE GuestProfiles ADD COLUMN VerifiedNationalHash TEXT;
                CREATE UNIQUE INDEX IF NOT EXISTS IX_GuestProfiles_VerifiedNationalHash ON GuestProfiles(VerifiedNationalHash) WHERE VerifiedNationalHash IS NOT NULL;
                """);
            if(!await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('Stays') WHERE name='HouseRules'").AnyAsync())
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE Stays ADD COLUMN HouseRules TEXT");
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE IF NOT EXISTS GuestOtps (
                    PhoneKey TEXT PRIMARY KEY, Challenge TEXT NOT NULL, Proof TEXT NOT NULL,
                    SentUtc TEXT NOT NULL, WindowUtc TEXT NOT NULL, Sends INTEGER NOT NULL CHECK(Sends BETWEEN 1 AND 5),
                    Failures INTEGER NOT NULL CHECK(Failures BETWEEN 0 AND 5), Consumed INTEGER NOT NULL);
                CREATE INDEX IF NOT EXISTS IX_GuestOtps_SentUtc ON GuestOtps(SentUtc);
                CREATE TABLE IF NOT EXISTS MarketReports (
                  Id TEXT PRIMARY KEY,OwnerId TEXT NOT NULL REFERENCES Users(Id),StayId TEXT NOT NULL REFERENCES Stays(Id),
                  CreatedUtc TEXT NOT NULL,Start TEXT NOT NULL,Nights INTEGER NOT NULL,Guests INTEGER NOT NULL,
                  Area TEXT NOT NULL,SameKind INTEGER NOT NULL,SimilarCapacity INTEGER NOT NULL,SampleSize INTEGER NOT NULL,
                  OwnIrr INTEGER NOT NULL,MedianIrr INTEGER NOT NULL,Fingerprint TEXT NOT NULL,
                  UNIQUE(OwnerId,StayId,Fingerprint),CHECK(Nights BETWEEN 1 AND 30 AND Guests>0 AND SampleSize BETWEEN 1 AND 100
                    AND OwnIrr>0 AND MedianIrr>0 AND Area IN ('city','district','country')));
                CREATE INDEX IF NOT EXISTS IX_MarketReports_OwnerId_StayId_CreatedUtc ON MarketReports(OwnerId,StayId,CreatedUtc);
                CREATE INDEX IF NOT EXISTS IX_MarketReports_StayId ON MarketReports(StayId);
                CREATE TABLE IF NOT EXISTS BookingVisits (
                  BookingId TEXT PRIMARY KEY,StayId TEXT NOT NULL,Headcount INTEGER NOT NULL CHECK(Headcount>0),
                  EnteredUtc TEXT NOT NULL,EnteredBy TEXT NOT NULL REFERENCES Users(Id),EntryNote TEXT,
                  ExitedUtc TEXT,ExitedBy TEXT REFERENCES Users(Id),ExitNote TEXT,
                  FOREIGN KEY(BookingId,StayId) REFERENCES Bookings(Id,StayId),
                  CHECK((ExitedUtc IS NULL AND ExitedBy IS NULL AND ExitNote IS NULL) OR
                    (ExitedUtc IS NOT NULL AND ExitedBy IS NOT NULL AND ExitedUtc>=EnteredUtc)));
                CREATE UNIQUE INDEX IF NOT EXISTS IX_BookingVisits_StayId ON BookingVisits(StayId) WHERE ExitedUtc IS NULL;
                CREATE INDEX IF NOT EXISTS IX_BookingVisits_EnteredBy ON BookingVisits(EnteredBy);
                CREATE INDEX IF NOT EXISTS IX_BookingVisits_ExitedBy ON BookingVisits(ExitedBy);
                CREATE TABLE IF NOT EXISTS HostTeams (
                  Id TEXT PRIMARY KEY,OwnerId TEXT NOT NULL REFERENCES Users(Id),MemberId TEXT NOT NULL REFERENCES Users(Id),
                  Role TEXT NOT NULL,State TEXT NOT NULL,ExpiresUtc TEXT NOT NULL,UpdatedUtc TEXT NOT NULL,Revision INTEGER NOT NULL,
                  UNIQUE(OwnerId,MemberId),CHECK(OwnerId<>MemberId AND Role IN ('viewer','booking','calendar','manager')
                  AND State IN ('invited','active','paused','revoked','declined','left') AND Revision>0));
                CREATE INDEX IF NOT EXISTS IX_HostTeams_MemberId_State ON HostTeams(MemberId,State);
                CREATE TABLE IF NOT EXISTS TeamStays (
                  TeamId TEXT NOT NULL REFERENCES HostTeams(Id) ON DELETE CASCADE,StayId TEXT NOT NULL REFERENCES Stays(Id),
                  PRIMARY KEY(TeamId,StayId));
                CREATE INDEX IF NOT EXISTS IX_TeamStays_StayId ON TeamStays(StayId);
                CREATE TABLE IF NOT EXISTS NightLimits (
                  StayId TEXT NOT NULL REFERENCES Stays(Id) ON DELETE CASCADE,
                  Night TEXT NOT NULL, Capacity INTEGER, BlockReason TEXT, Revision TEXT NOT NULL,
                  PRIMARY KEY(StayId,Night), CHECK (Capacity BETWEEN 1 AND 100 OR Capacity IS NULL),
                  CHECK (Capacity IS NOT NULL OR BlockReason IS NOT NULL));
                """);
            if (!await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('BankAccounts') WHERE name='IsDefault'").AnyAsync())
                await db.Database.ExecuteSqlRawAsync("""
                    ALTER TABLE BankAccounts ADD COLUMN BankName TEXT;
                    ALTER TABLE BankAccounts ADD COLUMN ArchivedUtc TEXT;
                    ALTER TABLE BankAccounts ADD COLUMN Revision INTEGER NOT NULL DEFAULT 0;
                    ALTER TABLE BankAccounts ADD COLUMN IsDefault INTEGER NOT NULL DEFAULT 0 CHECK(IsDefault=0 OR (ArchivedUtc IS NULL AND VerifiedUtc IS NOT NULL));
                    CREATE UNIQUE INDEX IX_BankAccounts_DefaultOwner ON BankAccounts(UserId) WHERE IsDefault=1;
                    """);
            // Existing development SQLite databases predate the optional contact fields.
            await using var upgrade = await db.Database.BeginTransactionAsync();
            if (!await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('Tickets') WHERE name='Revision'").AnyAsync())
                await db.Database.ExecuteSqlRawAsync("""
                    ALTER TABLE Tickets ADD COLUMN Revision INTEGER NOT NULL DEFAULT 0;
                    ALTER TABLE Tickets ADD COLUMN Subject TEXT NOT NULL DEFAULT '';
                    ALTER TABLE Tickets ADD COLUMN Priority TEXT NOT NULL DEFAULT 'normal';
                    ALTER TABLE Tickets ADD COLUMN Department TEXT NOT NULL DEFAULT 'support';
                    ALTER TABLE Tickets ADD COLUMN State TEXT NOT NULL DEFAULT 'open';
                    ALTER TABLE Tickets ADD COLUMN AssigneeId TEXT REFERENCES Users(Id);
                    ALTER TABLE Tickets ADD COLUMN UpdatedUtc TEXT;
                    ALTER TABLE Tickets ADD COLUMN ClosedUtc TEXT;
                    ALTER TABLE Tickets ADD COLUMN ResponseStartUtc TEXT;
                    UPDATE Tickets SET State='waiting' WHERE Reply<>'';
                    ALTER TABLE TicketMessages ADD COLUMN Action TEXT NOT NULL DEFAULT 'reply';
                    ALTER TABLE TicketMessages ADD COLUMN Detail TEXT;
                    ALTER TABLE TicketMessages ADD COLUMN Revision INTEGER;
                    ALTER TABLE TicketMessages ADD COLUMN Attachment BLOB;
                    CREATE UNIQUE INDEX IX_TicketMessages_TicketId_Revision ON TicketMessages(TicketId,Revision) WHERE Revision IS NOT NULL;
                    CREATE INDEX IX_Tickets_AssigneeId ON Tickets(AssigneeId);
                    CREATE INDEX IX_Tickets_Department_State_UpdatedUtc ON Tickets(Department,State,UpdatedUtc);
                    """);
            if(!await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('HostProfiles') WHERE name='ProfileRevision'").AnyAsync())
                await db.Database.ExecuteSqlRawAsync("""
                    ALTER TABLE HostProfiles ADD COLUMN HomeCityId TEXT REFERENCES Cities(Id);
                    ALTER TABLE HostProfiles ADD COLUMN Languages TEXT;
                    ALTER TABLE HostProfiles ADD COLUMN HostingSince INTEGER CHECK(HostingSince BETWEEN 1300 AND 1600);
                    ALTER TABLE HostProfiles ADD COLUMN Avatar BLOB;
                    ALTER TABLE HostProfiles ADD COLUMN ProfileRevision INTEGER NOT NULL DEFAULT 0 CHECK(ProfileRevision>=0);
                    ALTER TABLE HostProfiles ADD COLUMN ProfileUpdatedUtc TEXT;
                    CREATE INDEX IX_HostProfiles_HomeCityId ON HostProfiles(HomeCityId);
                    """);
            var fields = await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('Users')").ToArrayAsync();
            if (!fields.Contains("PhoneNormalized"))
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE Users ADD COLUMN PhoneNormalized TEXT NULL");
            if (!fields.Contains("Email"))
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE Users ADD COLUMN Email TEXT NULL");
            await db.Database.ExecuteSqlRawAsync("CREATE UNIQUE INDEX IF NOT EXISTS IX_Users_PhoneNormalized ON Users(PhoneNormalized) WHERE PhoneNormalized IS NOT NULL");
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE IF NOT EXISTS HostDecisions (
                    Id TEXT PRIMARY KEY NOT NULL, HostId TEXT NOT NULL REFERENCES HostProfiles(UserId),
                    ActorId TEXT NOT NULL REFERENCES Users(Id), Revision INTEGER NOT NULL,
                    Reason TEXT NOT NULL, Suspended INTEGER NOT NULL, AtUtc TEXT NOT NULL,
                    UNIQUE(HostId, Revision), CHECK (Revision > 0 AND ActorId <> HostId AND Reason <> '')
                )
                """);
            if (!fields.Contains("AccessRevision"))
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE Users ADD COLUMN AccessRevision INTEGER NOT NULL DEFAULT 0");
            if (!fields.Contains("SuspendedUntilUtc"))
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE Users ADD COLUMN SuspendedUntilUtc TEXT NULL");
            if (!fields.Contains("TokensInvalidThroughUtc"))
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE Users ADD COLUMN TokensInvalidThroughUtc TEXT NULL");
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE IF NOT EXISTS AccountDecisions (
                    Id TEXT PRIMARY KEY NOT NULL, UserId TEXT NOT NULL REFERENCES Users(Id),
                    ActorId TEXT NOT NULL REFERENCES Users(Id), Revision INTEGER NOT NULL,
                    Reason TEXT NOT NULL, PreviousStatus TEXT NOT NULL, Status TEXT NOT NULL,
                    AtUtc TEXT NOT NULL, UntilUtc TEXT NULL, UNIQUE(UserId, Revision),
                    CHECK (Revision>0 AND ActorId<>UserId AND Reason<>'' AND PreviousStatus<>Status AND
                    ((Status='suspended' AND UntilUtc IS NOT NULL AND UntilUtc>AtUtc) OR
                    (Status IN ('blocked','active') AND UntilUtc IS NULL)))
                )
                """);
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE IF NOT EXISTS RoleChanges (
                    Revision INTEGER PRIMARY KEY NOT NULL, ActorId TEXT NOT NULL REFERENCES Users(Id),
                    Operation TEXT NOT NULL, RoleId TEXT NOT NULL, Name TEXT NOT NULL, Reason TEXT NOT NULL,
                    Changes TEXT NOT NULL, AtUtc TEXT NOT NULL)
                """);
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE IF NOT EXISTS ReconciliationRuns(
                    Id TEXT PRIMARY KEY NOT NULL, Day TEXT NOT NULL, Source TEXT NOT NULL, Provider TEXT NOT NULL,
                    Fingerprint TEXT NOT NULL,CreatedBy TEXT NOT NULL REFERENCES Users(Id),CreatedUtc TEXT NOT NULL,
                    Version INTEGER NOT NULL,Revision INTEGER NOT NULL,State TEXT NOT NULL,UNIQUE(Day,Source,Provider,Version));
                CREATE UNIQUE INDEX IF NOT EXISTS IX_ReconciliationRuns_Day_Source_Provider ON ReconciliationRuns(Day,Source,Provider) WHERE State<>'archived';
                CREATE TABLE IF NOT EXISTS ReconciliationLines(
                    Id TEXT PRIMARY KEY NOT NULL,RunId TEXT NOT NULL REFERENCES ReconciliationRuns(Id),Position INTEGER NOT NULL,
                    Reference TEXT NOT NULL,ReportKind TEXT,SystemKind TEXT,ReportIrr INTEGER,SystemIrr INTEGER,
                    TransactionId TEXT REFERENCES PaymentTransactions(Id),SettlementId TEXT REFERENCES Settlements(Id),
                    Issue TEXT NOT NULL,State TEXT NOT NULL,UNIQUE(RunId,Position),UNIQUE(Id,RunId));
                CREATE TABLE IF NOT EXISTS ReconciliationEvents(
                    Id TEXT PRIMARY KEY NOT NULL,RunId TEXT NOT NULL REFERENCES ReconciliationRuns(Id),LineId TEXT,
                    Revision INTEGER NOT NULL,ActorId TEXT NOT NULL REFERENCES Users(Id),Action TEXT NOT NULL,Reason TEXT NOT NULL,
                    AtUtc TEXT NOT NULL,UNIQUE(RunId,Revision),FOREIGN KEY(LineId,RunId) REFERENCES ReconciliationLines(Id,RunId));
                """);
            foreach(var (table,prefix) in new[]{("Provinces",""),("Cities","ProvinceId,"),("Districts","CityId,")})
            {
                var columns=await db.Database.SqlQuery<string>($"SELECT name AS Value FROM pragma_table_info({table})").ToArrayAsync();
                if(columns.Contains("Slug"))continue;
                // Identifiers come only from the fixed list above.
                var upgradeLocations=$"""
                    ALTER TABLE {table} ADD COLUMN Slug TEXT;
                    ALTER TABLE {table} ADD COLUMN Latitude REAL;
                    ALTER TABLE {table} ADD COLUMN Longitude REAL;
                    ALTER TABLE {table} ADD COLUMN SortOrder INTEGER NOT NULL DEFAULT 0;
                    ALTER TABLE {table} ADD COLUMN Revision INTEGER NOT NULL DEFAULT 0;
                    ALTER TABLE {table} ADD COLUMN Published INTEGER NOT NULL DEFAULT 1;
                    CREATE UNIQUE INDEX IX_{table}_Slug ON {table}({prefix}Slug) WHERE Slug IS NOT NULL;
                    """;
                await db.Database.ExecuteSqlRawAsync(upgradeLocations);
            }
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE IF NOT EXISTS ListingPlans (
                    Id TEXT PRIMARY KEY,OwnerId TEXT NOT NULL REFERENCES HostProfiles(UserId),StayId TEXT REFERENCES Stays(Id),OriginalVersion TEXT,
                    BankId TEXT REFERENCES BankAccounts(Id), Revision INTEGER NOT NULL,Step INTEGER NOT NULL,Submitted INTEGER NOT NULL,
                    UpdatedUtc TEXT NOT NULL,Title TEXT NOT NULL,Content TEXT NOT NULL,Gallery TEXT NOT NULL,PhotoCount INTEGER NOT NULL,Panorama INTEGER NOT NULL,
                    CHECK([Step] BETWEEN 1 AND 9 AND [Revision]>0 AND [PhotoCount] BETWEEN 0 AND 4 AND ([Submitted]=0 OR ([StayId] IS NOT NULL AND [Step]=9 AND [PhotoCount]>0)))
                );
                CREATE UNIQUE INDEX IF NOT EXISTS IX_ListingPlans_StayId_Submitted ON ListingPlans(StayId,Submitted) WHERE StayId IS NOT NULL;
                CREATE INDEX IF NOT EXISTS IX_ListingPlans_OwnerId_Submitted_UpdatedUtc ON ListingPlans(OwnerId,Submitted,UpdatedUtc);
                CREATE INDEX IF NOT EXISTS IX_ListingPlans_BankId ON ListingPlans(BankId);
                CREATE TABLE IF NOT EXISTS OwnershipDocuments (
                    Id TEXT PRIMARY KEY, StayId TEXT NOT NULL REFERENCES Stays(Id), OwnerId TEXT NOT NULL REFERENCES HostProfiles(UserId),
                    Kind TEXT NOT NULL, Page INTEGER NOT NULL, Status TEXT NOT NULL, SubmittedUtc TEXT NOT NULL, Ciphertext BLOB NOT NULL,
                    ReviewerId TEXT REFERENCES Users(Id), ReviewedUtc TEXT, Reason TEXT, CHECK([Page] BETWEEN 1 AND 10 AND [Kind] IN ('deed','lease','agency','permit') AND (([Status]='pending' AND [ReviewerId] IS NULL AND [ReviewedUtc] IS NULL AND [Reason] IS NULL) OR ([Status] IN ('approved','rejected') AND [ReviewerId] IS NOT NULL AND [ReviewerId]<>[OwnerId] AND [ReviewedUtc] IS NOT NULL AND [Reason] IS NOT NULL)))
                );
                CREATE UNIQUE INDEX IF NOT EXISTS IX_OwnershipDocuments_StayId_OwnerId_Kind_Page ON OwnershipDocuments(StayId,OwnerId,Kind,Page) WHERE Status<>'rejected';
                CREATE INDEX IF NOT EXISTS IX_OwnershipDocuments_Status_SubmittedUtc ON OwnershipDocuments(Status,SubmittedUtc);
                CREATE INDEX IF NOT EXISTS IX_OwnershipDocuments_OwnerId ON OwnershipDocuments(OwnerId);
                CREATE INDEX IF NOT EXISTS IX_OwnershipDocuments_ReviewerId ON OwnershipDocuments(ReviewerId);
                CREATE TABLE IF NOT EXISTS HostEnrollments (
                    UserId TEXT PRIMARY KEY REFERENCES HostProfiles(UserId), SelfService INTEGER NOT NULL,
                    Revision INTEGER NOT NULL CHECK(Revision>=0), CreatedUtc TEXT NOT NULL, VerifiedNationalHash TEXT
                );
                CREATE UNIQUE INDEX IF NOT EXISTS IX_HostEnrollments_VerifiedNationalHash ON HostEnrollments(VerifiedNationalHash) WHERE VerifiedNationalHash IS NOT NULL;
                CREATE TABLE IF NOT EXISTS HostEvidence (
                    DocumentId TEXT PRIMARY KEY REFERENCES IdentityDocuments(Id), Ciphertext BLOB NOT NULL, TermsVersion TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS IX_VerificationRequests_UserId_SubmittedUtc ON VerificationRequests(UserId,SubmittedUtc);
                CREATE TABLE IF NOT EXISTS AiPolicies (
                    Feature TEXT PRIMARY KEY, Model TEXT NOT NULL, Enabled INTEGER NOT NULL, DailyLimit INTEGER NOT NULL,
                    Budget INTEGER NOT NULL, TimeoutMs INTEGER NOT NULL, Revision INTEGER NOT NULL, Version TEXT NOT NULL,
                    Stamp TEXT, CHECK([DailyLimit] BETWEEN 1 AND 10000 AND [Budget] BETWEEN 0 AND 1000000000 AND [TimeoutMs] BETWEEN 500 AND 10000 AND [Revision]>0 AND [Feature] IN ('trip','price','ticket','risk'))
                );
                CREATE TABLE IF NOT EXISTS AiRuns (
                    Id TEXT PRIMARY KEY, Feature TEXT NOT NULL REFERENCES AiPolicies(Feature), Model TEXT NOT NULL,
                    ActorId TEXT NOT NULL REFERENCES Users(Id), AtUtc TEXT NOT NULL, Revision INTEGER NOT NULL,
                    Cost INTEGER NOT NULL, LatencyMs INTEGER, Status TEXT NOT NULL, Scenario TEXT NOT NULL, Result TEXT,
                    Decision TEXT, Score INTEGER, ReviewerId TEXT REFERENCES Users(Id), ReviewedUtc TEXT, Note TEXT, CHECK([Cost]>=0 AND [Status] IN ('pending','ok','local','timeout','invalid','limited','network','provider') AND (([Decision] IS NULL AND [ReviewerId] IS NULL AND [ReviewedUtc] IS NULL AND [Score] IS NULL) OR ([Decision] IS NOT NULL AND [Decision] IN ('approve','reject') AND [ReviewerId] IS NOT NULL AND [ReviewedUtc] IS NOT NULL AND [Score] IS NOT NULL AND [Score] BETWEEN 1 AND 5 AND [Status] IN ('ok','local'))))
                );
                CREATE INDEX IF NOT EXISTS IX_AiRuns_AtUtc ON AiRuns(AtUtc);
                CREATE INDEX IF NOT EXISTS IX_AiRuns_Feature_AtUtc ON AiRuns(Feature,AtUtc);
                CREATE INDEX IF NOT EXISTS IX_AiRuns_ActorId ON AiRuns(ActorId);
                CREATE INDEX IF NOT EXISTS IX_AiRuns_ReviewerId ON AiRuns(ReviewerId);
                CREATE TABLE IF NOT EXISTS BackupJobs (
                    Id TEXT PRIMARY KEY, SourceId TEXT REFERENCES BackupJobs(Id), Kind TEXT NOT NULL, State TEXT NOT NULL,
                    Active INTEGER, ActorId TEXT REFERENCES Users(Id), SessionId TEXT, Reason TEXT NOT NULL,
                    CreatedUtc TEXT NOT NULL, StartedUtc TEXT, FinishedUtc TEXT, Encrypted INTEGER NOT NULL,
                    SetId TEXT, Bytes INTEGER, Failure TEXT, Target TEXT, CHECK([Kind] IN ('full','test','restore') AND (([Kind]='full' AND [SourceId] IS NULL) OR ([Kind]<>'full' AND [SourceId] IS NOT NULL)) AND (([State] IN ('queued','running') AND [Active] IS NOT NULL AND [Active]=1) OR ([State] IN ('prepared','done','failed') AND [Active] IS NULL)) AND ([State]<>'done' OR ([FinishedUtc] IS NOT NULL AND [SetId] IS NOT NULL AND [Bytes]>0 AND [Bytes] IS NOT NULL)))
                );
                CREATE UNIQUE INDEX IF NOT EXISTS IX_BackupJobs_Active ON BackupJobs(Active) WHERE Active IS NOT NULL;
                CREATE INDEX IF NOT EXISTS IX_BackupJobs_CreatedUtc ON BackupJobs(CreatedUtc);
                CREATE INDEX IF NOT EXISTS IX_BackupJobs_ActorId ON BackupJobs(ActorId);
                CREATE INDEX IF NOT EXISTS IX_BackupJobs_SourceId ON BackupJobs(SourceId);
                CREATE TABLE IF NOT EXISTS MonitoringIncidents (
                    Id TEXT PRIMARY KEY, Code TEXT NOT NULL, OpenedUtc TEXT NOT NULL, ResolvedUtc TEXT,
                    AcknowledgedUtc TEXT, ActorId TEXT REFERENCES Users(Id), Note TEXT, Revision INTEGER NOT NULL,
                    CHECK(Revision>0 AND (ResolvedUtc IS NULL OR ResolvedUtc>=OpenedUtc) AND
                        ((AcknowledgedUtc IS NULL AND ActorId IS NULL AND Note IS NULL) OR
                        (AcknowledgedUtc IS NOT NULL AND AcknowledgedUtc>=OpenedUtc AND ActorId IS NOT NULL AND Note IS NOT NULL)))
                );
                CREATE UNIQUE INDEX IF NOT EXISTS IX_MonitoringIncidents_Code ON MonitoringIncidents(Code) WHERE ResolvedUtc IS NULL;
                CREATE INDEX IF NOT EXISTS IX_MonitoringIncidents_ResolvedUtc ON MonitoringIncidents(ResolvedUtc);
                CREATE INDEX IF NOT EXISTS IX_MonitoringIncidents_ActorId ON MonitoringIncidents(ActorId);
                CREATE TABLE IF NOT EXISTS Integrations (
                    Service TEXT NOT NULL, Mode TEXT NOT NULL, Enabled INTEGER NOT NULL, Slot TEXT NOT NULL,
                    TimeoutSeconds INTEGER NOT NULL, IntervalMinutes INTEGER NOT NULL, Revision INTEGER NOT NULL,
                    CheckedUtc TEXT, RetryUtc TEXT, RotatedUtc TEXT, Result TEXT NOT NULL, LatencyMs INTEGER,
                    Failures INTEGER NOT NULL, ConfigStamp TEXT, PRIMARY KEY(Service,Mode),
                    CHECK(Mode IN ('sandbox','production') AND Slot IN ('A','B') AND Revision>0 AND TimeoutSeconds BETWEEN 1 AND 15 AND IntervalMinutes BETWEEN 5 AND 1440)
                );
                CREATE TABLE IF NOT EXISTS IntegrationEvents (
                    Id TEXT PRIMARY KEY NOT NULL, Service TEXT NOT NULL, Mode TEXT NOT NULL, Revision INTEGER NOT NULL,
                    ActorId TEXT REFERENCES Users(Id), Action TEXT NOT NULL, Reason TEXT NOT NULL, Result TEXT NOT NULL,
                    Slot TEXT NOT NULL, LatencyMs INTEGER, AtUtc TEXT NOT NULL, UNIQUE(Service,Mode,Revision),
                    FOREIGN KEY(Service,Mode) REFERENCES Integrations(Service,Mode)
                );
                CREATE INDEX IF NOT EXISTS IX_IntegrationEvents_ActorId ON IntegrationEvents(ActorId);
                CREATE TABLE IF NOT EXISTS Broadcasts (
                    Id TEXT PRIMARY KEY NOT NULL, ActorId TEXT NOT NULL REFERENCES Users(Id), State TEXT NOT NULL,
                    Audience TEXT NOT NULL, Template TEXT NOT NULL, Title TEXT NOT NULL, Body TEXT NOT NULL,
                    ScheduledUtc TEXT, UpdatedUtc TEXT NOT NULL, SentUtc TEXT, Revision INTEGER NOT NULL CHECK(Revision>0)
                );
                CREATE INDEX IF NOT EXISTS IX_Broadcasts_State_ScheduledUtc ON Broadcasts(State,ScheduledUtc);
                CREATE INDEX IF NOT EXISTS IX_Broadcasts_ActorId ON Broadcasts(ActorId);
                CREATE TABLE IF NOT EXISTS BroadcastRecipients (
                    BroadcastId TEXT NOT NULL REFERENCES Broadcasts(Id), UserId TEXT NOT NULL REFERENCES Users(Id),
                    NotificationId TEXT REFERENCES Notifications(Id), PRIMARY KEY(BroadcastId,UserId)
                );
                CREATE UNIQUE INDEX IF NOT EXISTS IX_BroadcastRecipients_NotificationId ON BroadcastRecipients(NotificationId) WHERE NotificationId IS NOT NULL;
                CREATE INDEX IF NOT EXISTS IX_BroadcastRecipients_UserId ON BroadcastRecipients(UserId);
                CREATE TABLE IF NOT EXISTS NotificationPreferences (
                    UserId TEXT PRIMARY KEY NOT NULL REFERENCES Users(Id), Offers INTEGER NOT NULL, UpdatedUtc TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS BlogCategories (
                  Id TEXT PRIMARY KEY, ParentId TEXT REFERENCES BlogCategories(Id), Revision INTEGER NOT NULL,
                  Name TEXT NOT NULL, Slug TEXT NOT NULL UNIQUE, Description TEXT NOT NULL);
                CREATE INDEX IF NOT EXISTS IX_BlogCategories_ParentId ON BlogCategories(ParentId);
                CREATE TABLE IF NOT EXISTS BlogEntries (
                  Id TEXT PRIMARY KEY, Kind TEXT NOT NULL, Slug TEXT NOT NULL, Revision INTEGER NOT NULL, UNIQUE(Kind,Slug));
                CREATE TABLE IF NOT EXISTS BlogRevisions (
                  EntryId TEXT NOT NULL REFERENCES BlogEntries(Id), Revision INTEGER NOT NULL, CategoryId TEXT REFERENCES BlogCategories(Id),
                  ActorId TEXT NOT NULL REFERENCES Users(Id), Reason TEXT NOT NULL, Action TEXT NOT NULL, AtUtc TEXT NOT NULL,
                  PublishUtc TEXT, Title TEXT NOT NULL, Excerpt TEXT NOT NULL, Author TEXT NOT NULL, Tags TEXT NOT NULL,
                  Content TEXT NOT NULL, Cover BLOB, NoIndex INTEGER NOT NULL, PRIMARY KEY(EntryId,Revision));
                CREATE INDEX IF NOT EXISTS IX_BlogRevisions_Action_PublishUtc_EntryId ON BlogRevisions(Action,PublishUtc,EntryId);
                CREATE INDEX IF NOT EXISTS IX_BlogRevisions_CategoryId ON BlogRevisions(CategoryId);
                CREATE INDEX IF NOT EXISTS IX_BlogRevisions_ActorId ON BlogRevisions(ActorId);
                CREATE TABLE IF NOT EXISTS ContentVersions (
                    ContentId TEXT NOT NULL, Revision INTEGER NOT NULL, Action TEXT NOT NULL, ActorId TEXT NOT NULL REFERENCES Users(Id),
                    Reason TEXT NOT NULL, AtUtc TEXT NOT NULL, Kind TEXT NOT NULL, Slot TEXT NOT NULL, Title TEXT NOT NULL,
                    Body TEXT NOT NULL, Alt TEXT, Image BLOB, Label TEXT, Link TEXT, Position INTEGER NOT NULL, StartUtc TEXT, EndUtc TEXT,
                    PRIMARY KEY(ContentId,Revision), CHECK(Revision>0 AND Position BETWEEN 0 AND 999 AND (EndUtc IS NULL OR StartUtc IS NULL OR EndUtc>StartUtc))
                );
                CREATE INDEX IF NOT EXISTS IX_ContentVersions_ActorId ON ContentVersions(ActorId);
                CREATE INDEX IF NOT EXISTS IX_ContentVersions_Slot_Action_StartUtc_Position ON ContentVersions(Slot,Action,StartUtc,Position);
                CREATE TABLE IF NOT EXISTS Disputes (
                    Id TEXT PRIMARY KEY NOT NULL, BookingId TEXT NOT NULL REFERENCES Bookings(Id),
                    GuestId TEXT NOT NULL REFERENCES Users(Id), HostId TEXT NOT NULL REFERENCES Users(Id),
                    OpenedBy TEXT NOT NULL, Category TEXT NOT NULL, Subject TEXT NOT NULL,
                    AssigneeId TEXT REFERENCES Users(Id), State TEXT NOT NULL, Priority TEXT NOT NULL,
                    Outcome TEXT, AmountIrr INTEGER, Revision INTEGER NOT NULL CHECK(Revision>0),
                    CreatedUtc TEXT NOT NULL, UpdatedUtc TEXT NOT NULL, DueUtc TEXT NOT NULL, ClosedUtc TEXT,
                    UNIQUE(BookingId,Category), CHECK(OpenedBy IN (GuestId,HostId)),
                    CHECK(State IN ('open','review','guest','host','finance','resolved','appeal')),
                    CHECK(Priority IN ('normal','high','urgent')), CHECK(AmountIrr IS NULL OR AmountIrr>0),
                    CHECK((State='resolved')=(ClosedUtc IS NOT NULL))
                );
                CREATE INDEX IF NOT EXISTS IX_Disputes_AssigneeId ON Disputes(AssigneeId);
                CREATE INDEX IF NOT EXISTS IX_Disputes_State_DueUtc ON Disputes(State,DueUtc);
                CREATE INDEX IF NOT EXISTS IX_Disputes_GuestId_UpdatedUtc ON Disputes(GuestId,UpdatedUtc);
                CREATE INDEX IF NOT EXISTS IX_Disputes_HostId_UpdatedUtc ON Disputes(HostId,UpdatedUtc);
                CREATE TABLE IF NOT EXISTS DisputeEvents (
                    Id TEXT PRIMARY KEY NOT NULL, DisputeId TEXT NOT NULL REFERENCES Disputes(Id),
                    Revision INTEGER NOT NULL CHECK(Revision>0), ActorId TEXT NOT NULL REFERENCES Users(Id),
                    Role TEXT NOT NULL CHECK(Role IN ('guest','host','admin')), Action TEXT NOT NULL, Body TEXT NOT NULL,
                    State TEXT NOT NULL, Outcome TEXT, Reference TEXT, AmountIrr INTEGER, AtUtc TEXT NOT NULL,
                    Evidence BLOB, Digest TEXT, UNIQUE(DisputeId,Revision), CHECK((Evidence IS NULL)=(Digest IS NULL))
                );
                CREATE INDEX IF NOT EXISTS IX_DisputeEvents_ActorId ON DisputeEvents(ActorId);
                """);
            var campaignFields=await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('Campaigns')").ToArrayAsync();
            if(!campaignFields.Contains("Revision"))await db.Database.ExecuteSqlRawAsync("""
                ALTER TABLE Campaigns ADD COLUMN OwnerId TEXT REFERENCES Users(Id);
                ALTER TABLE Campaigns ADD COLUMN BudgetIrr INTEGER;
                ALTER TABLE Campaigns ADD COLUMN Revision INTEGER NOT NULL DEFAULT 0;
                ALTER TABLE Campaigns ADD COLUMN Suspended INTEGER NOT NULL DEFAULT 0;
                CREATE INDEX IX_Campaigns_OwnerId ON Campaigns(OwnerId);
                ALTER TABLE Discounts ADD COLUMN Enabled INTEGER NOT NULL DEFAULT 1;
                ALTER TABLE Discounts ADD COLUMN MinIrr INTEGER NOT NULL DEFAULT 0;
                ALTER TABLE Discounts ADD COLUMN CapIrr INTEGER;
                ALTER TABLE Discounts ADD COLUMN MinNights INTEGER NOT NULL DEFAULT 1;
                ALTER TABLE Discounts ADD COLUMN PerGuest INTEGER;
                """);
            var reviewFields=await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('Reviews')").ToArrayAsync();
            if(!reviewFields.Contains("Revision"))await db.Database.ExecuteSqlRawAsync("""
                ALTER TABLE Reviews ADD COLUMN Revision INTEGER NOT NULL DEFAULT 0;
                ALTER TABLE Reviews ADD COLUMN ReplyStatus TEXT;
                ALTER TABLE Reviews ADD COLUMN Issue TEXT;
                ALTER TABLE Reviews ADD COLUMN ReplyIssue TEXT;
                ALTER TABLE Reviews ADD COLUMN Decision TEXT;
                ALTER TABLE Reviews ADD COLUMN ReplyDecision TEXT;
                ALTER TABLE Reviews ADD COLUMN RepliedUtc TEXT;
                UPDATE Reviews SET ReplyStatus='pending' WHERE HostReply IS NOT NULL;
                CREATE INDEX IX_Reviews_ReplyStatus_CreatedUtc ON Reviews(ReplyStatus,CreatedUtc);
                """);
            var amenityFields=await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('Amenities')").ToArrayAsync();
            if(!amenityFields.Contains("Category"))await db.Database.ExecuteSqlRawAsync("""
                ALTER TABLE Amenities ADD COLUMN Category TEXT NOT NULL DEFAULT 'general';
                ALTER TABLE Amenities ADD COLUMN SortOrder INTEGER NOT NULL DEFAULT 0;
                ALTER TABLE Amenities ADD COLUMN Revision INTEGER NOT NULL DEFAULT 0;
                ALTER TABLE Amenities ADD COLUMN Published INTEGER NOT NULL DEFAULT 1;
                CREATE INDEX IX_Amenities_Published_Category_SortOrder ON Amenities(Published,Category,SortOrder);
                """);
            var refundFields=await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('Refunds')").ToArrayAsync();
            if(!refundFields.Contains("Stage"))await db.Database.ExecuteSqlRawAsync("ALTER TABLE Refunds ADD COLUMN Stage TEXT NOT NULL DEFAULT 'waiting'");
            if(!refundFields.Contains("Revision"))await db.Database.ExecuteSqlRawAsync("ALTER TABLE Refunds ADD COLUMN Revision INTEGER NOT NULL DEFAULT 0");
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE IF NOT EXISTS RefundDecisions(
                    Id TEXT PRIMARY KEY NOT NULL, RefundId TEXT NOT NULL REFERENCES Refunds(Id),
                    Revision INTEGER NOT NULL,ActorId TEXT NOT NULL REFERENCES Users(Id),Action TEXT NOT NULL,
                    Reason TEXT NOT NULL,Fingerprint TEXT NOT NULL,AmountIrr INTEGER NOT NULL,
                    AtUtc TEXT NOT NULL,UNIQUE(RefundId,Revision));
                CREATE INDEX IF NOT EXISTS IX_Refunds_Stage_CreatedUtc ON Refunds(Stage,CreatedUtc);
                """);
            var payoutFields=await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('Settlements')").ToArrayAsync();
            if(!payoutFields.Contains("Stage"))await db.Database.ExecuteSqlRawAsync("ALTER TABLE Settlements ADD COLUMN Stage TEXT NOT NULL DEFAULT 'waiting'");
            if(!payoutFields.Contains("Revision"))await db.Database.ExecuteSqlRawAsync("ALTER TABLE Settlements ADD COLUMN Revision INTEGER NOT NULL DEFAULT 0");
            var itemFields=await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('SettlementItems')").ToArrayAsync();
            if(!itemFields.Contains("Released"))
            {
                await db.Database.ExecuteSqlRawAsync("""
                    ALTER TABLE SettlementItems ADD COLUMN Released INTEGER NOT NULL DEFAULT 0;
                    DROP INDEX IF EXISTS IX_SettlementItems_BookingId;
                    CREATE UNIQUE INDEX IX_SettlementItems_BookingId ON SettlementItems(BookingId) WHERE Released=0;
                    """);
            }
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE IF NOT EXISTS PayoutDecisions(
                    Id TEXT PRIMARY KEY NOT NULL, SettlementId TEXT NOT NULL REFERENCES Settlements(Id),
                    Revision INTEGER NOT NULL,ActorId TEXT NOT NULL REFERENCES Users(Id),Action TEXT NOT NULL,
                    Reason TEXT NOT NULL,Fingerprint TEXT NOT NULL,AmountIrr INTEGER NOT NULL,LastFour TEXT NOT NULL,
                    AtUtc TEXT NOT NULL,UNIQUE(SettlementId,Revision));
                CREATE INDEX IF NOT EXISTS IX_Settlements_Stage_CreatedUtc ON Settlements(Stage,CreatedUtc);
                """);
            var commissionFields=await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('Commissions')").ToArrayAsync();
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE IF NOT EXISTS CommissionRules(
                    Id TEXT PRIMARY KEY NOT NULL,ScopeKey TEXT NOT NULL,HostId TEXT REFERENCES Users(Id),StayId TEXT REFERENCES Stays(Id),
                    Contract TEXT NOT NULL,Revision INTEGER NOT NULL,RateBps INTEGER,MinIrr INTEGER NOT NULL,MaxIrr INTEGER,
                    StartsOn TEXT NOT NULL,EndsOn TEXT,RequestedBy TEXT NOT NULL REFERENCES Users(Id),CreatedUtc TEXT NOT NULL,
                    Reason TEXT NOT NULL,Status TEXT NOT NULL,DecidedBy TEXT REFERENCES Users(Id),DecidedUtc TEXT,DecisionReason TEXT,
                    UNIQUE(ScopeKey,Revision));
                CREATE UNIQUE INDEX IF NOT EXISTS IX_CommissionRules_ScopeKey ON CommissionRules(ScopeKey) WHERE Status='pending';
                CREATE INDEX IF NOT EXISTS IX_CommissionRules_Status_CreatedUtc ON CommissionRules(Status,CreatedUtc);
                """);
            if(!commissionFields.Contains("RuleId"))await db.Database.ExecuteSqlRawAsync("ALTER TABLE Commissions ADD COLUMN RuleId TEXT NULL REFERENCES CommissionRules(Id)");
            if(!commissionFields.Contains("BaseIrr"))await db.Database.ExecuteSqlRawAsync("ALTER TABLE Commissions ADD COLUMN BaseIrr INTEGER NULL");
            await db.Database.ExecuteSqlRawAsync("CREATE INDEX IF NOT EXISTS IX_Commissions_RuleId ON Commissions(RuleId)");
            var walletFields=await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('Wallets')").ToArrayAsync();
            if(!walletFields.Contains("Frozen"))await db.Database.ExecuteSqlRawAsync("ALTER TABLE Wallets ADD COLUMN Frozen INTEGER NOT NULL DEFAULT 0");
            if(!walletFields.Contains("Revision"))await db.Database.ExecuteSqlRawAsync("ALTER TABLE Wallets ADD COLUMN Revision INTEGER NOT NULL DEFAULT 0");
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE IF NOT EXISTS WalletRequests(
                    Id TEXT PRIMARY KEY NOT NULL,WalletId TEXT NOT NULL REFERENCES Wallets(Id),PlatformId TEXT REFERENCES Wallets(Id),
                    OriginalId TEXT REFERENCES LedgerTransfers(Id),TransferId TEXT REFERENCES LedgerTransfers(Id),
                    Revision INTEGER NOT NULL,Operation TEXT NOT NULL,AmountIrr INTEGER NOT NULL,RequestedBy TEXT NOT NULL REFERENCES Users(Id),
                    Reason TEXT NOT NULL,CreatedUtc TEXT NOT NULL,Status TEXT NOT NULL,DecidedBy TEXT REFERENCES Users(Id),
                    DecisionReason TEXT,DecidedUtc TEXT,UNIQUE(WalletId,Revision));
                CREATE UNIQUE INDEX IF NOT EXISTS IX_WalletRequests_WalletId ON WalletRequests(WalletId) WHERE Status='pending';
                CREATE UNIQUE INDEX IF NOT EXISTS IX_WalletRequests_OriginalId ON WalletRequests(OriginalId) WHERE OriginalId IS NOT NULL AND Status='approved';
                CREATE UNIQUE INDEX IF NOT EXISTS IX_WalletRequests_TransferId ON WalletRequests(TransferId) WHERE TransferId IS NOT NULL;
                CREATE INDEX IF NOT EXISTS IX_WalletRequests_Status_CreatedUtc ON WalletRequests(Status,CreatedUtc);
                """);
            var sessionFields = await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('Sessions')").ToArrayAsync();
            foreach (var column in new[] {"DeviceKey","Platform","ClientName","StartedUtc","LastSeenUtc","EndedBy","EndReason","EndKind"})
            {
                if (sessionFields.Contains(column)) continue;
                var sql = "ALTER TABLE Sessions ADD COLUMN " + column + " TEXT NULL";
                await db.Database.ExecuteSqlRawAsync(sql);
            }
            await db.Database.ExecuteSqlRawAsync("CREATE INDEX IF NOT EXISTS IX_Sessions_UserId_DeviceKey_RevokedUtc ON Sessions(UserId,DeviceKey,RevokedUtc)");
            await db.Database.ExecuteSqlRawAsync("CREATE INDEX IF NOT EXISTS IX_Sessions_LastSeenUtc ON Sessions(LastSeenUtc)");
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TABLE IF NOT EXISTS PaymentReviews (
                    Id TEXT PRIMARY KEY NOT NULL, PaymentId TEXT NOT NULL REFERENCES Payments(Id),
                    ActorId TEXT NOT NULL REFERENCES Users(Id), Revision INTEGER NOT NULL CHECK(Revision>0),
                    State TEXT NOT NULL CHECK(State IN ('open','escalated','closed')), Reason TEXT NOT NULL,
                    CreatedUtc TEXT NOT NULL, UNIQUE(PaymentId,Revision));
                CREATE INDEX IF NOT EXISTS IX_Payments_CreatedUtc_Id ON Payments(CreatedUtc,Id);
                CREATE INDEX IF NOT EXISTS IX_PaymentTransactions_CreatedUtc_Id ON PaymentTransactions(CreatedUtc,Id);
                CREATE INDEX IF NOT EXISTS IX_PaymentTransactions_PaymentId_Kind_Status ON PaymentTransactions(PaymentId,Kind,Status);
                CREATE TABLE IF NOT EXISTS FraudCases (
                    Id TEXT PRIMARY KEY NOT NULL, UserId TEXT NOT NULL REFERENCES Users(Id), ReviewerId TEXT REFERENCES Users(Id),
                    DecisionBy TEXT REFERENCES Users(Id), Rule TEXT NOT NULL, Fingerprint TEXT NOT NULL UNIQUE,
                    Evidence TEXT NOT NULL, Priority INTEGER NOT NULL, Status TEXT NOT NULL, PublicReason TEXT,
                    Revision INTEGER NOT NULL, CreatedUtc TEXT NOT NULL, UpdatedUtc TEXT NOT NULL,
                    CHECK(Priority BETWEEN 1 AND 3 AND Revision>0 AND Status IN ('new','review','dismissed','confirmed','appealed','upheld','overturned')));
                CREATE INDEX IF NOT EXISTS IX_FraudCases_Status_Priority_UpdatedUtc ON FraudCases(Status,Priority,UpdatedUtc);
                CREATE INDEX IF NOT EXISTS IX_FraudCases_UserId_Rule_CreatedUtc ON FraudCases(UserId,Rule,CreatedUtc);
                CREATE TABLE IF NOT EXISTS FraudEvents (
                    Id TEXT PRIMARY KEY NOT NULL, CaseId TEXT NOT NULL REFERENCES FraudCases(Id), Revision INTEGER NOT NULL,
                    ActorId TEXT REFERENCES Users(Id), Action TEXT NOT NULL, Reason TEXT NOT NULL, PublicReason TEXT,
                    AtUtc TEXT NOT NULL, UNIQUE(CaseId,Revision));
                """);
            var hostFields = await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('HostEnrollments')").ToArrayAsync();
            if (!hostFields.Contains("PanelPasswordHash"))
                await db.Database.ExecuteSqlRawAsync("ALTER TABLE HostEnrollments ADD COLUMN PanelPasswordHash TEXT NULL");
            var auditFields = await db.Database.SqlQueryRaw<string>("SELECT name AS Value FROM pragma_table_info('AuditEntry')").ToArrayAsync();
            foreach (var column in new[] {"ActorRole","ActorName","Target","RequestId","Revision","StatusCode","SessionId"})
            {
                if (auditFields.Contains(column)) continue;
                var sql = "ALTER TABLE AuditEntry ADD COLUMN " + column + (column is "Revision" or "StatusCode" ? " INTEGER NULL" : " TEXT NULL");
                await db.Database.ExecuteSqlRawAsync(sql);
            }
            await db.Database.ExecuteSqlRawAsync("""
                CREATE INDEX IF NOT EXISTS IX_AuditEntry_ActorRole_AtUtc_Id ON AuditEntry(ActorRole,AtUtc,Id);
                CREATE INDEX IF NOT EXISTS IX_AuditEntry_ActorId_AtUtc ON AuditEntry(ActorId,AtUtc);
                CREATE INDEX IF NOT EXISTS IX_AuditEntry_RequestId ON AuditEntry(RequestId);
                """);
            await upgrade.CommitAsync();
        }
        if (demo && !db.Database.IsSqlServer())
            await db.Database.ExecuteSqlRawAsync("""
                CREATE TRIGGER IF NOT EXISTS ledger_no_update BEFORE UPDATE ON LedgerTransfers BEGIN SELECT RAISE(ABORT,'Immutable ledger'); END;
                CREATE TRIGGER IF NOT EXISTS ledger_no_delete BEFORE DELETE ON LedgerTransfers BEGIN SELECT RAISE(ABORT,'Immutable ledger'); END;
                CREATE TRIGGER IF NOT EXISTS ledger_no_frozen BEFORE INSERT ON LedgerTransfers WHEN EXISTS(SELECT 1 FROM Wallets WHERE Id=NEW.DebitId AND Frozen=1) BEGIN SELECT RAISE(ABORT,'Frozen wallet'); END;
                CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON AuditEntry BEGIN SELECT RAISE(ABORT,'Immutable audit'); END;
                CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON AuditEntry BEGIN SELECT RAISE(ABORT,'Immutable audit'); END;
                """);
        if (demo && db.Database.IsSqlServer()) await db.Database.MigrateAsync();
#endif
        if (!demo && !scope.ServiceProvider.GetRequiredService<IHostEnvironment>().IsDevelopment())
        {
            string[] exampleUsers = ["admin", "operator", "guest", "guest2", "host", "host2"];
            if (await db.Set<Identities>().AnyAsync(i => i.Issuer == "local-host-demo") ||
                await db.Set<Users>().AnyAsync(u => exampleUsers.Contains(u.Id)
                    && !db.Set<Identities>().Any(i => i.UserId == u.Id)))
                throw new InvalidOperationException("Database contains local demonstration accounts. Use a clean database.");
        }
        if (accounts.Length == 0) return;
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable);
        var now = DateTime.UtcNow;
        foreach (var role in new[] { "guest", "host", "admin" })
        {
            if (await db.Set<Roles>().FindAsync(role) != null) continue;
            db.Add(new Roles { Id = role, Name = role });
            string permission = role + ".workspace";
            db.Add(new Permissions { Id = permission, Name = permission });
            db.Add(new RolePermissions { RoleId = role, PermissionId = permission });
        }
        await db.SeedRoles();
        foreach (var a in accounts)
        {
            var user = await db.Set<Users>().FindAsync(a.Id);
            if (user != null && issuer == Jaman.Application.Stays.PanelProof.Issuer &&
                !await db.Set<Identities>().AnyAsync(i=>i.UserId==a.Id && i.Issuer==issuer && i.Subject==a.Subject))
                throw new InvalidOperationException("Existing panel identity does not match the configured account.");
            if (user == null)
                db.Add(new Users { Id = a.Id, DisplayName = a.Name, Enabled = true, CreatedUtc = now });
            else if (user.Id != a.Id) throw new InvalidOperationException("Account identifier casing conflict.");
            // Configuration is an allowlist. Never re-grant a revoked assignment at startup.
            if (user != null && await db.Set<UserRoles>().AnyAsync(r => r.UserId == a.Id)) continue;
            if (user != null && await db.Set<Identities>().AnyAsync(i => i.UserId == a.Id)) continue;
            db.Add(new UserRoles { UserId = a.Id, RoleId = a.Role });
            if (issuer != null && a.Subject != null)
                db.Add(new Identities { UserId = a.Id, Issuer = issuer, Subject = a.Subject });
            if (a.Role == "host" && await db.Set<HostProfiles>().FindAsync(a.Id) == null)
                db.Add(new HostProfiles { UserId = a.Id });
            if (a.Role == "guest" && await db.Set<GuestProfiles>().FindAsync(a.Id) == null)
                db.Add(new GuestProfiles { UserId = a.Id });
        }
        await db.SaveChangesAsync();
        await tx.CommitAsync();
    }
}
