import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { isolated } from "./harness.mjs";

await isolated(async ({ call }) => {
  const route = "admin/locations";
  const save = (x, status = 200) => call("admin", route, x, status, "PUT");
  const create = (level, name, parentId = null) => ({
    level,
    name,
    parentId,
    id: randomUUID(),
    action: "create",
    published: true,
    revision: 0,
    reason: "آزمون مدیریت مقصد",
  });
  const p = create("province", "استان آزمایشی"),
    c = create("city", "شهر آزمایشی", p.id),
    d = {
      ...create("district", "باغ سبز", c.id),
      slug: "green",
      latitude: 34.112345,
      longitude: 51.345,
      published: false,
    };
  await call("host", route, undefined, 403);
  await call("operator", route, p, 403, "PUT");
  await save(p);
  await save(c);
  await save({ ...d, latitude: 94 }, 400);
  await save({ ...d, parentId: randomUUID() }, 400);
  await save(d);
  await save(create("city", "شهر  آزمايشي", p.id), 409);
  await save({ ...create("district", "بلوار شمالی", c.id), slug: "GREEN" }, 409);
  const detail = () => call("admin", route + "?level=district&id=" + d.id);
  const row = async () => (await detail()).rows.find((x) => x.id === d.id);
  assert.equal((await row()).visible, false);
  const stay = {
    title: "ویلا سبز",
    city: c.name,
    cityId: c.id,
    districtId: d.id,
    kind: "ویلا",
    description: "شرح اقامتگاه",
    capacity: 3,
    picture: 0,
    rateIrr: 100000,
  };
  await call("host", "stays", stay, 400);
  const enable = { ...d, action: "edit", revision: 1, published: true };
  assert.deepEqual((await Promise.all([save(enable, null), save(enable, null)])).sort(), [200, 409]);
  const other = create("city", "شهر دوم", p.id);
  await save(other);
  await call("host", "stays", { ...stay, city: other.name, cityId: other.id }, 400);
  const id = await call("host", "stays", stay);
  const listing = async (actor) => (await call(actor, "workspace")).stays.find((x) => x.id === id);
  await call("admin", "stays/" + id + "/review", {
    status: "published",
    version: (await listing("host")).version,
    reason: "بررسی اقامتگاه",
  });
  const guest = await call("guest", "workspace");
  assert(!JSON.stringify(guest).includes("34.112345"));
  assert.equal((await listing("guest")).district, d.name);
  const booking = {
    stayId: id,
    version: (await listing("guest")).version,
    arrival: guest.today,
    departure: new Date(Date.parse(guest.today) + 86400000).toISOString().slice(0, 10),
    guests: 2,
    expectedIrr: 100000,
  };
  const booked = await call("guest", "bookings", booking);
  await save({ ...enable, revision: 2, parentId: other.id }, 409);
  await save({ ...c, action: "edit", revision: 1, name: "شهر جدید" });
  assert.equal((await listing("guest")).city, "شهر جدید");
  await save({ ...p, action: "edit", revision: 1, published: false });
  assert.equal((await row()).visible, false);
  assert.equal((await row()).published, true);
  assert.equal(await listing("guest"), undefined);
  assert((await call("guest", "workspace")).bookings.some((b) => b.id === booked));
  await call("guest", "bookings", { ...booking, version: (await listing("host")).version }, 409);
  await save({ ...p, action: "edit", revision: 2 });
  assert.equal((await listing("guest")).province, p.name);
  assert.equal((await row()).stays, 1);
  assert.equal((await detail()).history.length, 2);
  console.log(
    "Location access, hierarchy, validation, concurrency, publication, booking retention and history passed",
  );
});
