import { isolated } from "./harness.mjs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import assert from "node:assert/strict";
await isolated(async ({ call, cwd, sql, url, credentials }) => {
  const admin = "admin",
    path = "admin/fraud";
  const cmd = (action, body = {}, status = 200, actor = admin) =>
    call(actor, path, { action, reason: "Internal evidence", ...body }, status, "PUT");
  const list = async (q = "") => (await call(admin, path + q)).page;
  await call("guest", path, undefined, 403);
  await call("operator", path, undefined, 403);
  await cmd("manual", { userId: "admin", priority: 3 }, 400);
  await cmd("manual", { userId: "host", priority: 2, reason: " " }, 400);
  await cmd("scan");
  assert.equal((await list()).total, 0);
  const device = async (d) =>
    assert.equal(
      (
        await fetch(url + "auth/check", {
          headers: {
            Authorization: "Bearer " + (credentials.get("guest") ?? "guest"),
            "X-Jaman-Device": d,
            "X-Jaman-Demo": randomUUID(),
          },
        })
      ).status,
      204,
    );
  const first = randomUUID();
  for (let i = 0; i < 5; i++) await device(first);
  await cmd("scan");
  assert.equal((await list()).total, 0);
  for (let i = 0; i < 4; i++) await device(randomUUID());
  await cmd("scan");
  await cmd("scan");
  const detected = await list("?rule=devices");
  assert.equal(detected.total, 1);
  const id = detected.items[0].id;
  const detail = () => call(admin, path + "/" + id);
  assert.equal((await detail()).signals.length, 5);
  assert(!/deviceKey|tokenHash|fingerprint/i.test(JSON.stringify(await detail())));
  await call("host", path + "/" + id, undefined, 403);
  await cmd("confirmed", { id, revision: 1, publicReason: "Test reason" }, 409);
  const claim = () => cmd("claim", { id, revision: 1 }, null);
  assert.deepEqual((await Promise.all([claim(), claim()])).sort(), [200, 409]);
  await cmd("note", { id, revision: 2 });
  await cmd("confirmed", { id, revision: 3 }, 400);
  await cmd("confirmed", { id, revision: 3, publicReason: "Review available" });
  const mine = await call("guest", "appeals");
  assert.equal(mine.length, 1);
  assert(!/Internal evidence|ReviewerId|signals|device/i.test(JSON.stringify(mine)));
  const appeal = { id, revision: 4, reason: "Different devices belong to me" };
  await call("guest2", "appeals", appeal, 404, "PUT");
  await call("guest", "appeals", appeal, 200, "PUT");
  await call("guest", "appeals", appeal, 409, "PUT");
  const decision = { id, revision: 5, publicReason: "Appeal accepted" };
  await cmd("overturned", decision, 403);
  const role = (operation, revision, body) =>
    call(admin, "admin/roles", { operation, revision, reason: "Assign investigator", ...body }, 200, "PUT");
  await role("create", 0, { name: "Investigator", permissions: ["fraud.read"] });
  const rid = (await call(admin, "admin/roles")).roles.find((r) => r.name === "Investigator").id;
  await role("members", 1, { id: rid, members: ["operator"] });
  await call("operator", path);
  await cmd("overturned", decision, 403, "operator");
  await role("edit", 2, { name: "Investigator", id: rid, permissions: ["fraud.read", "fraud.review"] });
  await cmd("overturned", decision, 200, "operator");
  assert.equal((await call("guest", "appeals"))[0].status, "overturned");
  assert.equal((await detail()).events.length, 6);
  const manual = await cmd("manual", { userId: "host", priority: 1 });
  await cmd("claim", { id: manual, revision: 1 });
  await cmd("release", { id: manual, revision: 2 });
  await cmd("claim", { id: manual, revision: 3 });
  await cmd("dismissed", { id: manual, revision: 4 });
  assert.equal((await list("?q=host&priority=1&status=dismissed")).matches, 1);
  assert.equal((await call("host", "appeals")).length, 0);
  if (!sql) {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(join(cwd, "jaman-demo-v3.db"));
    const booking = db.prepare("SELECT Id,Guest FROM Bookings LIMIT 1").get();
    for (let i = 0; i < 5; i++)
      db.prepare(
        "INSERT INTO Payments (Id,BookingId,AmountIrr,Provider,RequestKey,Status,CreatedUtc) VALUES (?,?,100,'mock',?,'failed',datetime('now'))",
      ).run(randomUUID().toUpperCase(), booking.Id, randomUUID());
    const ids = db
      .prepare("SELECT Id FROM Bookings WHERE Id NOT IN (SELECT BookingId FROM Cancellations) LIMIT 4")
      .all();
    for (const b of ids)
      db.prepare(
        "INSERT INTO Cancellations (Id,BookingId,ActorId,Reason,RefundIrr,CreatedUtc) VALUES (?,?,'guest','test',0,datetime('now'))",
      ).run(randomUUID().toUpperCase(), b.Id);
    db.close();
    await cmd("scan");
    assert.equal((await list("?rule=payments")).total, 1);
    assert.equal(ids.length, 4);
    assert.equal((await list("?rule=cancellations")).total, 1);
  }
  console.log(
    "PASS fraud detection, duplicate suppression, access control, concurrent review, private evidence and independent appeal",
  );
});
