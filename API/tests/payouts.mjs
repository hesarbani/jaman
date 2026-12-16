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
  const path = "admin/payouts";
  const read = (suffix = "", actor = "admin", code = 200) => call(actor, path + suffix, undefined, code);
  for (const who of ["guest", "host", "operator"]) await read("", who, 403);
  await call("guest", "host/payouts", undefined, 403);
  await call("admin", "host/payouts", undefined, 403);
  await read("?page=0", "admin", 400);
  const all = await read();
  assert.equal(all.total, 2);
  assert.equal((await read("?status=waiting")).total, 2);
  const sample = all.items.find((r) => r.walletCode === "DEMO-PAYOUT");
  const bad = all.items.find((r) => r.walletCode === "W-2001");
  const show = () => read("/" + sample.id);
  const command = (file, action) => ({
    id: randomUUID(),
    settlementId: file.id,
    revision: file.revision,
    fingerprint: file.fingerprint,
    action,
    reason: "Internal evidence",
  });
  const submit = (cmd, code = 200, actor = "admin") => call(actor, path, cmd, code, "PUT");
  const invalid = await read("/" + bad.id);
  assert(invalid.checks.some((c) => !c.passed));
  await submit(command(invalid, "review"), 409);
  const detail = await show();
  assert.equal(detail.coverIrr, "27000000");
  assert.equal(detail.lastFour, "0042");
  assert(!/providerToken|secret-token|requestKey|payout-key/.test(JSON.stringify(detail)));
  assert(
    detail.checks.every((c) => c.passed),
    JSON.stringify(detail.checks),
  );
  assert.equal((await read("?q=" + detail.items[0].bookingId)).total, 1);
  const role = (operation, revision, body) =>
    call(
      "admin",
      "admin/roles",
      { operation, revision, reason: "Assign payout reviewer", ...body },
      200,
      "PUT",
    );
  await role("create", 0, { name: "Payout reviewer", permissions: ["payouts.read", "payouts.approve"] });
  const rid = (await call("admin", "admin/roles")).roles.find((r) => r.name === "Payout reviewer").id;
  await role("members", 1, { id: rid, members: ["operator"] });
  await submit(command(detail, "approve"), 409, "operator");
  await submit(command(detail, "review"), 403, "operator");
  await submit({ ...command(detail, "review"), reason: " " }, 400);
  const first = command(detail, "review");
  await submit(first);
  await submit(first);
  await submit(command(detail, "hold"), 409);
  const reviewed = await show();
  assert.equal(reviewed.stage, "reviewed");
  await submit(command(reviewed, "approve"), 403);
  if (sql) execute("UPDATE BankAccounts SET ProviderToken='new-test-token' WHERE LastFour='0042'");
  else {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(join(cwd, "jaman-demo-v3.db"));
    db.exec("UPDATE BankAccounts SET ProviderToken='new-test-token' WHERE LastFour='0042'");
    db.close();
  }
  await submit(command(reviewed, "approve"), 409, "operator");
  const changed = await show();
  assert(!changed.actions.includes("approve"));
  await submit(command(changed, "approve"), 409, "operator");
  await submit(command(changed, "hold"));
  await submit(command(await show(), "resume"));
  await submit(command(await show(), "review"));
  const valid = await show();
  const codes = await Promise.all([1, 2].map(() => submit(command(valid, "approve"), null, "operator")));
  assert.deepEqual(codes.sort(), [200, 409]);
  const final = await show();
  assert.equal(final.stage, "approved");
  assert.equal(final.status, "pending");
  assert.equal(final.paidUtc, null);
  assert.equal(final.reservedIrr, "27000000");
  assert.equal(final.history.filter((h) => h.action === "approve").length, 1);
  assert.equal((await read("?status=approved")).total, 1);
  const own = await call("host", "host/payouts");
  assert.equal(own.total, 1);
  assert(!JSON.stringify(own).includes("Internal evidence"));
  assert.equal(own.items[0].id, sql ? sample.id : bad.id);
  const download = (actor, code) =>
    call(
      actor,
      path + "/export",
      { filter: { page: 1, status: "approved" }, reason: "Payout export" },
      code,
      "PUT",
    );
  await download("operator", 403);
  assert.equal(
    Buffer.from(await download("admin", 200), "base64")
      .subarray(0, 2)
      .toString(),
    "PK",
  );
  await submit(command(final, "hold"));
  await submit(command(await show(), "reject"));
  const rejected = await show();
  assert.equal(rejected.status, "cancelled");
  assert.equal(rejected.reservedIrr, "0");
  assert.equal(rejected.balanceIrr, "27000000");
  assert.equal((await read("?status=rejected")).total, 1);
  assert.ok(
    (await call("admin", "admin/activity?category=payout")).items.some(
      (x) => x.action === "payout.approve",
    ),
  );
  console.log(
    "PASS owner payouts, role isolation, verification, changed destination, race, hold, release, Excel",
    sql ? "SQL" : "SQLite",
  );
});
