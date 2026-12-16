const originalFixture =
  "UPDATE HostProfiles SET VerifiedUtc='20200101' WHERE UserId='host';\nINSERT Stays(Id,Owner,Title,City,Kind,Description,Capacity,RateIrr,Picture,Status,Reason,Version)\nVALUES(@id,'host','villa','Test','test','test',2,30000000,1,'published','',@id);\nINSERT Bookings(Id,Guest,StayId,Title,Arrival,Departure,Guests,TotalIrr,CreatedUtc,Status,Reason)\nVALUES(@id,'guest',@id,'Villa','20230101','20230102',1,30000000,'20221201','confirmed','');\nINSERT Commissions(Id,BookingId,AmountIrr,RateBps,BaseIrr,CreatedUtc)\nVALUES(@id,@id,3000000,1000,30000000,'20221201');\nINSERT Payments(Id,BookingId,AmountIrr,Provider,RequestKey,Status,CreatedUtc)\nVALUES(@id,@id,30000000,'test','payment-key','paid','20221201');\nINSERT PaymentTransactions(Id,PaymentId,Provider,ExternalId,Kind,AmountIrr,Status,CreatedUtc)\nVALUES(@id,@id,'test','TEST-124','capture',30000000,'success','20221201');\nINSERT Wallets(Id,Code,Kind,UserId,CreatedUtc) VALUES(@c,'CLEAR','clearing',NULL,'20220101'),(@id,'DEMO-PAYOUT','host','host','20220101'),(@other,'W-2001','host','host2','20220101');\nINSERT LedgerTransfers(Id,DebitId,CreditId,AmountIrr,RequestKey,PostedUtc,TransactionId) VALUES(@id,@c,@id,27000000,'ledger-key','20230105',@id);\nINSERT BankAccounts(Id,UserId,ProviderToken,LastFour,VerifiedUtc) VALUES(@id,'host','secret-token','0042','20220101'),(@other,'host2','bad-token','0000',NULL);\nINSERT Stays(Id,Owner,Title,City,Kind,Description,Capacity,RateIrr,Picture,Status,Reason,Version)\nVALUES(@second,'host','cottage','Test','test','test',2,30000000,1,'published','',@second);\nINSERT Bookings(Id,Guest,StayId,Title,Arrival,Departure,Guests,TotalIrr,CreatedUtc,Status,Reason)\nVALUES(@second,'guest',@second,'Cottage','20230101','20230102',1,30000000,'20221201','confirmed','');\nINSERT Commissions(Id,BookingId,AmountIrr,RateBps,BaseIrr,CreatedUtc)\nVALUES(@second,@second,3000000,1000,30000000,'20221201');\nINSERT Payments(Id,BookingId,AmountIrr,Provider,RequestKey,Status,CreatedUtc)\nVALUES(@second,@second,30000000,'test','payment-other','paid','20221201');\nINSERT PaymentTransactions(Id,PaymentId,Provider,ExternalId,Kind,AmountIrr,Status,CreatedUtc)\nVALUES(@second,@second,'test','TEST-125','capture',30000000,'success','20221201');\nINSERT LedgerTransfers(Id,DebitId,CreditId,AmountIrr,RequestKey,PostedUtc,TransactionId) VALUES(@second,@c,@id,27000000,'ledger-other','20230105',@second);\n";
module.exports = (cwd, execute, club=false) => {
  const fixture = club ? originalFixture.replaceAll("30000000","60000000").replaceAll("27000000","54000000").replaceAll(",3000000,",",6000000,") : originalFixture;
  if (execute)
    return execute(
      "DECLARE @id uniqueidentifier=NEWID(),@c uniqueidentifier=NEWID(),@other uniqueidentifier=NEWID(),@second uniqueidentifier=NEWID();" +
        fixture,
    );
  const { join, basename } = require("node:path");
  if (!/^jaman-(stays|owner-wallet)-/.test(basename(cwd))) throw Error("Expected temporary database");
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(join(cwd, "jaman-demo-v3.db"));
  try {
    let sql = fixture.replaceAll("INSERT ", "INSERT INTO ");
    for (const name of ["@id", "@second", "@other", "@c"])
      sql = sql.replaceAll(name, "'" + crypto.randomUUID().toUpperCase() + "'");
    db.exec(
      "PRAGMA foreign_keys=ON; BEGIN;" + sql.replace(/'(\d{4})(\d\d)(\d\d)'/g, "'$1-$2-$3'") + "COMMIT;",
    );
  } finally {
    db.close();
  }
};
