import { isolated } from "./harness.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

process.env.FinanceDemo = "true";
process.env.RefundDemo = "true";
process.env.Finance__RefundApprovalEnabled = "true";
process.env.Booking__CheckInTehran = "14:00";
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
INSERT CancellationPolicies(Id,Name,Revision,Terms,CreatedUtc) VALUES(@id,'test',1,'test','20220101');
INSERT CancellationRules(PolicyId,HoursBefore,RefundBps) VALUES(@id,0,5000),(@id,24,8000),(@id,2400,10000);
INSERT Stays(Id,Owner,Title,City,Kind,Description,Capacity,RateIrr,Picture,Status,Reason,Version)
VALUES(@id,'host','villa','Test','test','test',2,30000000,1,'published','',@id);
INSERT Bookings(Id,Guest,StayId,Title,Arrival,Departure,Guests,TotalIrr,CreatedUtc,Status,Reason,PolicyId)
VALUES(@id,'guest',@id,'Villa',DATEADD(day,5,GETUTCDATE()),DATEADD(day,6,GETUTCDATE()),1,20000000,'20221201','confirmed','',@id);
INSERT Payments(Id,BookingId,AmountIrr,Provider,RequestKey,Status,CreatedUtc) VALUES(@id,@id,20000000,'test','payment-key','paid','20221201');
INSERT PaymentTransactions(Id,PaymentId,Provider,ExternalId,Kind,AmountIrr,Status,CreatedUtc) VALUES(@id,@id,'test','TEST-124','capture',20000000,'success','20221201');
`);
    const previewPath = "guest/conditions?bookingId=" + booking;
    await call("host",previewPath,undefined,403);
    await call("guest2",previewPath,undefined,404);
    await call("guest",previewPath+"&arrival=2026-01-01",undefined,400);
    const preview=await call("guest",previewPath);
    assert.equal(preview.currentBps,8000);
    assert.equal(preview.estimatedLimitIrr,16000000);
    assert.deepEqual(preview.policy.bands.map(x=>x.hoursBefore),[2400,24,0]);
    await call("guest", "bookings/" + booking, { status: "cancelled", reason: "Guest cancellation" });
    const final=await call("guest",previewPath);
    assert.equal(final.state,"cancelled");
    assert.equal(final.recordedLimitIrr,preview.estimatedLimitIrr);
    execute(`DECLARE @id uniqueidentifier='${booking}';
INSERT Refunds(Id,PaymentId,BookingId,CancellationId,RequestKey,AmountIrr,Status,CreatedUtc)
 SELECT @id,@id,@id,Id,'refund',12000000,'pending',SYSUTCDATETIME() FROM Cancellations WHERE BookingId=@id;
`);
  }
  const path = "admin/refunds";
  const read = (suffix = "", actor = "admin", code = 200) => call(actor, path + suffix, undefined, code);
  for (const who of ["guest", "host", "operator"]) await read("", who, 403);
  const role = (operation, revision, body) =>
    call(
      "admin",
      "admin/roles",
      { operation, revision, reason: "Assign refund reviewer", ...body },
      200,
      "PUT",
    );
  await role("create", 0, { name: "Refund reviewer", permissions: ["refunds.read", "refunds.approve"] });
  const rid = (await call("admin", "admin/roles")).roles.find((r) => r.name === "Refund reviewer").id;
  await role("members", 1, { id: rid, members: ["operator"] });
  const sample = (await read("?status=waiting")).items[0];
  const show = () => read("/" + sample.id);
  const payment = () => read("/" + sample.paymentId + "?payment=true");
  const cmd = (f, action) => ({
    id: randomUUID(),
    paymentId: f.paymentId,
    refundId: f.refundId,
    action,
    amountIrr: f.amountIrr,
    revision: f.revision,
    reason: "Internal evidence",
    fingerprint: f.fingerprint,
  });
  const submit = (c, code = 200, who = "admin") => call(who, path, c, code, "PUT");
  assert((await read("?status=candidate")).items.some((x) => x.paymentId === sample.paymentId));
  const d = await show();
  assert.deepEqual(d.blocks, []);
  assert.equal(d.availableIrr, "16000000");
  assert(!JSON.stringify(d).includes("requestKey"));
  await submit(cmd(await payment(), "request"), 409);
  await submit(cmd(d, "review"), 403, "operator");
  await submit({ ...cmd(d, "review"), reason: " " }, 400);
  const review = cmd(d, "review");
  await submit(review);
  await submit(review);
  let checked = await show();
  await submit(cmd(checked, "approve"), 403);
  if (sql) {
    execute("UPDATE Cancellations SET RefundIrr=15000000");
    await submit(cmd(checked, "approve"), 409, "operator");
    assert((await show()).blocks.length);
    await submit(cmd(await show(), "hold"));
    await submit(cmd(await show(), "resume"));
    await submit(cmd(await show(), "review"));
    checked = await show();
  }
  const result = await Promise.all([0, 1].map(() => submit(cmd(checked, "approve"), null, "operator")));
  assert.deepEqual(result.sort(), [200, 409]);
  const approved = await show();
  assert.equal(approved.state, "approved");
  assert.equal(approved.returnedIrr, "0");
  if (!sql) {
    const perform = cmd(approved, "simulate");
    await submit(perform);
    await submit(perform);
    const paid = await show();
    assert.equal(paid.state, "paid");
    assert.equal(paid.returnedIrr, "12000000");
    assert.equal(paid.gateway, "success");
    assert.equal(paid.paymentStatus, "partial");
  } else {
    await submit(cmd(approved, "simulate"), 409);
    await submit(cmd(approved, "hold"));
    await submit(cmd(await show(), "reject"));
    assert.equal((await show()).state, "rejected");
  }
  const fresh = await payment();
  assert.equal(fresh.availableIrr, sql ? "15000000" : "4000000");
  await submit({ ...cmd(fresh, "request"), amountIrr: "16000001" }, 400);
  const create = cmd(fresh, "request");
  await submit(create);
  await submit(create);
  assert.equal((await read("?status=reviewed")).total, 1);
  assert.deepEqual((await payment()).actions, []);
  const download = (actor, code) =>
    call(actor, path + "/export", { filter: { page: 1 }, reason: "Refund export" }, code, "PUT");
  await download("operator", 403);
  assert.equal(
    Buffer.from(await download("admin", 200), "base64")
      .subarray(0, 2)
      .toString(),
    "PK",
  );
  assert.ok(
    (await call("admin", "admin/activity?category=refund")).items.some(
      (x) => x.action === "refund.approve",
    ),
  );
  console.log(
    "PASS refunds verification, limits, roles, race, approval, gateway isolation and audit",
    sql ? "SQL" : "SQLite",
  );
});
