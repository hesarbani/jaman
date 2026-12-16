import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { isolated } from "./harness.mjs";

await isolated(async ({ call }) => {
  const route = "admin/amenities";
  const save = (x, status = 200) => call("admin", route, x, status, "PUT");
  const item = {
    id: randomUUID(),
    name: "میز پینگ پنگ",
    action: "create",
    published: true,
    revision: 0,
    category: "entertainment",
    icon: "game",
    sortOrder: 1,
    reason: "آزمون امکانات اقامتگاه",
  };
  const second = { ...item, id: randomUUID(), name: "میز بیلیارد", published: false };
  await call("host", route, undefined, 403);
  await call("operator", route, item, 403, "PUT");
  await save({ ...item, sortOrder: -1 }, 400);
  await save({ ...item, icon: "unknown" }, 400);
  await save({ ...item, category: "wrong" }, 400);
  await save({ ...item, reason: "" }, 400);
  await save(item);
  await save(second);
  await save({ ...item, id: randomUUID(), name: "ميز  پینگ پنگ" }, 409);
  const detail = () => call("admin", route + "?id=" + item.id);
  const row = async () => (await detail()).rows.find((x) => x.id === item.id);
  const edit = { ...item, action: "edit", revision: 1, name: "میز تنیس" };
  assert.deepEqual((await Promise.all([save(edit, null), save(edit, null)])).sort(), [200, 409]);
  const stay = {
    title: "ویلا سبز",
    city: "رامسر",
    kind: "ویلا",
    description: "شرح اقامتگاه",
    capacity: 3,
    picture: 0,
    rateIrr: 100000,
  };
  for (const amenityIds of [[item.id, item.id], [second.id], [randomUUID()]])
    await call("host", "stays", { ...stay, amenityIds }, 400);
  const id = await call("host", "stays", { ...stay, amenityIds: [item.id] });
  const listing = async (actor) => (await call(actor, "workspace")).stays.find((x) => x.id === id);
  const update = async (fields) =>
    call(
      "host",
      "stays/" + id,
      { ...stay, version: (await listing("host")).version, ...fields },
      200,
      "PUT",
    );
  await update({});
  assert.deepEqual((await listing("host")).amenityIds, [item.id]);
  await call("admin", "stays/" + id + "/review", {
    status: "published",
    version: (await listing("host")).version,
    reason: "بررسی اقامتگاه",
  });
  assert.deepEqual((await listing("guest")).amenityIds, [item.id]);
  assert.equal((await row()).stays, 1);
  await save({ ...edit, revision: 2, published: false });
  assert.deepEqual((await listing("guest")).amenityIds, []);
  assert(!(await call("guest", "workspace")).amenities.some((x) => x.id === item.id));
  await update({ amenityIds: [] });
  assert.equal((await row()).stays, 1);
  await save({ ...edit, revision: 3 });
  assert.deepEqual((await listing("host")).amenityIds, [item.id]);
  assert.equal((await detail()).listings[0].id, id);
  await update({ amenityIds: [] });
  assert.equal((await row()).stays, 0);
  assert.equal((await detail()).history.length, 4);
  console.log(
    "PASS amenities, access, duplicates, concurrent update, stay assignment, legacy client, publication, audit",
  );
});
