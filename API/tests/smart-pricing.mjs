import assert from "node:assert/strict";
import { isolated } from "./harness.mjs";
await isolated(async ({ call }) => {
  const workspace = (who = "host") => call(who, "workspace");
  const create = async (who, rateIrr, title, kind = "ویلا", capacity = 5, publish = true) => {
    const id = await call(who, "stays", {
      title,
      description: "آزمون تحلیل رقبا",
      kind,
      city: "رامسر",
      picture: 0,
      capacity,
      rateIrr,
    });
    const find = async () => (await workspace(who)).stays.find((s) => s.id === id);
    if (publish)
      await call("admin", "stays/" + id + "/review", {
        status: "published",
        version: (await find()).version,
        reason: "نمونه آزمون",
      });
    return find();
  };
  const mine = await create("host", 600000, "خانه اول");
  await create("host", 990000, "خانه دوم");
  const a = await create("host2", 500000, "نمونه اول");
  await create("host2", 700000, "نمونه دوم");
  await create("host2", 700000, "پیش نویس", "ویلا", 5, false);
  await create("host2", 710000, "ظرفیت بزرگ", "ویلا", 10);
  await create("host2", 720000, "نوع متفاوت", "کلبه");
  const blocked = await create("host2", 730000, "مسدود");
  const today = (await workspace()).today,
    day = (i) => new Date(Date.parse(today) + i * 86400000).toISOString().slice(0, 10);
  await call(
    "host2",
    "host/calendar",
    {
      stayId: blocked.id,
      version: blocked.version,
      days: [{ night: day(2) }],
      action: "block",
      reason: "تعمیرات",
    },
    200,
    "PUT",
  );
  const price = async (patch) =>
    call(
      "host2",
      "stays/" + a.id + "/rate",
      { version: (await workspace("host2")).stays.find((s) => s.id === a.id).version, ...patch },
      200,
      "PUT",
    );
  await price({ start: day(1), end: day(3), occasion: "آزمون", priority: 3, rateIrr: 800000 });
  await price({ start: day(1), rateIrr: 900000 });
  const stayId = mine.id;
  const current = async () => (await workspace()).stays.find((s) => s.id === stayId).version;
  const set = async (patch) =>
    call("host", "stays/" + stayId + "/rate", { version: await current(), ...patch }, 200, "PUT");
  await set({ start: day(4), end: day(6), rateIrr: 850000, occasion: "نوروز", priority: 3 });
  await set({ start: day(5), rateIrr: 900000 });
  await call(
    "host",
    "host/calendar",
    { stayId, version: await current(), days: [{ night: day(6) }], action: "block", reason: "تعمیرات" },
    200,
    "PUT",
  );
  await call("guest", "bookings", {
    stayId,
    version: await current(),
    arrival: day(7),
    departure: day(8),
    guests: 1,
  });
  const q = {
    stayId,
    start: today,
    nights: 8,
    minToman: 61000,
    maxToman: 75000,
    strategy: "premium",
    keepDaily: true,
  };
  const preview = (patch = {}, code = 200, who = "host") =>
    call(who, "host/pricing/suggest", { ...q, ...patch }, code, "PUT");
  await preview({}, 403, "guest");
  await preview({}, 404, "host2");
  for (const v of [
    { nights: 31 },
    { start: day(-1) },
    { maxToman: 60000 },
    { minToman: 0 },
    { strategy: "auto" },
    { after: 1 },
  ])
    await preview(v, 400);
  const p = await preview();
  assert.equal(p.rows[0].market.median, 700000);
  assert.equal(p.rows[1].market.median, 730000);
  assert.equal(p.rows[2].market.median, null);
  assert.equal(p.rows[4].after, 750000);
  assert.equal(p.rows[4].limited, true);
  assert.deepEqual(
    p.rows.slice(5).map((x) => x.result),
    ["protected", "blocked", "reserved"],
  );
  assert.equal((await preview({ keepDaily: false })).rows[5].anchor, 850000);
  const rate = async (n) =>
    (await workspace()).dailyRates.find((x) => x.stayId === stayId && x.night === day(n))?.rateIrr;
  assert.equal(await rate(4), undefined);
  const apply = (patch = {}, code = 200) =>
    call(
      "host",
      "host/pricing/confirm",
      { ...q, selected: [day(4)], confirm: true, stamp: p.stamp, ...patch },
      code,
      "PUT",
    );
  await apply({ confirm: false }, 400);
  for (const n of [5, 6, 7, 9]) await apply({ selected: [day(n)] }, 400);
  await apply({ maxToman: 79000 }, 409);
  await price({ start: day(1), rateIrr: 600000 });
  await apply({}, 409);
  const fresh = await preview();
  const race = await Promise.all([
    apply({ stamp: fresh.stamp }, null),
    apply({ stamp: fresh.stamp }, null),
  ]);
  assert.deepEqual(race.sort(), [200, 409]);
  assert.equal(await rate(4), 750000);
  assert.equal(await rate(3), undefined);
  assert.equal(await rate(5), 900000);
  const quote = await call(
    "guest",
    "bookings/quote",
    { stayId, version: await current(), arrival: day(4), departure: day(5), guests: 1 },
    200,
    "PUT",
  );
  assert.equal(quote.totalIrr, 750000);
  assert.equal((await preview({ keepDaily: false })).rows[4].result, "same");
  console.log("PASS smart pricing");
});
