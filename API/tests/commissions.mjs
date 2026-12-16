import { isolated } from "./harness.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
process.env.Finance__CommissionEnabled = "true";
await isolated(async ({ call, sql }) => {
  const path = "admin/commissions";
  const list = (q = "", key = "admin", code = 200) => call(key, path + q, undefined, code);
  const change = (v, code = 200, key = "admin") =>
    call(key, path, { reason: "Commission verification", ...v }, code, "PUT");
  for (const role of ["operator", "host", "guest"]) await list("", role, 403);
  const role = (operation, revision, body) =>
    call("admin", "admin/roles", { operation, revision, reason: "Assign reviewer", ...body }, 200, "PUT");
  await role("create", 0, {
    name: "Commission reviewer",
    permissions: ["commissions.read", "commissions.approve"],
  });
  const rid = (await call("admin", "admin/roles")).roles.find((r) => r.name === "Commission reviewer").id;
  await role("members", 1, { id: rid, members: ["operator"] });
  const id = await call("host", "stays", {
    city: "رامسر",
    kind: "ویلا",
    capacity: 3,
    description: "آزمون قرارداد",
    title: "ویلای قرارداد",
    rateIrr: 5000000,
    picture: 1,
  });
  const stay = (await call("admin", "workspace")).stays.find((x) => x.id === id);
  await call("admin", "stays/" + id + "/review", {
    status: "published",
    version: stay.version,
    reason: "Published",
  });
  const { stays, today } = await call("guest", "workspace");
  const version = stays.find((x) => x.id === id).version;
  const day = (n) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
  const book = (n, key = randomUUID()) =>
    call(
      "guest",
      "bookings",
      { stayId: id, version, arrival: day(n), departure: day(n + 1), guests: 2 },
      200,
      "POST",
      key,
    );
  const scope = "stay:" + id.replaceAll("-", "");
  const proposal = (scope, rateBps, revision = 0, extra = {}) => ({
    id: randomUUID(),
    action: "propose",
    scope,
    rateBps,
    revision,
    contract: "Contract " + revision,
    startsOn: today,
    ...extra,
  });
  const approve = (p, code = 200, key = "operator") => change({ id: p.id, action: "approve" }, code, key);
  const preview = (s = scope, amount = 10005, date = today) =>
    list("/preview?" + new URLSearchParams({ scope: s, amountIrr: amount, day: date }));
  assert.equal((await preview()).feeIrr, null);
  await book(10);
  const main = proposal("global", 1000);
  await change({ ...main, rateBps: 10001 }, 400);
  await change({ ...main, minIrr: "30", maxIrr: "20" }, 400);
  await change({ ...main, startsOn: day(-1) }, 400);
  await change(main, 403, "operator");
  await change(main);
  await change(main);
  await change(proposal("global", 500, 1), 409);
  await approve(main, 403, "admin");
  assert.equal((await list("?status=pending")).page.total, 1);
  assert.equal((await preview()).feeIrr, null);
  await approve(main);
  await approve(main);
  assert.equal((await preview()).feeIrr, "1001");
  const key = randomUUID();
  const original = await book(12, key);
  assert.equal(await book(12, key), original);
  const owner = proposal("host:host", 800, 0, { minIrr: "1000", maxIrr: "2000" });
  await change(owner);
  await approve(owner);
  assert.equal((await preview()).feeIrr, "1000");
  assert.equal((await preview(scope, 10000000)).feeIrr, "2000");
  const unit = proposal(scope, 350, 0, { endsOn: day(4) });
  await change(unit);
  await approve(unit);
  assert.equal((await preview(scope, 10000, day(4))).feeIrr, "350");
  assert.equal((await preview(scope, 10000, day(5))).feeIrr, "1000");
  const newer = await book(14);
  const next = proposal(scope, 0, 1, { startsOn: day(6) });
  await change(next);
  await approve(next);
  assert.equal((await preview(scope, 10000, day(6))).feeIrr, "0");
  assert.equal((await list("?status=scheduled")).page.total, 1);
  const inherit = proposal(scope, null, 2, { inherit: true });
  await change(inherit);
  await approve(inherit);
  assert.equal((await preview()).feeIrr, "1000");
  assert.equal((await list("?status=superseded")).page.total, 2);
  const replacement = proposal("global", 500, 1);
  await change(replacement);
  await change({ action: "cancel", id: replacement.id });
  const failed = proposal("global", 800, 2);
  await change(failed);
  await change({ action: "reject", id: failed.id }, 200, "operator");
  await approve(failed, 409);
  const report = (await list("?report=true&from=" + today + "&to=" + today)).page;
  assert.equal(report.total, 2);
  const download = (actor, code) =>
    call(actor, path + "/export", { filter: { page: 1 }, reason: "Export check" }, code, "PUT");
  await download("operator", 403);
  assert.equal(
    Buffer.from(await download("admin", 200), "base64")
      .subarray(0, 2)
      .toString(),
    "PK",
  );
  assert.equal(report.items.find((x) => x.bookingId === original).feeIrr, "500000");
  assert.equal(report.items.find((x) => x.bookingId === newer).netIrr, "4825000");
  await call("guest", "bookings/" + newer, { status: "cancelled", reason: "test cancel" });
  assert.equal((await list("?report=true&status=cancelled")).page.total, 1);
  assert(
    (await call("admin", "admin/activity?category=commission")).items.some(
      (x) => x.action === "commission.approve",
    ),
  );
  console.log(
    "PASS commission versions, permissions, bounds, precedence, snapshot, cancellation",
    sql ? "SQL" : "SQLite",
  );
});
