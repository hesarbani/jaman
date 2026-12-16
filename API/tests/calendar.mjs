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
  const rows = async () => (await workspace()).nightLimits.filter((r) => r.stayId === s.id);
  const change = async (action, indexes, extra = {}, status = 200, who = "host") => {
    const list = await rows();
    return call(
      who,
      "host/calendar",
      {
        stayId: s.id,
        version: s.version,
        action,
        days: indexes.map((i) => ({
          night: day(i),
          revision: list.find((x) => x.night === day(i))?.revision,
        })),
        ...extra,
      },
      status,
      "PUT",
    );
  };
  const reason = "تعمیرات اختصاصی";
  await change("block", [3], { reason }, 403, "guest");
  await change("block", [3], { reason }, 404, "host2");
  await change("block", [-1], { reason }, 400);
  await change("block", [3, 3], { reason }, 400);
  await change("block", [3], {}, 400);
  await change("capacity", [3], { capacity: 6 }, 400);
  await change("capacity", [3, 4], { capacity: 2 });
  await change("block", [3], { reason });
  await change("open", [3], { days: [{ night: day(3) }] }, 409);
  assert(!(await workspace("guest")).nightLimits);
  assert(!(await workspace("host2")).nightLimits.some((x) => x.stayId === s.id));
  const search = (i, n) =>
    call("guest", "unavailable?arrival=" + day(i) + "&departure=" + day(i + 1) + "&guests=" + n);
  assert((await search(3, 1)).includes(s.id));
  assert(!(await search(4, 2)).includes(s.id));
  assert((await search(4, 3)).includes(s.id));
  const booking = (i, n, unit = s) => ({
    stayId: unit.id,
    version: unit.version,
    arrival: day(i),
    departure: day(i + 1),
    guests: n,
  });
  await call("guest", "bookings/quote", booking(3, 1), 409, "PUT");
  await call("guest", "bookings", booking(3, 1), 409);
  await call("guest", "bookings", booking(4, 3), 409);
  await call("guest", "bookings", booking(2, 5));
  await change("open", [3]);
  assert.equal((await rows()).find((r) => r.night === day(3)).capacity, 2);
  const reservation = await call("guest", "bookings", booking(3, 2));
  await call("guest", "bookings", booking(3, 4, other));
  await change("block", [3, 5], { reason }, 409);
  assert(!(await rows()).some((x) => x.night === day(5)));
  await call("host", "bookings/" + reservation, { status: "confirmed", reason: "تأیید" });
  await change("capacity", [3, 5], { capacity: 1 }, 409);
  await call("host", "bookings/" + reservation, { status: "cancelled", reason: "لغو آزمایشی" });
  await change("block", [3], { reason });
  await change("reset", [3]);
  assert(!(await search(3, 5)).includes(s.id));
  await change("default", [4]);
  assert(!(await search(4, 5)).includes(s.id));
  const race = await Promise.all([
    change("block", [8], { reason }, null),
    call("guest", "bookings", booking(8, 1), null),
  ]);
  assert.deepEqual(race.sort(), [200, 409]);
  console.log(
    "PASS owner calendar, isolation, limits, block, reopen, search, checkout boundary, atomic batch, concurrency",
  );
});
