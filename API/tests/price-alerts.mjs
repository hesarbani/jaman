import assert from "node:assert/strict";

import { isolated } from "./harness.mjs";
import { join } from "node:path";

await isolated(async ({ call, cwd, sql }) => {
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

  const path = "guest/price-alerts";
  const trip = {
    stayId: stay.id,
    version: stay.version,
    arrival: day(4),
    departure: day(6),
    guests: 2,
    expectedIrr: 200000,
  };
  const save = (c, status = 200, who = "guest") => call(who, path, c, status, "PUT");
  const create = { action: "create", trip, targetIrr: 170000 };
  await save(create, 403, "host");
  await save({ ...create, targetIrr: 200000 }, 400);
  await save({ ...create, trip: { ...trip, expectedIrr: 1 } }, 409);
  const id = await save(create);
  await save(create, 409);
  const get = async () => (await call("guest", path)).find((x) => x.id === id);
  const act = async (action, other = {}) =>
    save({ id, revision: (await get()).revision, action, ...other });
  const events = () => call("guest", path + "?history=" + id);
  await call("guest2", path + "?history=" + id, undefined, 404);
  await save({ action: "delete", id, revision: 1 }, 404, "guest2");
  const current = async () => (await call("host", "workspace")).stays.find((x) => x.id === stay.id);
  const change = async (rateIrr) =>
    call(
      "host",
      "stays/" + stay.id + "/rate",
      { version: (await current()).version, start: day(4), rateIrr },
      200,
      "PUT",
    );
  const notices = async () =>
    (await call("guest", "notifications")).items.filter((n) => n.kind === "price.drop").length;
  await change(90000);
  await act("check");
  assert.equal((await get()).currentIrr, 190000);
  assert.equal(await notices(), 0);
  await change(70000);
  const check = { id, action: "check", revision: (await get()).revision };
  const result = await Promise.all([save(check, null), save(check, null)]);
  assert.deepEqual(result.sort(), [200, 409]);
  assert.equal(await notices(), 1);
  assert.equal((await events())[0].kind, "notified");
  await act("check");
  assert.equal(await notices(), 1);
  await act("pause");
  await change(60000);
  await save({ id, revision: (await get()).revision, action: "check" }, 409);
  assert.equal(await notices(), 1);
  await act("resume");
  assert.equal(await notices(), 2);
  await act("target", { targetIrr: 140000 });
  await change(50000);
  await act("check");
  assert.equal(await notices(), 2);
  await act("target", { targetIrr: null });
  assert.equal(await notices(), 3);
  if (!sql && process.argv.includes("--worker")) {
    await change(40000);
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(join(cwd, "jaman-demo-v3.db"));
    db.prepare("UPDATE PriceAlerts SET CheckedUtc='2020-01-01' WHERE Id=?").run(id.toUpperCase());
    db.close();
    for (let i = 0; i < 36 && (await notices()) === 3; i++) await new Promise((r) => setTimeout(r, 2000));
    assert.equal(await notices(), 4);
    console.log("PASS scheduled price drop");
  }
  const count = await notices();
  await call("guest2", "bookings", {
    ...trip,
    version: (await current()).version,
    expectedIrr: (await get()).currentIrr,
  });
  await act("check");
  assert.equal((await get()).currentIrr, null);
  assert.equal(await notices(), count);
  await act("delete");
  assert.equal(await get(), undefined);
  await call("guest", path + "?history=" + id, undefined, 404);
  console.log("PASS price alerts, thresholds, privacy, pause, recovery, deduplication and availability");
});
