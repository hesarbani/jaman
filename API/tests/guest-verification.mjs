import assert from "node:assert/strict";
import { isolated } from "./harness.mjs";
process.env.Otp__TestMode = "true";
await isolated(async ({ call }) => {
  const path = "guest/verification",
    queue = "admin/verification";
  const login = async (phone) => {
    const req = await call("", "auth/otp/request", { phone });
    return (await call("", "auth/otp/verify", { phone, code: req.demoCode, challenge: req.challenge }))
      .token;
  };
  const a = await login("09121112345"),
    b = await login("09121116789");
  const read = (who = a) => call(who, path);
  const edit = async (who = a, patch = {}, code = 200) =>
    call(
      who,
      "guest/profile",
      {
        displayName: "مسافر نمونه",
        firstName: "مسافر",
        lastName: "آزمایشی",
        birth: "1370/04/12",
        revision: (await read(who)).revision,
        photoAction: "keep",
        confirm: true,
        ...patch,
      },
      code,
      "PUT",
    );
  const buffer = Buffer.alloc(1200000, 40);
  buffer[0] = 77;
  const data = {
    nationalId: "1234567891",
    kind: "national",
    consent: true,
    pixels: buffer.toString("base64"),
  };
  const send = async (patch = {}, code = 200, who = a) =>
    call(who, path, { ...data, revision: (await read(who)).revision, ...patch }, code, "PUT");
  await send({}, 400);
  await edit();
  await edit(b);
  for (const who of ["host", "admin"]) {
    await call(who, path, undefined, 403);
    await call(who, path, data, 403, "PUT");
  }
  for (const patch of [
    { revision: 0 },
    { consent: false },
    { pixels: "AA==" },
    { nationalId: "0000000000" },
    { kind: "unknown" },
    { userId: "guest2" },
  ])
    await send(patch, patch.revision === 0 ? 409 : 400);
  const revision = (await read()).revision;
  assert.deepEqual(
    (await Promise.all([send({ revision }, null), send({ revision }, null)])).sort(),
    [200, 409],
  );
  const state = await read(),
    id = state.history[0].id;
  assert.equal(state.history[0].status, "pending");
  assert(!JSON.stringify(state).includes(data.nationalId));
  assert.equal((await read(b)).history.length, 0);
  await edit(a, { firstName: "جدید" }, 409);
  const list = await call("admin", queue + "?role=guest");
  assert(list.items.some((x) => x.id === id && x.role === "guest"));
  assert(!(await call("admin", queue + "?role=host")).items.some((x) => x.id === id));
  assert(!JSON.stringify(list).includes(data.nationalId));
  const review = (id, action, proof, code = 200, who = "admin") =>
    call(
      who,
      queue,
      {
        id,
        action,
        reason: action === "reject" ? "تصویر خوانا نیست" : "تطبیق اطلاعات",
        confirm: true,
        proof,
      },
      code,
      "PUT",
    );
  await review(id, "view", null, 403, b);
  await review(id, "approve", null, 403);
  const view = await review(id, "view");
  assert.equal(view.details.pixels, data.pixels);
  assert.equal(view.details.birth, "1370/04/12");
  await review(id, "reject", view.proof);
  assert.equal((await read()).history[0].reason, "تصویر خوانا نیست");
  await edit(a, { firstName: "اصلاح" });
  const next = (await send({ kind: "birth" })).id;
  await review(next, "approve", view.proof, 403);
  await review(next, "approve", (await review(next, "view")).proof);
  assert((await read()).verifiedUtc);
  assert.equal((await read()).history.length, 2);
  assert.equal((await call(a, "guest/profile")).verification, "approved");
  await send({}, 409);
  await edit(a, { birth: "1370/04/13" }, 409);
  await review(next, "view", null, 409);
  const other = (await send({}, 200, b)).id;
  await review(other, "approve", (await review(other, "view")).proof, 409);
  assert(!(await read(b)).verifiedUtc);
  console.log(
    "PASS guest evidence, isolation, races, admin review, correction, approval and duplicate national ID",
  );
});
