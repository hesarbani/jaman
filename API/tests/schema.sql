-- Run only against an isolated Jaman schema. All writes are rolled back.
SET NOCOUNT ON;
SET XACT_ABORT OFF;
BEGIN TRY
BEGIN TRANSACTION;
DECLARE @id uniqueidentifier=NEWID(), @second uniqueidentifier=NEWID(),
        @user nvarchar(40)=CONVERT(nvarchar(40),NEWID());
INSERT INTO [Amenities] ([Id], [Name])
    VALUES (@id, @user);
INSERT INTO [AuditEntry] ([Id], [ActorId], [Action], [ResourceId], [AtUtc], [Reason])
    VALUES (@id, @user, 'test', @id, '20300101', @user);
INSERT INTO [Users] ([Id], [DisplayName], [Enabled], [CreatedUtc])
    VALUES (@user, @user, 1, '20300101');
INSERT INTO AiPolicies(Feature,Model,Enabled,DailyLimit,Budget,TimeoutMs,Revision,Version)
VALUES('trip','local',1,10,0,5000,1,@id);
INSERT INTO AiRuns(Id,Feature,Model,ActorId,AtUtc,Revision,Cost,Status,Scenario)
VALUES(@id,'trip','local',@user,'20300101',1,0,'local','test');
BEGIN TRY
    UPDATE AiRuns SET Score=6 WHERE Id=@id;
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
INSERT INTO BackupJobs(Id,Kind,State,ActorId,Reason,CreatedUtc,Encrypted) VALUES(@id,'full','prepared',@user,'test','20300101',0);
BEGIN TRY
    UPDATE BackupJobs SET State='done' WHERE Id=@id;
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
INSERT INTO MonitoringIncidents(Id,Code,OpenedUtc,Revision) VALUES(@id,'api','20300101',1);
BEGIN TRY
    UPDATE MonitoringIncidents SET ActorId=@user WHERE Id=@id;
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
INSERT INTO Integrations(Service,Mode,Enabled,Slot,TimeoutSeconds,IntervalMinutes,Revision,Result,Failures)
VALUES('sms','sandbox',0,'A',5,15,1,'unknown',0);
INSERT INTO IntegrationEvents(Id,Service,Mode,Revision,ActorId,Action,Reason,Result,Slot,AtUtc)
VALUES(@id,'sms','sandbox',1,@user,'configure','test','unknown','A','20300101');
BEGIN TRY
    UPDATE Integrations SET TimeoutSeconds=0 WHERE Service='sms';
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
INSERT INTO Broadcasts(Id,ActorId,State,Audience,Template,Title,Body,UpdatedUtc,Revision)
VALUES(@id,@user,'draft','all','general.v1','test','test','20300101',1);
INSERT INTO BroadcastRecipients(BroadcastId,UserId) VALUES(@id,@user);
INSERT INTO NotificationPreferences(UserId,Offers,UpdatedUtc) VALUES(@user,0,'20300101');
BEGIN TRY
    UPDATE Broadcasts SET State='sent' WHERE Id=@id;
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
INSERT INTO ContentVersions(ContentId,Revision,Action,ActorId,Reason,AtUtc,Kind,Slot,Title,Body,Position)
VALUES(@id,1,'draft',@user,'test','20300101','article','home','title','test',1);
BEGIN TRY
    UPDATE ContentVersions SET StartUtc='20300102',EndUtc='20300101' WHERE ContentId=@id;
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
INSERT INTO [BankAccounts] ([Id], [UserId], [ProviderToken], [LastFour])
    VALUES (@id, @user, @user, '1234');
INSERT INTO [CancellationPolicies] ([Id], [Name], [Revision], [Terms], [CreatedUtc])
    VALUES (@id, @user, 1, @user, '20300101');
INSERT INTO [Provinces] ([Id], [Name])
    VALUES (@id, @user);
INSERT INTO [Cities] ([Id], [ProvinceId], [Name])
    VALUES (@id, @id, @user);
