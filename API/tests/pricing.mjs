import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { isolated } from "./harness.mjs";
await isolated(async ({ call }) => {
  const workspace = (who = "host") => call(who, "workspace");
  const create = async () => {
    const id = await call("host", "stays", {
      title: "ویلای تقویم",
      description: "آزمون تقویم",
      kind: "ویلا",
      city: "رامسر",
      picture: 0,
      capacity: 5,
      rateIrr: 400000,
    });
    const find = async () => (await workspace()).stays.find((s) => s.id === id);
    await call("admin", "stays/" + id + "/review", {
      status: "published",
      version: (await find()).version,
      reason: "آزمون تقویم",
    });
    return find();
  };
  const s = await create(),
    other = await create(),
    today = (await workspace()).today;
  const day = (i) => new Date(Date.parse(today) + i * 86400000).toISOString().slice(0, 10);
  const route = "host/pricing",
    a = s.id,
    b = other.id;
  const latest = async (id) => (await workspace()).stays.find((x) => x.id === id);
  const price = async (values) =>
    call("host", "stays/" + a + "/rate", { version: (await latest(a)).version, ...values }, 200, "PUT");
  await price({ start: day(5), end: day(7), occasion: "تعطیلات", priority: 3, rateIrr: 500000 });
  await price({ start: day(5), rateIrr: 600000 });
  const input = {
    stayIds: [a, b],
    nights: [4, 5, 6, 7, 8].map(day),
    mode: "percent",
    value: 10,
    maxToman: 62000,
  };
  const preview = (patch = {}, code = 200, who = "host") =>
    call(who, route + "/preview", { ...input, ...patch }, code, "PUT");
  const apply = (patch, code = 200) => call("host", route, { ...input, ...patch }, code, "PUT");
  const rate = async (id, n) =>
    (await workspace()).dailyRates.find((x) => x.stayId === id && x.night === day(n))?.rateIrr;
  await preview({}, 403, "guest");
  await preview({}, 404, "host2");
  for (const bad of [
    { nights: [day(-1)] },
    { nights: [day(1), day(1)] },
    { stayIds: [a, a] },
    { value: -100 },
    { minToman: 70000 },
    { mode: "amount", value: -41000 },
    { mode: "fixed", value: 0 },
  ])
    await preview(bad, 400);
  const draft = {
    id: randomUUID(),
    stayId: a,
    version: (await latest(a)).version,
    action: "save",
    step: 1,
    revision: 0,
    fields: { title: "پیش‌نویس میزبان" },
  };
  await call("host", "host/listings", draft, 200, "PUT");
  const initial = await preview();
  await apply({}, 409);
  const block = () =>
    call(
      "host",
      "host/calendar",
      { stayId: a, version: initialVersion, days: [{ night: day(7) }], action: "block", reason: "تعمیرات" },
      200,
      "PUT",
    );
  const initialVersion = (await latest(a)).version;
  await block();
  await apply({ stamp: initial.stamp }, 409);
  assert.equal(await rate(b, 4), undefined);
  const booking = async (id, n) => ({
    stayId: id,
    version: (await latest(id)).version,
    arrival: day(n),
    departure: day(n + 1),
    guests: 1,
  });
  await call("guest", "bookings", await booking(a, 8));
  assert.equal(
    (await preview({ keepDaily: true })).rows.find((r) => r.stayId === a && r.night === day(5)).result,
    "protected",
  );
  const v = await preview();
  const rows = v.rows.filter((r) => r.stayId === a);
  assert.deepEqual(
    rows.map((x) => x.after),
    [440000, 620000, 550000, 400000, 400000],
  );
  assert(rows[1].limited);
  assert.deepEqual(
    rows.map((x) => x.result),
    ["change", "change", "change", "blocked", "reserved"],
  );
  assert.equal(await rate(a, 4), undefined);
  await apply({ stamp: v.stamp });
  await apply({ stamp: v.stamp }, 409);
  assert.equal(await rate(b, 7), 440000);
  assert.equal(await rate(a, 7), undefined);
  const quote = async (n) =>
    (await call("guest", "bookings/quote", await booking(a, n), 200, "PUT")).totalIrr;
  assert.equal(await quote(6), 550000);
  const reset = { mode: "reset", value: null, maxToman: null };
  await apply({ ...reset, stamp: (await preview(reset)).stamp });
  assert.equal(await quote(6), 500000);
  assert.equal(await rate(a, 5), undefined);
  const fixed = { mode: "fixed", value: 33000 };
  const plan = await preview(fixed);
  const race = await Promise.all([
    apply({ ...fixed, stamp: plan.stamp }, null),
    apply({ ...fixed, stamp: plan.stamp }, null),
  ]);
  assert.deepEqual(race.sort(), [200, 409]);
  assert.equal(await quote(6), 330000);
  const adjust = { mode: "amount", value: -5000, minToman: 30000 };
  await apply({ ...adjust, stamp: (await preview(adjust)).stamp });
  assert.equal(await quote(6), 300000);
  const updated = (await call("host", "host/listings?id=" + draft.id)).plan;
  assert.equal(updated.originalVersion, (await latest(a)).version);
  assert.equal(updated.fields.title, draft.fields.title);
  await call(
    "host",
    "host/listings",
    { ...draft, version: updated.originalVersion, revision: updated.revision },
    200,
    "PUT",
  );
  console.log(
    "PASS multi-stay bulk pricing, preview, stale data, occupied, limits, seasonal fallback, quotes, race",
  );
});
