import assert from "node:assert/strict";
import { isolated } from "./harness.mjs";
await isolated(async ({ call }) => {
  const add = () =>
    call("host", "stays", {
      title: "ویلا سبز",
      city: "رامسر",
      kind: "ویلا",
      description: "شرح اقامتگاه",
      capacity: 3,
      picture: 0,
      rateIrr: 100000,
    });
  const stayId = await add(),
    other = await add(),
    path = "host/ownership",
    queue = "admin/ownership";
  const raw = Buffer.alloc(1200000, 245);
  raw.fill(30, 5000, 35000);
  const pixels = raw.toString("base64"),
    body = { stayId, kind: "deed", page: 1, pixels, consent: true };
  const send = (fields = {}, status = 200, actor = "host") =>
    call(actor, path, { ...body, ...fields }, status, "PUT");
  const list = (id = stayId, role = "host", status = 200) =>
    call(role, path + "?stayId=" + id, undefined, status);
  await list(stayId, "guest", 403);
  await list(stayId, "host2", 404);
  await send({}, 404, "host2");
  for (const bad of [
    { kind: "national" },
    { page: 11 },
    { consent: false },
    { pixels: "YQ==" },
    { ownerId: "host2" },
  ])
    await send(bad, 400);
  const doc = await send();
  await send({}, 409);
  assert.equal((await list(other)).items.length, 0);
  const rows = (await list()).items;
  assert.equal(rows.length, 1);
  assert(!rows[0].ciphertext && !rows[0].pixels);
  await call("host", queue, undefined, 403);
  assert((await call("admin", queue)).items.some((x) => x.id === doc.id));
  const review = (id, action, proof, status = 200, role = "admin") =>
    call(role, queue, { id, action, proof, reason: "نمونه بررسی مدرک", confirm: true }, status, "PUT");
  await review(doc.id, "view", null, 403, "operator");
  await review(doc.id, "approve", null, 403);
  const preview = await review(doc.id, "view");
  assert.equal(preview.details.pixels, pixels);
  await review(doc.id, "reject", preview.proof);
  assert.equal((await list()).items[0].reason, "نمونه بررسی مدرک");
  const again = await send();
  await review(again.id, "approve", preview.proof, 403);
  await review(again.id, "approve", (await review(again.id, "view")).proof);
  await review(again.id, "view", null, 409);
  await send({}, 409);
  await send({ page: 2 });
  await send({ stayId: other });
  assert.equal((await list(other)).items.length, 1);
  assert((await list()).items.some((x) => x.status === "approved" && !x.reason));
  console.log(
    "PASS ownership isolation, validation, duplicate prevention, secure review, correction, multiple pages and stays",
  );
});
