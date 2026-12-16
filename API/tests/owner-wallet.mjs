import seed from "./owner-wallet-fixture.cjs";
import { isolated } from "./harness.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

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
    seed(cwd, execute);
  } else seed(cwd);

  const read = () => call("host", "host/wallet");
  for (const actor of ["guest", "admin"]) await call(actor, "host/wallet", undefined, 403);
  const v = await read();
  assert.deepEqual(v.blocks, []);
  assert.equal(v.limit, "54000000");
  assert.equal(v.eligible.length, 2);
  assert(!/secret-token|bad-token|providerToken|ledger-key|host2/.test(JSON.stringify(v)));
  assert.equal((await call("host", "host/wallet?direction=debit")).statement.total, 0);
  const c = {
    requestId: randomUUID(),
    bankId: v.banks[0].id,
    bookings: v.eligible.map((x) => x.bookingId),
    stamp: v.stamp,
    amountIrr: v.limit,
    confirm: true,
  };
  const send = (patch = {}, code = 200, who = "host") =>
    call(who, "host/payouts", { ...c, ...patch }, code, "PUT");
  await send({}, 403, "guest");
  await send({ confirm: false }, 400);
  await send({ amountIrr: "1" }, 409);
  await send({ bankId: randomUUID() }, 409);
  await send({ bookings: [...c.bookings, randomUUID()] }, 409);
  const partial = await send({
    requestId: randomUUID(),
    amountIrr: "27000000",
    bookings: c.bookings.slice(0, 1),
  });
  assert.equal((await read()).limit, "27000000");
  await call("host", "host/payouts/cancel", { id: partial, revision: 0, confirm: true }, 200, "PUT");
  const id = await send();
  assert.equal(await send(), id);
  await send({ amountIrr: "1" }, 409);
  const held = await read();
  assert.equal(held.reserved, v.limit);
  assert.equal(held.eligible.length, 0);
  assert((await call("host", "host/payouts/" + id)).canCancel);
  await call("host2", "host/payouts/" + id, undefined, 404);
  const cancel = (id, code = 200, actor = "host") =>
    call(actor, "host/payouts/cancel", { id, revision: 0, confirm: true }, code, "PUT");
  await cancel(id, 404, "host2");
  await cancel(id);
  await cancel(id, 409);
  const free = await read();
  assert.equal(free.limit, v.limit);
  const results = await Promise.all(
    [1, 2].map(() => send({ requestId: randomUUID(), stamp: free.stamp }, null)),
  );
  assert.deepEqual(results.sort(), [200, 409]);
  const current = (await call("host", "host/payouts")).items.find((x) => x.state === "waiting");
  const file = await call("admin", "admin/payouts/" + current.id);
  assert(
    file.checks.every((c) => c.passed),
    JSON.stringify(file.checks),
  );
  await call(
    "admin",
    "admin/payouts",
    {
      id: randomUUID(),
      settlementId: file.id,
      revision: 0,
      fingerprint: file.fingerprint,
      action: "review",
      reason: "Checked payout evidence",
    },
    200,
    "PUT",
  );
  await cancel(file.id, 409);
  assert.equal((await call("host", "host/payouts/" + file.id)).canCancel, false);
  console.log("Owner wallet passed", sql ? "SQL Server" : "SQLite");
});
