import assert from "node:assert/strict";
import { isolated } from "./harness.mjs";
import { randomUUID } from "node:crypto";
await isolated(async ({ call }) => {
  const route = "host/listings";
  const fields = {
    title: "ویلای ساحلی نمونه",
    description: "اقامتگاه آزمایشی",
    kind: "ویلا",
    city: "رامسر",
    picture: 0,
    capacity: 4,
    rateIrr: 400000,
  };
  const stayId = await call("host", "stays", fields);
  const find = async (role = "host") => (await call(role, "workspace")).stays.find((x) => x.id === stayId);
  const first = await find();
  const px = (v, n = 480 * 320 * 3) => {
    const a = Buffer.alloc(n, v);
    a[20] = 245;
    return a.toString("base64");
  };
  const a = px(40),
    b = px(20),
    pan = px(70, 720 * 360 * 3);
  const load = async () => (await call("host", route + "?stayId=" + stayId)).plan;
  const input = {
    action: "gallery",
    stayId,
    version: first.version,
    confirm: true,
    images: [a, b, pan],
    captions: ["مرکزی", "اتاق"],
    panorama: true,
  };
  const change = (v = {}, status = 200, who = "host") =>
    call(who, route, { ...input, ...v }, status, "PUT");
  await change({}, 403, "guest");
  await change({}, 404, "host2");
  for (const invalid of [
    { confirm: false },
    { images: [a, a, pan] },
    { images: [b, pan] },
    { images: [] },
    { captions: ["x".repeat(121), "a"] },
    { fields },
    { images: [a, b, "AA=="] },
  ])
    await change(invalid, 400);
  const result = await change();
  assert(result.submitted);
  await change({}, 409);
  const plan = await load(),
    after = await find();
  assert.deepEqual(plan.images, [a, b, pan]);
  assert.equal(after.rateIrr, first.rateIrr);
  assert.equal(after.status, "pending");
  const ref = { id: plan.id, revision: plan.revision, version: after.version };
  await change(ref, 400);
  const photo = "listing-photo?stayId=" + stayId + "&index=0";
  await call("guest", photo, undefined, 404);
  await change({ ...ref, images: [b, a], panorama: false, captions: ["اتاق", "مرکزی"] });
  const pending = await find("admin");
  assert.equal(pending.details.captions[0], "اتاق");
  await call("admin", "stays/" + stayId + "/review", {
    status: "published",
    version: pending.version,
    reason: "تأیید آگهی",
  });
  assert.equal((await call("guest", photo)).pixels, b);
  const version = (await find()).version,
    draft = {
      id: randomUUID(),
      stayId,
      version,
      step: 3,
      action: "save",
      revision: 0,
      fields: { ...fields, title: "ویرایش ناتمام" },
    };
  await call("host", route, draft, 200, "PUT");
  const saved = await change({ id: draft.id, version, revision: 1 });
  assert(!saved.submitted);
  const edited = await load();
  assert.equal(edited.step, 3);
  assert.equal(edited.fields.title, draft.fields.title);
  assert.equal((await find("guest")).title, first.title);
  assert.equal((await call("guest", photo)).pixels, b);
  console.log("PASS gallery ownership, image validation, captions, ordering, moderation, draft isolation");
});
