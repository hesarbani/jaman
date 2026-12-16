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
  const inbox = () => call("host", "chats");
  await call("admin", "chats", undefined, 403);
  const list = await inbox();
  assert.equal(list.length, 2);
  const id = list.find((x) => x.title === "Villa").bookingId;
  const path = "chats/" + id;
  const command = { requestId: randomUUID(), body: "سلام" };
  const send = (who = "host", c = command, status = 200) => call(who, path, c, status, "PUT");
  const denied = async () => {
    await call("host", path, undefined, 404);
    await call("guest", path, undefined, 404);
    await send("guest", command, 404);
    await call("guest", path + "/read", { messageId: first }, 404, "PUT");
    assert.deepEqual(await call("guest", "chats?bookingId=" + id), []);
    assert(!(await inbox()).some((x) => x.bookingId === id));
  };
  for (const who of ["guest2", "host2"]) {
    await call(who, path, undefined, 404);
    await send(who, command, 404);
  }
  await send("host", { ...command, body: " " }, 400);
  await send("host", { ...command, senderId: "guest" }, 400);
  const first = await send();
  assert.equal(first, await send());
  await send("host", { ...command, body: "other" }, 409);
  assert.equal((await call("guest", "chats?bookingId=" + id))[0].unread, 1);
  await call("guest", path + "/read", { messageId: first }, 200, "PUT");
  assert((await call("host", path)).items[0].seen);
  await send("guest", { requestId: randomUUID(), body: "درود" });
  assert.equal((await inbox()).find((x) => x.bookingId === id).unread, 1);
  assert.equal((await call("host", path + "?before=" + first)).items.length, 0);
  assert.equal(
    (await call("host", "chats/" + list.find((x) => x.bookingId !== id).bookingId)).items.length,
    0,
  );
  for (const [table, field, value, restore] of [
    ["PaymentTransactions", "Status", "pending", "success"],
    ["PaymentTransactions", "AmountIrr", "10", "30000000"],
    ["Payments", "Status", "pending", "paid"],
    ["Payments", "Status", "partial", "paid"],
    ["Payments", "Status", "refunded", "paid"],
    ["Bookings", "Status", "requested", "confirmed"],
    ["Bookings", "Status", "cancelled", "confirmed"],
  ]) {
    const update = (x) =>
      change("UPDATE " + table + " SET " + field + "='" + x + "' WHERE Id='" + id.toUpperCase() + "'");
    await update(value);
    await denied();
    await update(restore);
  }
  assert.equal((await call("guest", path)).items.length, 2);
  console.log("PASS paid reservation chat", sql ? "SQL" : "SQLite");
});