INSERT INTO [Districts] ([Id], [CityId], [Name])
    VALUES (@id, @id, @user);
INSERT INTO [Stays] ([Id], [Owner], [Title], [City], [Kind], [Description], [Capacity], [RateIrr], [Picture], [Status], [Reason], [Version], [CityId], [DistrictId], [PolicyId])
    VALUES (@id, @user, @user, @user, 'test', @user, 1, 100, 1, 'published', @user, @id, @id, @id, @id);
INSERT INTO [Bookings] ([Id], [Guest], [StayId], [Title], [Arrival], [Departure], [Guests], [TotalIrr], [CreatedUtc], [Status], [Reason], [PolicyId])
    VALUES (@id, @user, @id, @user, '20300101', '20300102', 1, 100, '20300101', 'confirmed', @user, @id);
INSERT INTO Disputes(Id,BookingId,GuestId,HostId,OpenedBy,Category,Subject,State,Priority,Revision,CreatedUtc,UpdatedUtc,DueUtc)
VALUES(@id,@id,@user,@user,@user,'other','demo','open','normal',1,'20300101','20300101','20300102');
INSERT INTO DisputeEvents(Id,DisputeId,ActorId,Role,Action,Body,State,Revision,AtUtc)
VALUES(@id,@id,@user,'guest','open','example','open',1,'20300101');
BEGIN TRY
    UPDATE Disputes SET State='resolved' WHERE Id=@id;
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
INSERT INTO [BookingCharges] ([BookingId], [Night], [RateIrr], [Source])
    VALUES (@id, '20300101', 100, 'base');
INSERT INTO [Campaigns] ([Id], [Name], [StartsUtc], [EndsUtc], [Enabled])
    VALUES (@id, @user, '20300101', '20300102', 1);
INSERT INTO [CampaignStays] ([CampaignId], [StayId])
    VALUES (@id, @id);
INSERT INTO [CancellationRules] ([PolicyId], [HoursBefore], [RefundBps])
    VALUES (@id, 1, 1);
INSERT INTO [Cancellations] ([Id], [BookingId], [ActorId], [Reason], [RefundIrr], [CreatedUtc])
    VALUES (@id, @id, @user, @user, 1, '20300101');
INSERT INTO CommissionRules(Id,ScopeKey,Contract,Revision,RateBps,MinIrr,StartsOn,RequestedBy,CreatedUtc,Reason,Status)
VALUES(@id,@user,'schema test',1,500,0,'20300101',@user,'20300101','schema test','pending');
INSERT INTO [Commissions] ([Id], [BookingId], [RateBps], [AmountIrr], [CreatedUtc])
    VALUES (@id, @id, 1, 100, '20300101');
INSERT INTO [Conversations] ([Id], [BookingId], [StayId], [CreatedUtc])
    VALUES (@id, @id, @id, '20300101');
INSERT INTO [DailyRates] ([StayId], [Night], [RateIrr])
    VALUES (@id, '20300101', 100);
INSERT INTO [Discounts] ([Id], [CampaignId], [Code], [FixedIrr], [MaxUses])
    VALUES (@id, @id, @user, 100, 1);
INSERT INTO [Favorites] ([UserId], [StayId], [CreatedUtc])
    VALUES (@user, @id, '20300101');
INSERT INTO [GuestProfiles] ([UserId],VerifiedNationalHash,VerifiedUtc,FirstName,LastName,BirthDate,Gender,ProfileRevision)
    VALUES (@user,REPLICATE('A',64),'20300101',N'نام',N'مسافر','20000101','female',1);
INSERT INTO [HostProfiles] ([UserId],HostingSince,Languages)
    VALUES (@user,1400,'fa,en');
