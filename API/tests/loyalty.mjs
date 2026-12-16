import seed from "./owner-wallet-fixture.cjs";
import { isolated } from "./harness.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

process.env.Loyalty__Enabled = "true";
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
    seed(cwd, execute, true);
  } else seed(cwd, undefined, true);

  const change = async (query) => {
    if (sql) return execute(query);
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(join(cwd, "jaman-demo-v3.db"));
    try {
      db.exec(query);
    } finally {
      db.close();
    }
  };

  const path = "guest/loyalty";
  const club = async () => (await call("guest", path)).balance;
  const save = (c, status = 200, who = "guest") => call(who, path, c, status, "PUT");
  const issue = () => ({ action: "issue", points: 100, id: randomUUID() });
  await call("host", path, undefined, 403);
  await save(issue(), 403, "admin");
  assert.equal((await club()).earned, 0);
  await save(issue(), 409);
  await change(
    "INSERT INTO BookingVisits(BookingId,StayId,Headcount,EnteredUtc,EnteredBy,ExitedUtc,ExitedBy) SELECT Id,StayId,1,'2023-01-03','host','2023-01-04','host' FROM Bookings WHERE Guest='guest' AND Title IN ('Villa','Cottage')",
  );
  assert.equal((await club()).earned, 120);
  assert.equal((await call("guest2", path)).balance.earned, 0);
  await save({ ...issue(), points: 1 }, 400);
  const a = issue(),
    b = issue();
  const result = await Promise.all([save(a, null), save(b, null)]);
  assert.deepEqual([...result].sort(), [200, 409]);
  const first = (await club()).vouchers[0];
  assert.equal(await save(result[0] === 200 ? a : b), first.id);
  assert.equal((await club()).balance, 20);
  assert.equal((await club()).held, 100);
  const release = { action: "release", id: first.id };
  await save(release, 404, "guest2");
  await save(release);
  await save(release);
  assert.equal((await club()).balance, 120);
  const id = await save(issue());
  const voucher = (await club()).vouchers.find((x) => x.id === id);
  const w = await call("guest", "workspace");
  const stay = w.stays.find((s) => s.title === "villa");
  const day = (i) => new Date(Date.parse(w.today) + i * 86400000).toISOString().slice(0, 10);
  const trip = {
    stayId: stay.id,
    version: stay.version,
    arrival: day(4),
    departure: day(5),
    guests: 1,
    discountCode: voucher.code,
    expectedIrr: 59000000,
  };
  const quote = (t = trip, status = 200, who = "guest") => call(who, "bookings/quote", t, status, "PUT");
  await quote({ ...trip, discountCode: first.code }, 409);
  await quote(trip, 409, "guest2");
  assert.equal((await quote()).discountIrr, 1000000);
  const pid = (await club()).trips[0].bookingId.toUpperCase();
  assert.match(pid, /^[A-F0-9-]{36}$/);
  await change("UPDATE Payments SET Status='refunded' WHERE BookingId='" + pid + "'");
  assert.equal((await club()).earned, 60);
  await quote(trip, 409);
  await change("UPDATE Payments SET Status='paid' WHERE BookingId='" + pid + "'");
  const booking = await call("guest", "bookings", trip);
  assert.equal((await club()).spent, 100);
  await quote({ ...trip, arrival: day(7), departure: day(8) }, 409);
  await save({ action: "release", id }, 409);
  await call("guest", "bookings/" + booking, { status: "cancelled", reason: "انصراف از سفر" });
  assert.equal((await club()).spent, 0);
  assert.equal((await quote()).totalIrr, 59000000);
  assert.match(id, /^[a-f0-9-]{36}$/);
  await change(
    "UPDATE Campaigns SET StartsUtc='2022-01-01',EndsUtc='2022-05-01' WHERE Id='" + id.toUpperCase() + "'",
  );
  assert.equal((await club()).balance, 120);
  await quote(trip, 409);
  console.log(
    "PASS loyalty accrual, ownership, replay, concurrency, reversal, booking, cancellation and expiry",
  );
});
