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
  const q = {
    stayId: mine.id,
    start: today,
    nights: 3,
    guests: 2,
    area: "city",
    sameKind: true,
    similarCapacity: true,
  };
  const path = "host/competitors",
    read = (patch = {}, code = 200, who = "host") =>
      call(who, path + "?" + new URLSearchParams({ ...q, ...patch }), undefined, code);
  const r = await read();
  assert.equal(r.peers.length, 2);
  assert.equal(r.medianIrr, 716666);
  assert.deepEqual(
    r.series.map((x) => x.medianIrr),
    [600000, 800000, 750000],
  );
  assert(!JSON.stringify(r).includes("host2"));
  assert.equal((await read({ nights: 2 })).peers.length, 3);
  assert.equal((await read({ sameKind: false, similarCapacity: false })).peers.length, 4);
  await read({ stayId: a.id }, 404);
  for (const who of ["guest", "admin"]) await read({}, 403, who);
  for (const patch of [{ nights: 31 }, { start: day(-1) }, { guests: 6 }, { area: "invalid" }])
    await read(patch, 400);
  const save = (code = 200) => call("host", path, { query: q, fingerprint: r.fingerprint }, code, "PUT");
  assert.equal((await save()).saved, true);
  assert.equal((await save()).history.length, 1);
  assert.equal((await read({ stayId: a.id }, 200, "host2")).history.length, 0);
  await price({ start: day(1), rateIrr: 910000 });
  await save(409);
  assert.equal((await read()).history[0].medianIrr, r.medianIrr);
  console.log("PASS competitor analysis");
});
