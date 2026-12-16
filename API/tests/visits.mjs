import seed from "./owner-wallet-fixture.cjs";
import { isolated } from "./harness.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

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
  const path = "host/checkin";
  const read = (suffix = "") => call("host", path + suffix);
  const today = (await call("host", "workspace")).today;
  const date = (i) => new Date(Date.parse(today) + i * 86400000).toISOString().slice(0, 10);
  const old = (await read("?state=missed")).items.find((x) => x.title === "villa");
  const id = old.id;
  const where = " WHERE Id='" + id.toUpperCase() + "'";
  const entry = { action: "enter", bookingId: id, headcount: 1, note: "private entry note", confirm: true };
  const exit = { action: "exit", bookingId: id, note: "early departure", confirm: true };
  const save = (body, status = 200, who = "host") => call(who, path, body, status, "PUT");
  await save(entry, 409);
  await change("UPDATE Bookings SET Departure='" + date(3) + "', Arrival='" + date(1) + "'" + where);
  await save(entry, 409);
  await change("UPDATE Bookings SET Arrival='" + today + "'" + where);
  for (const who of ["guest", "admin"]) {
    await call(who, path, undefined, 403);
    await save(entry, 403, who);
  }
  await save(entry, 404, "host2");
  await save({ ...entry, confirm: false }, 400);
  await save({ ...entry, headcount: 2 }, 400);
  await save({ ...entry, enteredUtc: "2020-01-01" }, 400);
  await save(exit, 409);
  await change("UPDATE Payments SET Status='pending'" + where);
  await save(entry, 409);
  await change("UPDATE Payments SET Status='paid'" + where);
  await change("UPDATE Bookings SET Status='requested'" + where);
  await save(entry, 409);
  await change("UPDATE Bookings SET Status='confirmed'" + where);
  assert.equal((await read("?state=arrivals&q=" + id.slice(0, 8))).total, 1);
  assert.deepEqual((await Promise.all([save(entry, null), save(entry, null)])).sort(), [200, 409]);
  const inside = await read("?state=inside");
  assert.equal(inside.items[0].headcount, 1);
  assert.equal(inside.items[0].entryNote, entry.note);
  await call("guest", "bookings/" + id, { status: "cancelled", reason: "attempt" }, 409);
  const guest = await call("guest", "workspace");
  assert(guest.bookings.find((x) => x.id === id).enteredUtc);
  assert(!JSON.stringify(guest).includes(entry.note));
  await save({ ...exit, note: " " }, 400);
  await save(exit);
  await save(exit, 409);
  await save(entry, 409);
  assert.equal((await read("?state=finished")).items[0].exitNote, exit.note);
  assert.equal((await read("?bookingId=" + id)).items[0].id, id);
  assert.equal((await read()).inside, 0);
  console.log("PASS visits", sql ? "SQL" : "SQLite");
});
