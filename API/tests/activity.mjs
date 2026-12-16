import { isolated } from "./harness.mjs";
import { join } from "node:path";
import assert from "node:assert/strict";
await isolated(async ({ call, cwd, sql }) => {
  const path = "admin/activity",
    read = (suffix = "", actor = "admin", code = 200) => call(actor, path + suffix, undefined, code);
  const download = (filter = {}, reason = "Monthly audit", code = 200, actor = "admin") =>
    call(actor, path + "/export", { filter, reason }, code, "PUT");
  await read("", "guest", 403);
  await read("", "operator", 403);
  await call("admin", "admin/users/guest");
  const first = await read();
  assert.ok(first.items.some((x) => x.action === "session.started"));
  assert.ok(
    first.items.some((x) => x.action === "account.read" && x.target === "guest"),
    JSON.stringify(first),
  );
  assert.ok(first.items.every((x) => x.actorRole === "admin" && x.actorName && x.requestId && x.sessionId));
  assert.equal(first.denied, 1);
  assert.equal((await read("?actorId=guest")).total, 0);
  await read("?page=0", "admin", 400);
  await read("?from=2026-03-19&to=2025-01-01", "admin", 400);
  assert.equal((await read("?to=2000-01-01")).total, 0);
  await call(
    "admin",
    "admin/users/guest2/status",
    { revision: 0, status: "blocked", reason: "Private test reason" },
    200,
    "PUT",
  );
  const row = (await read("?q=guest2")).items.find((x) => x.target === "guest2" && x.revision === 1);
  assert.equal(row.reason, "Private test reason");
  assert.equal((await read("?q=" + row.requestId)).total, 1);
  await download({}, " ", 400);
  const role = (operation, revision, body) =>
    call("admin", "admin/roles", { operation, revision, reason: "Assign auditor", ...body }, 200, "PUT");
  await role("create", 0, { name: "Auditor", permissions: ["audit.read"] });
  const id = (await call("admin", "admin/roles")).roles.find((r) => r.name === "Auditor").id;
  await role("members", 1, { id, members: ["operator"] });
  assert.equal((await read("?q=" + row.requestId, "operator")).items[0].reason, "");
  await download({}, "Check access", 403, "operator");
  await call("admin", "admin/fraud");
  assert.equal((await read("?category=fraud", "operator")).total, 0);
  assert.ok((await read("?category=fraud")).total > 0);
  assert.ok((await call("operator", "workspace")).people.some((p) => p.id === "admin"));
  assert.equal((await read("?from=2021-03-22&to=2021-03-22")).total, 0);
  const csv = await download({ category: "account" });
  assert.ok(
    csv.includes(row.requestId) && !csv.includes("Private test reason") && !csv.includes("audit.read"),
  );
  assert.ok(
    (await read("?category=audit")).items.some(
      (x) => x.action === "audit.export" && x.reason === "Monthly audit",
    ),
  );
  for (let i = 0; i < 8; i++) await read();
  const a = await read(),
    b = await read("?page=2&snapshot=" + encodeURIComponent(a.snapshot));
  assert.equal(a.total, b.total);
  assert.ok(b.items.length && !a.items.some((x) => b.items.some((y) => y.id === x.id)));
  assert.equal((await read("?outcome=denied")).total, 2);
  if (!sql) {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(join(cwd, "jaman-demo-v3.db"));
    assert.throws(() => db.exec("UPDATE AuditEntry SET Reason='changed'"), /Immutable/);
    assert.throws(() => db.exec("DELETE FROM AuditEntry"), /Immutable/);
    db.close();
  }
  console.log("Admin activity checks passed", sql ? "SQL Server" : "SQLite");
});
