import { isolated } from "./harness.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
process.env.FinanceDemo = "true";
await isolated(async ({ call, sql, connection, cwd }) => {
  if (sql) {
    assert.match(connection, /Database=JamanCheck_[a-f0-9]{32};/);
    execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        `
$ErrorActionPreference='Stop'
$c=[System.Data.SqlClient.SqlConnection]::new($env:PAYMENT_TEST_DB)
$c.Open()
try{
$cmd=$c.CreateCommand()
$cmd.CommandText=@'
DECLARE @id uniqueidentifier=NEWID(),@other uniqueidentifier=NEWID();
INSERT Stays(Id,Owner,Title,City,Kind,Description,Capacity,RateIrr,Picture,Status,Reason,Version)
VALUES(@id,'host','=SUM(A1)','Test','test','test',2,100,1,'published','',@id);
INSERT Bookings(Id,Guest,StayId,Title,Arrival,Departure,Guests,TotalIrr,CreatedUtc,Status,Reason)
VALUES(@id,'guest',@id,'=SUM(A1)','20310101','20310102',1,100,SYSUTCDATETIME(),'confirmed','');
INSERT Payments(Id,BookingId,AmountIrr,Provider,RequestKey,Status,CreatedUtc)
VALUES(@id,@id,100,'test','secret-key','paid',SYSUTCDATETIME()),(@other,@id,100,'test','another-key','failed',SYSUTCDATETIME());
INSERT PaymentTransactions(Id,PaymentId,Provider,ExternalId,Kind,AmountIrr,Status,CreatedUtc)
VALUES(NEWID(),@id,'test','TEST-123','authorize',100,'success',SYSUTCDATETIME()),(NEWID(),@id,'test','TEST-124','capture',90,'success',SYSUTCDATETIME());
'@
$cmd.ExecuteNonQuery()
}finally{$c.Dispose()}
`,
      ],
      { env: { ...process.env, PAYMENT_TEST_DB: connection }, windowsHide: true },
    );
  }
  const path = "admin/payments";
  const list = (q = "", key = "admin", code = 200) => call(key, path + q, undefined, code);
  for (const who of ["host", "guest", "operator"]) await list("", who, 403);
  await list("?view=oops", "admin", 400);
  await list("?kind=void", "admin", 400);
  await list("?from=2026-03-19&to=2025-01-01", "admin", 400);
  const all = await list();
  assert.ok(all.total >= 2);
  const mismatches = await list("?view=reviews&review=mismatch");
  const item = mismatches.items[0];
  assert.ok(item.mismatch);
  assert.ok((await list("?q=" + item.id.slice(0, 8))).items.some((i) => i.id === item.id));
  const id = item.paymentId;
  const detail = await list("/" + id);
  assert.ok(detail.issues.length);
  assert(!JSON.stringify(detail).includes("requestKey"));
  assert.equal(detail.received, String(BigInt(item.amountIrr) - BigInt(sql ? 10 : 10000)));
  const ref = detail.transactions.find((t) => t.kind === "capture").externalId;
  const report = await list("?view=transactions&kind=capture&status=success&q=" + ref);
  assert.equal(report.total, 1);
  assert.equal(report.groups[0].amountIrr, detail.received);
  assert.equal((await list("?q=" + ref)).items[0].paymentId, id);
  assert.equal((await list("?view=transactions&q=" + id)).total, detail.transactions.length);
  assert.equal((await list("?guest=none")).total, 0);
  if (!sql) {
    assert.equal((await list("?page=2")).items.length, 7);
    const refund = (await list("?status=refunded")).items[0];
    assert.equal((await list("/" + refund.id)).net, "0");
  }
  const review = (state, revision, expected = 200, who = "admin", reason = "Review mismatch") =>
    call(who, path + "/review", { paymentId: id, revision, state, reason }, expected, "PUT");
  await review("open", 0, 403, "operator");
  await review("open", 0, 400, "admin", " ");
  assert.deepEqual(
    (await Promise.all([review("open", 0, null), review("open", 0, null)])).sort(),
    [200, 409],
  );
  await review("closed", 1, 403);
  await review("escalated", 1);
  const role = (operation, revision, body) =>
    call("admin", "admin/roles", { operation, revision, reason: "Assign reviewer", ...body }, 200, "PUT");
  await role("create", 0, { name: "Payments", permissions: ["payments.read", "payments.review"] });
  const rid = (await call("admin", "admin/roles")).roles.find((r) => r.name === "Payments").id;
  await role("members", 1, { id: rid, members: ["operator"] });
  await review("closed", 2, 200, "operator");
  const updated = await list("/" + id);
  assert.equal(updated.reviews.length, 3);
  assert.equal(updated.item.status, item.status);
  assert.equal(updated.net, detail.net);
  assert.equal((await list("?view=reviews&review=closed")).total, 1);
  const download = (actor, code, reason = "Export test") =>
    call(actor, path + "/export", { filter: { view: "transactions", q: ref }, reason }, code, "PUT");
  await download("operator", 403);
  await download("admin", 400, " ");
  const file = Buffer.from(await download("admin", 200), "base64");
  assert.equal(file.subarray(0, 2).toString(), "PK");
  writeFileSync(join(cwd, "payments.xlsx"), file);
  const logs = await call("admin", "admin/activity?category=payment");
  assert(logs.items.some((x) => x.action === "payment.export" && x.statusCode === 200));
  console.log(
    "PASS payments, money, transaction search, discrepancies, independent review, conflicts and XLSX",
    sql ? "SQL" : "SQLite",
    cwd,
  );
});
