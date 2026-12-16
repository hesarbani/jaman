import { isolated } from "./harness.mjs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
await isolated(async ({ call }) => {
  const path = "admin/notifications";
  const read = (id) => call("admin", path + "?id=" + id);
  const inbox = (key) => call(key, "notifications");
  const prefs = (key, offers) => call(key, "notifications", { action: "preferences", offers }, 200, "PUT");
  const draft = (id, extra = {}) =>
    call(
      "admin",
      path,
      {
        id,
        action: "draft",
        title: "test delivery",
        body: "internal test",
        reason: "testing",
        audience: "guest",
        template: "general.v1",
        revision: 0,
        ...extra,
      },
      200,
      "PUT",
    );
  const send = (id, fingerprint, expected = 200, extra = {}) =>
    call(
      "admin",
      path,
      { id, action: "send", revision: 1, reason: "testing", fingerprint, confirm: true, ...extra },
      expected,
      "PUT",
    );
  await call("guest", path, undefined, 403);
  await call("operator", path, undefined, 403);
  const id = randomUUID();
  await draft(id);
  const preview = await read(id);
  assert.equal(preview.eligible, 2);
  await send(id, "wrong", 409);
  await send(id, preview.fingerprint, 400, { confirm: false });
  assert.deepEqual(
    (await Promise.all([send(id, preview.fingerprint, null), send(id, preview.fingerprint, null)])).sort(),
    [200, 409],
  );
  assert.equal((await read(id)).rows[0].delivered, 2);
  assert.equal(
    (await inbox("host")).items.some((x) => x.title === "test delivery"),
    false,
  );
  const items = (await inbox("guest")).items.filter((x) => x.title === "test delivery");
  assert.equal(items.length, 1);
  for (const who of ["guest2", "guest"]) {
    await call(who, "notifications", { action: "read", id: items[0].id }, 200, "PUT");
    assert.equal((await read(id)).rows[0].read, who === "guest" ? 1 : 0);
  }
  const other = randomUUID();
  await draft(other, { scheduledUtc: new Date(Date.now() + 3600000).toISOString() });
  await send(other, (await read(other)).fingerprint);
  await send(other, "", 200, { revision: 2, action: "cancel" });
  assert.equal((await read(other)).rows[0].message.state, "cancelled");
  const offer = randomUUID();
  await draft(offer, { template: "offer.v1", scheduledUtc: new Date(Date.now() + 6000).toISOString() });
  assert.equal((await read(offer)).eligible, 0);
  await prefs("guest", true);
  const old = (await read(offer)).fingerprint;
  await prefs("guest2", true);
  await send(offer, old, 409);
  await send(offer, (await read(offer)).fingerprint);
  await prefs("guest", false);
  for (let i = 0; i < 24 && (await read(offer)).rows[0].message.state === "scheduled"; i++)
    await new Promise((r) => setTimeout(r, 1000));
  const row = (await read(offer)).rows[0];
  assert.equal(row.targeted, 2);
  assert.equal(row.delivered, 1);
  assert.ok((await inbox("guest2")).items.some((n) => n.kind === "broadcast.offer.v1"));
  assert.ok(!(await inbox("guest")).items.some((n) => n.kind === "broadcast.offer.v1"));
  console.log(
    "PASS preview, deduplication, private inbox, read receipts, cancellation, consent and scheduled delivery",
  );
});