BEGIN TRY
    UPDATE HostProfiles SET ProfileRevision=-1 WHERE UserId=@user;
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
INSERT INTO Users (Id,DisplayName,Enabled,CreatedUtc) VALUES(CONVERT(nvarchar(40),@second),'reviewer',1,SYSUTCDATETIME());
INSERT INTO BookingVisits(BookingId,StayId,Headcount,EnteredUtc,EnteredBy)
VALUES(@id,@id,1,'20300101',@user);
BEGIN TRY
    UPDATE BookingVisits SET ExitedUtc='20291231',ExitedBy=@user WHERE BookingId=@id;
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
UPDATE BookingVisits SET ExitedUtc='20300102',ExitedBy=@user WHERE BookingId=@id;
INSERT INTO GuestOtps(PhoneKey,Challenge,Proof,SentUtc,WindowUtc,Sends,Failures,Consumed)
VALUES(REPLICATE('A',64),@id,REPLICATE('B',64),'20300101','20300101',1,0,0);
INSERT INTO MarketReports(Id,OwnerId,StayId,CreatedUtc,Start,Nights,Guests,Area,SameKind,SimilarCapacity,SampleSize,OwnIrr,MedianIrr,Fingerprint)
VALUES(@id,@user,@id,'20300101','20300101',7,2,'city',1,1,3,2000,3000,REPLICATE('A',64));
INSERT INTO HostTeams(Id,OwnerId,MemberId,Role,State,ExpiresUtc,UpdatedUtc,Revision)
VALUES(@id,@user,CONVERT(nvarchar(40),@second),'viewer','invited','20300108','20300101',1);
INSERT INTO TeamStays(TeamId,StayId) VALUES(@id,@id);
BEGIN TRY
    UPDATE HostTeams SET MemberId=OwnerId WHERE Id=@id;
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
INSERT INTO FraudCases(Id,UserId,[Rule],Fingerprint,Evidence,Priority,Status,Revision,CreatedUtc,UpdatedUtc)
VALUES(@id,@user,'manual',@user,'[]',2,'new',1,SYSUTCDATETIME(),SYSUTCDATETIME());
INSERT INTO FraudEvents(Id,CaseId,Revision,ActorId,Action,Reason,AtUtc)
VALUES(@id,@id,1,CONVERT(nvarchar(40),@second),'manual','test case',SYSUTCDATETIME());
INSERT INTO RoleChanges(Revision,ActorId,Operation,RoleId,Name,Reason,Changes,AtUtc)
VALUES(2147483647,@user,'create','custom','test','test role','{}',SYSUTCDATETIME());
INSERT INTO AccountDecisions(Id,UserId,ActorId,Reason,Revision,PreviousStatus,Status,AtUtc)
    VALUES (@id,@user,CONVERT(nvarchar(40),@second),'account review',1,'active','blocked',SYSUTCDATETIME());
INSERT INTO HostDecisions (Id,HostId,ActorId,Reason,Revision,Suspended,AtUtc)
    VALUES (@id,@user,CONVERT(nvarchar(40),@second),'test review',1,1,SYSUTCDATETIME());
INSERT INTO [Identities] ([Id], [UserId], [Issuer], [Subject])
    VALUES (@id, @user, @user, @user);
INSERT INTO [VerificationRequests] ([Id], [UserId], [Status], [ReviewerId], [SubmittedUtc])
    VALUES (@id, @user, 'pending', @user, '20300101');
INSERT INTO [IdentityDocuments] ([Id], [RequestId], [Kind], [PrivateObjectKey], [Sha256])
    VALUES (@id, @id, 'test', @user, REPLICATE('a',64));
