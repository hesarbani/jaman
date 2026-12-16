import { isolated } from "./harness.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
process.env.FinanceDemo = "true";
process.env.PayoutDemo = "true";
process.env.Finance__PayoutApprovalEnabled = "true";
process.env.Finance__PayoutDelayDays = "0";
await isolated(async ({ call, sql, connection, cwd }) => {
  const execute = (query) =>
    execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        `
$ErrorActionPreference='Stop'
$c=[System.Data.SqlClient.SqlConnection]::new($env:WALLET_DB)
$c.Open()
try{
$cmd=$c.CreateCommand()
$cmd.CommandText=$env:WALLET_SQL
$cmd.ExecuteNonQuery()
}finally{$c.Dispose()}
`,
      ],
      {
        env: { ...process.env, WALLET_DB: connection, WALLET_SQL: query },
        windowsHide: true,
        stdio: "pipe",
      },
    );
  if (sql) {
    assert.match(connection, /Database=JamanCheck_[a-f0-9]{32};/);
    execute(`
DECLARE @id uniqueidentifier=NEWID(),@c uniqueidentifier=NEWID(),@other uniqueidentifier=NEWID();
UPDATE HostProfiles SET VerifiedUtc='20200101' WHERE UserId='host';
INSERT Stays(Id,Owner,Title,City,Kind,Description,Capacity,RateIrr,Picture,Status,Reason,Version)
VALUES(@id,'host','villa','Test','test','test',2,30000000,1,'published','',@id);
INSERT Bookings(Id,Guest,StayId,Title,Arrival,Departure,Guests,TotalIrr,CreatedUtc,Status,Reason)
VALUES(@id,'guest',@id,'Villa','20230101','20230102',1,30000000,'20221201','confirmed','');
INSERT Commissions(Id,BookingId,AmountIrr,RateBps,BaseIrr,CreatedUtc)
VALUES(@id,@id,3000000,1000,30000000,'20221201');
INSERT Payments(Id,BookingId,AmountIrr,Provider,RequestKey,Status,CreatedUtc)
VALUES(@id,@id,30000000,'test','payment-key','paid','20221201');
INSERT PaymentTransactions(Id,PaymentId,Provider,ExternalId,Kind,AmountIrr,Status,CreatedUtc)
VALUES(@id,@id,'test','TEST-124','capture',30000000,'success','20221201');
INSERT Wallets(Id,Code,Kind,UserId,CreatedUtc) VALUES(@c,'CLEAR','clearing',NULL,'20220101'),(@id,'DEMO-PAYOUT','host','host','20220101'),(@other,'W-2001','host','host2','20220101');
INSERT LedgerTransfers(Id,DebitId,CreditId,AmountIrr,RequestKey,PostedUtc,TransactionId) VALUES(@id,@c,@id,27000000,'ledger-key','20230105',@id);
INSERT BankAccounts(Id,UserId,ProviderToken,LastFour,VerifiedUtc) VALUES(@id,'host','secret-token','0042','20220101'),(@other,'host2','bad-token','0000',NULL);
INSERT Settlements(Id,UserId,WalletId,BankAccountId,AmountIrr,Status,RequestKey,CreatedUtc) VALUES(@id,'host',@id,@id,27000000,'pending','payout-key',SYSUTCDATETIME()),(@other,'host2',@other,@other,10000,'pending','other-key',SYSUTCDATETIME());
INSERT SettlementItems(SettlementId,BookingId,AmountIrr) VALUES(@id,@id,27000000);
`);
  }
  const payout = (await call("admin", "admin/payouts")).items.find((x) => x.walletCode === "DEMO-PAYOUT");
  const file = () => call("admin", "admin/payouts/" + payout.id);
  const original = await file();
  const payoutBooking = original.items[0].bookingId;
  const bookingId = sql
    ? payoutBooking
    : (await call("host", "workspace")).bookings.find((b) => b.guest === "guest").id;
  const id = randomUUID();
  const path = (a) => (a === "admin" || a === "operator" ? "admin/disputes" : "disputes");
  const act = (a, action, revision, fields = {}, status = 200) =>
    call(a, path(a), { id, action, revision, body: "توضیحات رسیدگی پرونده", ...fields }, status, "PUT");
  const read = (a, code = 200) => call(a, path(a) + "?id=" + id, undefined, code);
  const input = { bookingId, category: "payment", subject: "مغایرت مبلغ" };
  await act("guest2", "open", 0, input, 403);
  await act("guest", "open", 0, input);
  await act("guest", "open", 0, { ...input, id: randomUUID() }, 409);
  await read("operator", 403);
  await read("guest2", 404);
  await read("host2", 404);
  assert.equal((await read("guest")).rows[0].host, null);
  await act("host", "resolve", 1, { outcome: "guest" }, 403);
  await act("admin", "claim", 1);
  await act("admin", "note", 2, { body: "private internal" });
  await act("admin", "askHost", 3);
  assert.equal((await call("host", "disputes?q=" + id.slice(0, 8))).waiting, 1);
  assert.deepEqual(
    (await Promise.all([act("host", "message", 4, {}, null), act("host", "message", 4, {}, null)])).sort(),
    [200, 409],
  );
  assert.equal((await read("host")).rows[0].state, "review");
  await act("guest", "evidence", 5, { evidence: "YWJjZA==" }, 400);
  await act("guest", "evidence", 5, { body: "private evidence" });
  assert(!JSON.stringify(await read("host")).includes("private"));
  assert((await read("admin")).events.length === 6);
  await act("admin", "refer", 6, { amountIrr: 999999999 }, 400);
  await act("admin", "refer", 6, { amountIrr: 10000 });
  assert.equal((await call("admin", "admin/disputes?state=finance")).total, 1);
  const payoutCase = randomUUID();
  if (!sql) {
    await act("guest", "open", 0, { ...input, id: payoutCase, bookingId: payoutBooking });
    await act("admin", "claim", 1, { id: payoutCase });
    await act("admin", "refer", 2, { id: payoutCase, amountIrr: 10000 });
  }
  const held = await file();
  assert(held.checks.some((c) => !c.passed && c.title.includes("اختلاف")));
  await call(
    "admin",
    "admin/payouts",
    {
      action: "review",
      id: randomUUID(),
      settlementId: payout.id,
      revision: held.revision,
      fingerprint: held.fingerprint,
      reason: "hold check",
    },
    409,
    "PUT",
  );
  await act("admin", "resolve", 7, { outcome: "host" }, 403);
  await act("admin", "financialResult", 7, { reference: "secret-ref", outcome: "declined" });
  assert(!JSON.stringify(await read("guest")).includes("secret-ref"));
  if (!sql)
    await act("admin", "financialResult", 3, {
      id: payoutCase,
      reference: "secret-ref",
      outcome: "declined",
    });
  assert((await file()).checks.every((c) => c.passed));
  await act("admin", "resolve", 8, { outcome: "host" });
  await act("guest", "message", 9, {}, 403);
  await act("guest", "appeal", 9);
  await act("admin", "claim", 10);
  await act("admin", "resolve", 11, { outcome: "agreement" });
  await act("guest", "appeal", 12, {}, 403);
  assert.equal((await read("guest")).rows[0].outcome, "agreement");
  const hostCase = randomUUID();
  const open = {
    id: hostCase,
    bookingId,
    category: "damage",
    subject: "خسارت به اقامتگاه",
    evidenceText: "مدرک خصوصی مالک",
  };
  await act("host2", "open", 0, open, 403);
  await act("host", "open", 0, open);
  const own = (who) => call(who, "disputes?id=" + hostCase);
  const step = (who, action, revision, status = 200) =>
    act(who, action, revision, { id: hostCase }, status);
  assert.equal((await own("host")).events.length, 2);
  assert.equal((await own("guest")).events.length, 1);
  assert(!JSON.stringify(await own("guest")).includes(open.evidenceText));
  assert.equal((await own("host")).events[0].digest, null);
  const stay = (await call("host", "workspace")).bookings.find((x) => x.id === bookingId).stayId;
  assert.equal((await call("host", "disputes?scope=mine&stayId=" + stay + "&category=damage")).total, 1);
  assert.equal((await call("host2", "disputes?stayId=" + stay)).total, 0);
  assert.equal((await call("guest", "disputes?scope=received&category=damage")).total, 1);
  await step("guest", "propose", 2, 403);
  await step("host", "propose", 2);
  await step("host", "acceptProposal", 3, 403);
  await step("guest2", "acceptProposal", 3, 404);
  await step("host", "withdrawProposal", 3);
  await step("guest", "acceptProposal", 4, 403);
  await step("host", "propose", 4);
  await step("guest", "declineProposal", 5);
  await step("host", "propose", 6);
  await step("guest", "acceptProposal", 7);
  assert.equal((await own("host")).rows[0].state, "open");
  await step("host", "propose", 8, 403);
  await step("admin", "claim", 8);
  await act("admin", "resolve", 9, { id: hostCase, outcome: "agreement" });
  await step("host", "appeal", 10);
  assert.equal((await own("guest")).rows[0].state, "appeal");
  console.log("PASS dispute scope, evidence privacy, concurrency, payout hold, decision and appeal");
});
