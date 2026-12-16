import { isolated } from "./harness.mjs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
await isolated(async ({ call }) => {
  const route = "host/listings",
    id = randomUUID(),
    raw = Buffer.alloc(480 * 320 * 3, 40);
  raw.fill(149, 10000, 50000);
  const pixels = raw.toString("base64");
  const fields = {
    title: "ویلای آزمون",
    kind: "ویلا",
    description: "آزمون پیش‌نویس",
    city: "رامسر",
    address: "نشانی خصوصی",
    latitude: 36.917962,
    longitude: 50.648021,
    capacity: 5,
    baseCapacity: 3,
    bedrooms: 2,
    baths: 1,
    beds: 2,
    rateIrr: 400000,
    arrival: "14:00",
    departure: "11:00",
    rules: "رعایت سکوت",
  };
  const initial = { id, action: "save", step: 2, revision: 0, fields };
  const change = (v = {}, status = 200, actor = "host") =>
    call(actor, route, { ...initial, ...v }, status, "PUT");
  await change({}, 403, "guest");
  await change({ images: ["AQ=="] }, 400);
  await change({ bankId: randomUUID() }, 400);
  await change();
  await change({}, 409);
  await call("host2", route + "?id=" + id, undefined, 404);
  await change({ revision: 1 }, 404, "host2");
  assert.equal((await call("host", route + "?id=" + id)).plan.fields.address, fields.address);
  assert.equal((await call("host", route)).drafts.length, 1);
  assert(!(await call("admin", "workspace")).stays.some((s) => s.title === fields.title));
  const submit = { action: "submit", step: 9, revision: 1, confirm: true };
  await change(submit, 400);
  await change({ ...submit, images: [pixels], confirm: false }, 400);
  await change({ ...submit, images: [pixels], fields: { ...fields, baseCapacity: 7 } }, 400);
  for (const invalid of [{ latitude: 91 }, { longitude: -181 }, { latitude: null }])
    await change({ ...submit, images: [pixels], fields: { ...fields, ...invalid } }, 400);
  const { stayId } = await change({ ...submit, images: [pixels] });
  await change({ ...submit, images: [pixels] }, 409);
  const photo = "listing-photo?stayId=" + stayId + "&index=0";
  await call("host2", photo, undefined, 404);
  await call("guest", photo, undefined, 404);
  assert.equal((await call("admin", photo)).pixels, pixels);
  const find = async (role) => (await call(role, "workspace")).stays.find((x) => x.id === stayId);
  const pending = await find("admin");
  assert.equal(pending.details.latitude, fields.latitude);
  assert.equal(pending.details.longitude, fields.longitude);
  assert.equal(pending.details.address, fields.address);
  await call("admin", "stays/" + stayId + "/review", {
    status: "published",
    version: pending.version,
    reason: "تأیید آزمایشی",
  });
  const published = await find("guest");
  assert.equal(published.details.rules, fields.rules);
  assert(!published.details.address);
  assert(published.details.latitude == null && published.details.longitude == null);
  assert.equal((await call("guest", photo)).pixels, pixels);
  const edit = { id: randomUUID(), stayId, version: published.version, images: [pixels] };
  await change(edit);
  assert(await find("guest"));
  await change({ ...edit, ...submit, fields: { ...fields, title: "ویرایش اقامتگاه" } });
  assert(!(await find("guest")));
  assert.equal((await find("host")).title, "ویرایش اقامتگاه");
  const second = { id: randomUUID() };
  await change(second);
  await change({ ...second, revision: 1, action: "delete", confirm: true });
  assert.equal((await call("host", route)).drafts.length, 0);
  console.log(
    "PASS listing draft, isolation, validation, atomic submission, media, guest privacy, edit and discard",
  );
});
