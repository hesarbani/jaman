import { isolated } from "./harness.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

process.env.FinanceDemo = "true";
process.env.RefundDemo = "true";
process.env.ReconciliationDemo = "true";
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
    const booking = randomUUID();
    execute(`
DECLARE @id uniqueidentifier='${booking}';
INSERT Stays(Id,Owner,Title,City,Kind,Description,Capacity,RateIrr,Picture,Status,Reason,Version)
VALUES(@id,'host','villa','Test','test','test',2,30000000,1,'published','',@id);
INSERT Bookings(Id,Guest,StayId,Title,Arrival,Departure,Guests,TotalIrr,CreatedUtc,Status,Reason)
VALUES(@id,'guest',@id,'Villa',DATEADD(day,5,GETUTCDATE()),DATEADD(day,6,GETUTCDATE()),1,20000000,'20221201','confirmed','');
INSERT Payments(Id,BookingId,AmountIrr,Provider,RequestKey,Status,CreatedUtc) VALUES(@id,@id,20000000,'test','payment-key','paid','20221201');
INSERT PaymentTransactions(Id,PaymentId,Provider,ExternalId,Kind,AmountIrr,Status,CreatedUtc) VALUES(@id,@id,'test','TEST-124','capture',20000000,'success','20221201');
`);
  }
  const path = "admin/reconciliation";
  const read = (suffix = "", actor = "admin", code = 200) => call(actor, path + suffix, undefined, code);
  for (const who of ["guest", "host", "operator"]) await read("", who, 403);
  const role = (operation, revision, body) =>
    call(
      "admin",
      "admin/roles",
      { operation, revision, reason: "Assign bank reviewer", ...body },
      200,
      "PUT",
    );
  await role("create", 0, {
    name: "Bank reviewer",
    permissions: ["reconciliation.read", "reconciliation.approve"],
  });
  const rid = (await call("admin", "admin/roles")).roles.find((r) => r.name === "Bank reviewer").id;
  await role("members", 1, { id: rid, members: ["operator"] });

  const put = (actor, body, code = 200, suffix = "") => call(actor, path + suffix, body, code, "PUT");
  const day = sql ? "2022-12-01" : (await read()).items[0].day;
  const ref = sql ? "TEST-124" : "DEMO-REFUND-01";
  const provider = sql ? "test" : "Jaman-Sandbox";
  const csv = "date,reference,kind,amountIrr\n" + day + "," + ref + ",capture,20000000";
  const s = { day, source: "gateway", provider, csv };
  const preview = (body, code = 200, actor = "admin") => put(actor, body, code, "/preview");
  if (sql) {
    const sid = randomUUID();
    execute(`DECLARE @id uniqueidentifier='${sid}',@clearing uniqueidentifier=NEWID();
    INSERT Wallets(Id,Code,Kind,UserId,CreatedUtc) VALUES(@clearing,'BANK-CLEAR','clearing',NULL,'20220101'),(@id,'BANK-HOST','host','host','20220101');
    INSERT BankAccounts(Id,UserId,ProviderToken,LastFour,VerifiedUtc) VALUES(@id,'host','bank-test','0042','20220101');
    INSERT Settlements(Id,UserId,WalletId,BankAccountId,AmountIrr,Status,RequestKey,CreatedUtc,PaidUtc)
    VALUES(@id,'host',@id,@id,7000000,'paid','bank-test','20221130','20221201');
    INSERT LedgerTransfers(Id,DebitId,CreditId,AmountIrr,RequestKey,PostedUtc,SettlementId)
    VALUES(@id,@id,@clearing,7000000,'payout-post','20221201',@id);`);
    const payout = await preview({
      day,
      source: "payout",
      provider: "Jaman",
      csv: "date,reference,kind,amountIrr\n" + day + "," + sid + ",payout,7000000",
    });
    assert.equal(payout.totals.matched, 1);
    assert.equal(payout.totals.systemIrr, "-7000000");
    execute(`INSERT PaymentTransactions(Id,PaymentId,Provider,ExternalId,Kind,AmountIrr,Status,CreatedUtc)
      SELECT NEWID(),Id,'test','TEHRAN-1','refund',1200000,'success','2022-12-01T20:30:00' FROM Payments WHERE RequestKey='payment-key';`);
    const refund = {
      day: "2022-12-02",
      source: "bank",
      provider,
      csv: "date,reference,kind,amountIrr\n2022-12-02,TEHRAN-1,refund,1200000",
    };
    assert.equal((await preview(refund)).issues[0].issue, "ledger");
    execute(`UPDATE Payments SET Status='partial' WHERE RequestKey='payment-key';
    INSERT Refunds(Id,PaymentId,BookingId,TransactionId,RequestKey,AmountIrr,Status,CreatedUtc)
    SELECT NEWID(),p.Id,p.BookingId,t.Id,'REF-1',1200000,'paid',t.CreatedUtc FROM PaymentTransactions t JOIN Payments p ON t.PaymentId=p.Id WHERE t.ExternalId='TEHRAN-1';`);
    assert.equal((await preview(refund)).totals.matched, 1);
  }
  await preview(s, 403, "operator");
  await preview({ ...s, csv: csv + "\nwrong" }, 400);
  await preview({ ...s, csv: csv.replace(ref, "=BAD") }, 400);
  await preview({ ...s, csv: csv.replace("20000000", "-1") }, 400);
  const exact = await preview(s);
  assert(exact.totals.matched >= 1);
  const dup = await preview({ ...s, csv: csv + "\n" + csv.split("\n")[1] });
  assert.equal(dup.issues.find((i) => i.issue === "duplicate").count, 2);
  assert.equal(dup.totals.differenceIrr, BigInt(exact.totals.differenceIrr) + 20000000n + "");
  assert(
    (await preview({ ...s, csv: csv.replace("capture", "refund") })).issues.some((i) => i.issue === "kind"),
  );
  assert((await preview({ ...s, csv: csv.split("\n")[0] })).issues.some((i) => i.issue === "missing"));
  const statement = {
    ...s,
    csv: csv.replace("20000000", "19000000") + "\n" + day + ",EXTRA-1,refund,300000",
  };
  const f = await preview(statement);
  const runId = randomUUID();
  const cmd = (action, revision, lineId) => ({
    id: randomUUID(),
    runId,
    action,
    revision,
    lineId,
    reason: "Reconciliation investigation",
  });
  const create = { ...cmd("import", 0), statement, fingerprint: f.fingerprint };
  await put("admin", { ...create, fingerprint: "wrong" }, 409);
  await put("admin", create);
  await put("admin", create);
  await put("admin", { ...create, id: randomUUID(), runId: randomUUID() }, 409);
  assert((await preview(statement)).duplicate);
  const show = () => read("/" + runId);
  const first = await show();
  assert(first.lines.some((x) => x.issue === "amount"));
  assert(first.lines.some((x) => x.issue === "extra"));
  assert(!first.stale);
  await put("operator", cmd("close", 1), 409);
  for (const line of first.lines.filter((x) => x.state === "open")) {
    const current = await show();
    const review = cmd("review", current.revision, line.id);
    await put("operator", review, 403);
    await put("admin", review);
    await put("admin", review);
    const resolve = cmd("resolve", current.revision + 1, line.id);
    await put("admin", resolve, 409);
    const codes = await Promise.all(
      [0, 1].map(() => put("operator", { ...resolve, id: randomUUID() }, null)),
    );
    assert.deepEqual(codes.sort(), [200, 409]);
  }
  const final = await show();
  assert.equal(final.totals.open, 0);
  assert.equal(final.totals.reviewed, 0);
  await put("admin", cmd("close", final.revision), 409);
  await put("operator", cmd("close", final.revision));
  assert.equal((await show()).state, "closed");
  const file = await put("admin", { runId, reason: "Export reviewed statement" }, 200, "/export");
  assert.equal(Buffer.from(file, "base64").subarray(0, 2).toString(), "PK");
  await put("operator", cmd("reopen", final.revision + 1));
  if (sql) {
    execute("UPDATE PaymentTransactions SET AmountIrr=19000000 WHERE ExternalId='TEST-124'");
    assert((await show()).stale);
    await put("operator", cmd("close", final.revision + 2), 409);
  }
  const revised = await preview(s);
  await put("admin", {
    ...cmd("import", revised.revision),
    runId: randomUUID(),
    statement: s,
    previousId: runId,
    fingerprint: revised.fingerprint,
  });
  assert.equal((await show()).state, "archived");
  assert(
    (await call("admin", "admin/activity?category=reconciliation")).items.some(
      (x) => x.action === "reconciliation.resolve",
    ),
  );
  console.log(
    "PASS reconciliation matching, duplicates, approval concurrency, archive, Excel and audit",
    sql ? "SQL" : "SQLite",
  );
});
