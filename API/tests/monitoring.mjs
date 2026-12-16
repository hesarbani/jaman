import { isolated } from "./harness.mjs";
import assert from "node:assert/strict";
await isolated(async ({ call }) => {
  const path = "admin/monitoring";
  await call("guest", path, undefined, 403);
  await call("operator", path, undefined, 403);
  await call("admin", path + "?minutes=31", undefined, 400);
  const ack = {
    id: "00000000-0000-0000-0000-000000000001",
    revision: 1,
    note: "monitor test",
    confirm: true,
  };
  await call("operator", path, ack, 403, "PUT");
  await call("admin", path, { ...ack, confirm: false }, 400, "PUT");
  await call("admin", path, ack, 409, "PUT");
  await call("guest", "admin/integrations?service=private-value", undefined, 403);
  for (const minutes of [5, 15, 60]) {
    const data = await call("admin", path + "?minutes=" + minutes);
    assert.equal(data.db.ready, true);
    assert.equal(data.workers.length, 4);
    assert.equal(data.traffic.points.length, minutes);
    assert(data.traffic.errors.some((e) => e.route.endsWith("/admin/integrations") && e.status === 403));
    assert(!JSON.stringify(data).includes("private-value"));
    assert(!data.traffic.errors.some((e) => e.route.includes("monitoring")));
  }
  console.log("PASS monitoring access, queues, windows and request privacy");
});
