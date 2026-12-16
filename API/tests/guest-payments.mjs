import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { isolated } from "./harness.mjs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
process.env.Payments__Provider = "Simulation";
await isolated(async ({ call, cwd, sql, connection }) => {
  const make = async (owner) => {
    const id = await call(owner, "stays", {
      title: "ویلا سبز",
      city: "رامسر",
      kind: "ویلا",
      description: "شرح اقامتگاه",
      capacity: 3,
      picture: 0,
      rateIrr: 100000,
    });
    const find = async () => (await call(owner, "workspace")).stays.find((x) => x.id === id);
    await call("admin", "stays/" + id + "/review", {
      status: "published",
      version: (await find()).version,
      reason: "بررسی اقامتگاه",
    });
    return find();
  };

  const stay = await make("host");
  const today = (await call("guest", "workspace")).today;
  const day = (i) => new Date(Date.parse(today) + i * 86400000).toISOString().slice(0, 10);
  const id = await call("guest", "bookings", {
    stayId: stay.id,
    version: stay.version,
    arrival: day(4),
    departure: day(6),
    guests: 2,
    expectedIrr: 200000,
  });
  const path = "bookings/" + id + "/payments",
    page = () => call("guest", path);
  const start = () => ({ requestId: randomUUID(), expectedIrr: 200000 });
  const chat = "chats/" + id;
  const message = { requestId: randomUUID(), body: "سلام، زمان تحویل کلید را هماهنگ کنیم؟" };
  async function locked() {
    assert.deepEqual(await call("guest", "chats?bookingId=" + id), []);
    await call("guest", chat, undefined, 404);
    await call("guest", chat, message, 404, "PUT");
    await call("host", chat, undefined, 404);
  }
  await locked();
  assert.equal((await page()).state, "waiting");
  await call("guest", path, start(), 409);
  await call("guest2", path, undefined, 404);
  await call("host", path, undefined, 403);
  await call("host", "bookings/" + id, { status: "confirmed", reason: "" });
  await locked();
  await call("guest", path, { ...start(), expectedIrr: 1 }, 409);
  const key = start();
  const race = await Promise.all([key, key, start()].map((body) => call("guest", path, body, null)));
  assert(race.includes(200) && race.every((code) => [200, 409].includes(code)));
  let view = await page();
  assert.equal(view.state, "pending");
  assert.equal(view.attempts.length, 1);
  const verify = (simulation, status = 200, extra = {}) =>
    call("guest", path + "/verify", { paymentId: view.attempts[0].id, simulation, ...extra }, status);
  await verify("success", 409, { authority: "invalid" });
  await verify("unknown", 503);
  assert.equal((await page()).state, "pending");
  await locked();
  assert.equal((await verify("failed")).state, "ready");
  await locked();
  assert.equal((await call("guest", path, key)).state, "ready");
  view = await call("guest", path, start());
  assert.equal(view.attempts.length, 2);
  assert.equal(view.state, "pending");
  const results = await Promise.all([verify("success", null), verify("success", null)]);
  assert(results.includes(200) && results.every((code) => [200, 409].includes(code)));
  const paid = await verify("success");
  assert.equal(paid.state, "paid");
  assert.match(paid.attempts[0].reference, /^TEST-/);
  assert.equal((await call("guest", path, start())).attempts.length, 2);
  assert.deepEqual((await call("guest", chat)).items, []);
  const sent = await call("guest", chat, message, 200, "PUT");
  assert.equal(await call("guest", chat, message, 200, "PUT"), sent);
  assert.deepEqual(
    (await call("host", chat)).items.map((m) => m.body),
    [message.body],
  );
  await call("guest2", chat, undefined, 404);
  await call("host2", chat, message, 404, "PUT");
  await call(
    "admin",
    "admin/payments/review",
    { paymentId: paid.attempts[0].id, revision: 0, state: "open", reason: "بررسی وضعیت دریافت وجه" },
    200,
    "PUT",
  );
  await locked();
  await call("guest", chat + "/read", { messageId: sent }, 404, "PUT");
  const pid = paid.attempts[0].id.toUpperCase();
  assert.match(pid, /^[A-F0-9-]{36}$/);
  const check =
    "SELECT SUM(l.AmountIrr) FROM LedgerTransfers l JOIN PaymentTransactions t ON t.Id=l.TransactionId WHERE t.Kind='capture' AND t.PaymentId='" +
    pid +
    "'";
  if (sql) {
    assert(connection.includes("Database=JamanCheck_"));
    assert.equal(
      Number(
        execFileSync(
          "powershell.exe",
          [
            "-NoProfile",
            "-Command",
            "$ErrorActionPreference='Stop';$c=[System.Data.SqlClient.SqlConnection]::new($env:PAY_DB);$c.Open();try{$q=$c.CreateCommand();$q.CommandText=$env:PAY_CHECK;$q.ExecuteScalar()}finally{$c.Dispose()}",
          ],
          { env: { ...process.env, PAY_DB: connection, PAY_CHECK: check }, windowsHide: true },
        ),
      ),
      200000,
    );
  } else {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(join(cwd, "jaman-demo-v3.db"), { readOnly: true });
    assert.equal(Object.values(db.prepare(check).get())[0], 200000);
    db.close();
  }
  console.log("Guest payment checks passed");
});
