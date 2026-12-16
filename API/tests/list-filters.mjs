import assert from "node:assert/strict";
import { isolated } from "./harness.mjs";
await isolated(async ({ call }) => {
  for (const [role, path] of [
    ["admin", "admin/ownership"],
    ["admin", "admin/verification"],
    ["admin", "notifications"],
    ["host", "notifications"],
    ["host", "host/payouts"],
  ]) {
    const list = await call(role, path + "?page=1&q=" + encodeURIComponent("ویلای تست ۱۲۳۴۵۶۷۸۹ ناموجود"));
    assert.equal(list.total, 0, path);
    assert.equal(list.items.length, 0);
    await call(role, path + "?q=" + "a".repeat(101), undefined, 400);
  }
  assert.equal(
    (await call("admin", "admin/users/host?action=nonexistent&resource=12345678")).activityCount,
    0,
  );
  await call("host", "host/payouts?status=unknown", undefined, 400);
  await call("host", "host/payouts?from=2026-03-20&to=2026-03-19", undefined, 400);
  await call("guest", "host/payouts?status=paid", undefined, 403);
  await call("host", "admin/ownership?q=villa", undefined, 403);
  console.log("PASS ownership, verification, inbox and payout filters, limits and authorization");
});