INSERT INTO HostEnrollments(UserId,SelfService,Revision,CreatedUtc) VALUES(@user,1,1,'20300101');
INSERT INTO ListingPlans(Id,OwnerId,Revision,Step,Submitted,UpdatedUtc,Title,Content,Gallery,PhotoCount,Panorama)
VALUES(@id,@user,1,1,0,'20300101','sample','{}','[]',0,0);
BEGIN TRY
    UPDATE ListingPlans SET Step=10 WHERE Id=@id;
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
INSERT INTO OwnershipDocuments(Id,StayId,OwnerId,Kind,Page,Ciphertext,SubmittedUtc,Status) VALUES(@id,@id,@user,'deed',1,0x01,'20300101','pending');
BEGIN TRY
    UPDATE OwnershipDocuments SET Page=0 WHERE Id=@id;
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
INSERT INTO HostEvidence(DocumentId,Ciphertext,TermsVersion) VALUES(@id,0x01,'host-v1');
BEGIN TRY
    UPDATE HostEnrollments SET Revision=-1 WHERE UserId=@user;
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
INSERT INTO [Payments] ([Id], [BookingId], [AmountIrr], [Provider], [RequestKey], [Status], [CreatedUtc])
    VALUES (@id, @id, 100, @user, @user, 'pending', '20300101');
INSERT INTO [PaymentReviews] ([Id],[PaymentId],[ActorId],[Revision],[State],[Reason],[CreatedUtc])
    VALUES (@id,@id,@user,1,'open','test review','20300101');
INSERT INTO [PaymentTransactions] ([Id], [PaymentId], [Provider], [ExternalId], [Kind], [AmountIrr], [Status], [CreatedUtc])
    VALUES (@id, @id, @user, @user, 'capture', 100, 'pending', '20300101');
INSERT INTO [Wallets] ([Id], [UserId], [Code], [Kind], [CreatedUtc])
    VALUES (@id, @user, @user, 'host', '20300101');
INSERT INTO Wallets(Id,Code,Kind,CreatedUtc) VALUES(@second,CONVERT(nvarchar(40),@second),'clearing',SYSUTCDATETIME());
INSERT INTO [Settlements] ([Id], [UserId], [WalletId], [BankAccountId], [AmountIrr], [RequestKey], [Status], [CreatedUtc])
    VALUES (@id, @user, @id, @id, 100, @user, 'pending', '20300101');
INSERT INTO PayoutDecisions(Id,SettlementId,Revision,ActorId,Action,Reason,Fingerprint,AmountIrr,LastFour,AtUtc)
VALUES(@id,@id,1,@user,'hold','schema check',REPLICATE('A',64),100,'1234',SYSUTCDATETIME());
INSERT INTO [LedgerTransfers] ([Id], [DebitId], [CreditId], [AmountIrr], [TransactionId], [SettlementId], [CommissionId], [RequestKey], [PostedUtc])
    VALUES (@id, @id, @second, 100, @id, @id, @id, @user, '20300101');
INSERT INTO WalletRequests(Id,WalletId,Revision,Operation,AmountIrr,RequestedBy,Reason,CreatedUtc,Status)
VALUES(@id,@id,1,'freeze',0,@user,'schema test',SYSUTCDATETIME(),'pending');
INSERT INTO [Participants] ([ConversationId], [UserId])
    VALUES (@id, @user);
INSERT INTO [Messages] ([Id], [ConversationId], [SenderId], [Body], [SentUtc])
    VALUES (@id, @id, @user, @user, '20300101');
INSERT INTO [Nights] ([StayId], [Night], [ReservationId])
    VALUES (@id, '20300101', @id);
INSERT INTO [Notifications] ([Id], [UserId], [Kind], [Title], [Body], [CreatedUtc])
    VALUES (@id, @user, 'test', @user, @user, '20300101');
INSERT INTO [Permissions] ([Id], [Name])
    VALUES (@user, @user);
INSERT INTO [PropertyDrafts] ([Id], [Title])
    VALUES (@id, @user);
INSERT INTO [Redemptions] ([Id], [DiscountId], [BookingId], [AmountIrr], [CreatedUtc])
    VALUES (@id, @id, @id, 100, '20300101');
INSERT INTO [Refunds] ([Id], [PaymentId], [BookingId], [CancellationId], [TransactionId], [RequestKey], [AmountIrr], [Status], [CreatedUtc])
    VALUES (@id, @id, @id, @id, @id, @user, 100, 'pending', '20300101');
