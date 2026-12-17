-- Run once in SSMS, outside the IIS site. No schema changes or data writes.
USE [Jaman];
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF USER_ID(N'IIS APPPOOL\api.jaman.ir') IS NULL
    THROW 50001, 'Missing Jaman API database user.', 1;
GRANT SELECT ON OBJECT::dbo.Stays TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.Users (Id, Enabled, SuspendedUntilUtc) TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.HostProfiles (UserId, VerifiedUtc) TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.HostEnrollments (UserId, SelfService) TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.UserRoles (UserId, RoleId) TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.HostDecisions (HostId, Revision, Suspended) TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.ListingPlans (StayId, OwnerId, Submitted, Content, PhotoCount, Panorama, Gallery) TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.Provinces TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.Cities TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.Districts TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.Amenities TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.StayAmenities TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.DailyRates TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.SeasonRates TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.Nights (StayId, Night) TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.NightLimits (StayId, Night, Capacity, BlockReason) TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.Reviews (BookingId, Rating, Status) TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.Bookings (Id, StayId) TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.CancellationPolicies TO [IIS APPPOOL\api.jaman.ir];
GRANT SELECT ON OBJECT::dbo.CancellationRules TO [IIS APPPOOL\api.jaman.ir];
COMMIT;
