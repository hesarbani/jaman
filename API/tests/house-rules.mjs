import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { isolated } from "./harness.mjs";
await isolated(async ({ call }) => {
  const item = {
    id: randomUUID(),
    name: "صندلی کودک نمونه",
    category: "general",
    action: "create",
    published: true,
    revision: 0,
    icon: "check",
    sortOrder: 1,
    reason: "آزمون انتخاب امکانات",
  };
  await call("admin", "admin/amenities", item, 200, "PUT");
  const stay = {
    title: "ویلای ساحلی نمونه",
    description: "اقامتگاه آزمایشی",
    kind: "ویلا",
    city: "رامسر",
    picture: 0,
    capacity: 4,
    rateIrr: 400000,
  };
  const stayId = await call("host", "stays", stay),
    other = await call("host", "stays", stay),
    route = "host/house-rules";
  const get = (id = stayId, who = "host", status = 200) =>
    call(who, route + "?stayId=" + id, undefined, status);
  const state = await get();
  const rules = {
    arrival: "14:30",
    departure: "11:00",
    visitors: false,
    pets: true,
    smoking: false,
    parties: false,
    shoesOff: true,
    quietStart: "22:00",
    quietEnd: "07:30",
    rules: "رعایت نظافت",
  };
  const values = {
    stayId,
    version: state.version,
    revision: 0,
    rules,
    amenityIds: [item.id],
    confirm: true,
  };
  const put = (v = {}, status = 200, who = "host") => call(who, route, { ...values, ...v }, status, "PUT");
  await get(stayId, "guest", 403);
  await get(stayId, "host2", 404);
  await put({}, 404, "host2");
  await put({}, 403, "admin");
  for (const v of [
    { confirm: false },
    { amenityIds: [randomUUID()] },
    { amenityIds: [item.id, item.id] },
    { rules: { ...rules, quietEnd: null } },
    { rules: { ...rules, quietStart: rules.quietEnd } },
    { rules: { ...rules, arrival: "25:00" } },
    { rules: { ...rules, rules: "A".repeat(1001) } },
  ])
    await put(v, 400);
  const saved = await put();
  await put({}, 409);
  assert.equal((await get()).rules.quietEnd, "07:30");
  assert(!(await get(other)).rules);
  const find = async (role, id = stayId) => (await call(role, "workspace")).stays.find((s) => s.id === id);
  assert(!(await find("guest")));
  const pending = await find("admin");
  assert(pending.houseRules.pets);
  assert.deepEqual(pending.amenityIds, [item.id]);
  await call("admin", "stays/" + stayId + "/review", {
    status: "published",
    version: saved.version,
    reason: "تأیید امکانات و قوانین",
  });
  const pub = await find("guest");
  assert(pub.houseRules.shoesOff);
  assert.equal(pub.houseRules.visitors, false);
  const fields = {
    ...stay,
    ...rules,
    baseCapacity: 2,
    address: "نشانی آزمایشی",
    baths: 1,
    amenityIds: [item.id],
  };
  const draft = {
    id: randomUUID(),
    step: 4,
    action: "save",
    revision: 0,
    stayId,
    version: pub.version,
    fields,
  };
  await call("host", "host/listings", draft, 200, "PUT");
  const update = {
    planId: draft.id,
    revision: 1,
    version: pub.version,
    amenityIds: [],
    rules: { ...rules, pets: false },
  };
  await put({ ...update, amenityIds: [randomUUID()] }, 400);
  assert((await put(update)).draft);
  assert((await find("guest")).houseRules.pets);
  assert.deepEqual((await find("guest")).amenityIds, [item.id]);
  const edited = await get();
  assert.equal(edited.rules.pets, false);
  assert.deepEqual(edited.amenityIds, []);
  const raw = Buffer.alloc(480 * 320 * 3, 40);
  raw[30] = 70;
  const f = (await call("host", "host/listings?id=" + draft.id)).plan.fields;
  await call(
    "host",
    "host/listings",
    {
      ...draft,
      fields: { ...f, captions: ["نمای بیرونی"] },
      images: [raw.toString("base64")],
      action: "submit",
      revision: 2,
      step: 9,
      confirm: true,
    },
    200,
    "PUT",
  );
  const current = await get();
  assert(!current.draft);
  assert(!current.rules.pets);
  assert.equal(current.rules.quietStart, "22:00");
  await put({ planId: current.planId, revision: current.revision, version: current.version });
  assert((await find("admin")).houseRules.pets);
  console.log(
    "PASS owner amenities and house rules: isolation, validation, version, legacy stay, approval and draft",
  );
});