INSERT INTO ReconciliationRuns(Id,Day,Source,Provider,Fingerprint,CreatedBy,CreatedUtc,Version,Revision,State)
VALUES(@id,'20300101','bank','test',REPLICATE('A',64),@user,SYSUTCDATETIME(),1,1,'open');
INSERT INTO ReconciliationLines(Id,RunId,Position,Reference,ReportIrr,ReportKind,Issue,State)
VALUES(@id,@id,1,'TEST',100,'capture','extra','open');
INSERT INTO ReconciliationEvents(Id,RunId,LineId,Revision,ActorId,Action,Reason,AtUtc)
VALUES(@id,@id,@id,1,@user,'review','schema test',SYSUTCDATETIME());
INSERT INTO RefundDecisions(Id,RefundId,Revision,ActorId,Action,Reason,Fingerprint,AmountIrr,AtUtc)
VALUES(@id,@id,1,@user,'hold','schema check',REPLICATE('A',64),100,SYSUTCDATETIME());
INSERT INTO [Reviews] ([Id], [BookingId], [Rating], [Body], [Status], [CreatedUtc])
    VALUES (@id, @id, 5, @user, 'published', '20300101');
INSERT INTO [Roles] ([Id], [Name])
    VALUES (@user, @user);
INSERT INTO [RolePermissions] ([RoleId], [PermissionId])
    VALUES (@user, @user);
INSERT INTO [SeasonRates] ([Id], [StayId], [Occasion], [StartsOn], [EndsOn], [RateIrr], [Priority])
    VALUES (@id, @id, @user, '20300101', '20300102', 100, 1);
INSERT INTO [Sessions] ([Id], [UserId], [TokenHash], [ExpiresUtc])
    VALUES (@id, @user, REPLICATE('a',64), '20300101');
INSERT INTO [SettlementItems] ([SettlementId], [BookingId], [AmountIrr])
    VALUES (@id, @id, 100);
INSERT INTO [StayAmenities] ([StayId], [AmenityId])
    VALUES (@id, @id);
INSERT INTO [StayImages] ([Id], [StayId], [ObjectKey], [Position])
    VALUES (@id, @id, @user, 1);
INSERT INTO [Tickets] ([Id], [Sender], [Message], [Reply], [CreatedUtc])
    VALUES (@id, @user, @user, @user, '20300101');
INSERT INTO [TicketMessages] ([Id], [TicketId], [SenderId], [Body], [SentUtc])
    VALUES (@id, @id, @user, @user, '20300101');
INSERT INTO [UserRoles] ([UserId], [RoleId])
    VALUES (@user, @user);
BEGIN TRY
    INSERT Nights(StayId,Night,ReservationId) VALUES(@id,'20300101',@id);
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (2601,2627) THROW;
END CATCH;
BEGIN TRY
    INSERT Nights(StayId,Night,ReservationId) VALUES(@id,'20300102',@second);
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
BEGIN TRY
    UPDATE Reviews SET Rating=6 WHERE Id=@id;
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
BEGIN TRY
    INSERT INTO LedgerTransfers(Id,DebitId,CreditId,AmountIrr,RequestKey,PostedUtc)
    VALUES(NEWID(),@id,@id,100,CONVERT(nvarchar(40),NEWID()),SYSUTCDATETIME());
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
BEGIN TRY
    UPDATE Discounts SET PercentBps=1 WHERE Id=@id;
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
BEGIN TRY
    UPDATE Messages SET SenderId='absent' WHERE Id=@id;
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
BEGIN TRY
    UPDATE Bookings SET Departure=Arrival WHERE Id=@id;
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
BEGIN TRY
    UPDATE Refunds SET AmountIrr=-1 WHERE Id=@id;
    THROW 50100,'Expected constraint failure.',1;
END TRY
BEGIN CATCH
    IF ERROR_NUMBER() NOT IN (547) THROW;
END CATCH;
ROLLBACK TRANSACTION;
SELECT 'PASS: schema checks rolled back' AS Result;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
