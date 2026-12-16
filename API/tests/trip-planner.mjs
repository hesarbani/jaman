import assert from "node:assert/strict";

import { isolated } from "./harness.mjs";
import { randomUUID } from "node:crypto";

await isolated(async ({ call }) => {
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

  const path = "guest/trip-planner";
  const input = {
    city: stay.city,
    kind: stay.kind,
    guests: 2,
    arrival: day(4),
    departure: day(6),
    style: "nature",
    pace: "full",
    amenities: [],
    budgetIrr: 200000,
  };
  const command = (data, status = 200, who = "guest") => call(who, path, data, status, "PUT");
  const plan = (extra = {}, status = 200) =>
    command({ action: "plan", input: { ...input, ...extra } }, status);
  await call("host", path, undefined, 403);
  await command({ action: "plan", input }, 403, "admin");
  await plan({ guests: 0 }, 400);
  await plan({ arrival: day(-1) }, 400);
  await plan({ departure: day(19) }, 400);
  await plan({ style: "fake" }, 400);
  const a = await plan();
  const best = a.options.find((x) => x.stayId === stay.id);
  assert.equal(best.priceIrr, 200000);
  assert.equal(best.days.length, 3);
  assert.equal(best.days[2].day, day(6));
  assert.deepEqual((await plan({ amenities: [randomUUID()] })).options, []);
  assert.equal((await plan({ budgetIrr: 190000 })).options.length, 0);
  assert.equal(
    (await plan({ guests: 4 })).options.some((s) => s.stayId === stay.id),
    false,
  );
  assert.notDeepEqual(
    (await plan({ style: "family", pace: "slow" })).options.find((x) => x.stayId === stay.id).days,
    best.days,
  );
  const save = {
    action: "save",
    input,
    id: randomUUID(),
    stayId: stay.id,
    version: stay.version,
    expectedIrr: 200000,
  };
  await command({ ...save, expectedIrr: 1 }, 409);
  await command(save);
  await command(save);
  assert.equal((await call("guest", path)).length, 1);
  assert.deepEqual(await call("guest2", path), []);
  await command({ action: "delete", id: save.id }, 404, "guest2");
  await call(
    "host",
    "stays/" + stay.id + "/rate",
    { version: stay.version, start: day(4), rateIrr: 50000 },
    200,
    "PUT",
  );
  await command({ ...save, id: randomUUID() }, 409);
  const revised = (await plan()).options.find((x) => x.stayId === stay.id);
  assert.equal(revised.priceIrr, 150000);
  assert.equal((await call("guest", path))[0].plan.option.priceIrr, 200000);
  await call("guest2", "bookings", {
    stayId: stay.id,
    version: revised.version,
    arrival: day(4),
    departure: day(6),
    guests: 1,
    expectedIrr: 150000,
  });
  assert(!(await plan()).options.some((x) => x.stayId === stay.id));
  await command({ action: "delete", id: save.id });
  assert.deepEqual(await call("guest", path), []);
  console.log(
    "PASS trip planning, budget, date rules, availability, daily price, privacy and saved snapshots",
  );
});
