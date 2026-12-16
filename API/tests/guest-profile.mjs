import assert from "node:assert/strict";
import { isolated } from "./harness.mjs";
import { randomUUID } from "node:crypto";
process.env.Otp__TestMode = "true";
await isolated(async ({ call }) => {
  const path = "guest/profile",
    read = (who = "guest") => call(who, path);
  const initial = await read(),
    other = await read("guest2");
  const avatar = Buffer.alloc(96 * 96 * 3, 87).toString("base64");
  const data = {
    displayName: "سحر کوهستان",
    firstName: "سحر",
    lastName: "نمونه",
    birth: "1372/05/10",
    gender: "female",
    email: "personal@example.test",
    preferences: "نزدیک دریا",
    revision: initial.revision,
    confirm: true,
    photoAction: "replace",
    avatar,
    cityId: initial.cities[0]?.id ?? null,
  };
  const change = (patch = {}, code = 200, who = "guest") =>
    call(who, path, { ...data, ...patch }, code, "PUT");
  for (const role of ["host", "admin"]) {
    await call(role, path, undefined, 403);
    await change({}, 403, role);
  }
  for (const patch of [
    { confirm: false },
    { revision: null },
    { displayName: " " },
    { birth: "1400/12/30" },
    { birth: "1560/01/01" },
    { gender: "invalid" },
    { email: "bad" },
    { avatar: "AQ==" },
    { phone: "09000000000" },
    { cityId: randomUUID() },
    { userId: "guest2" },
    { preferences: "x".repeat(501) },
  ])
    await change(patch, 400);
  const { revision } = await change();
  await change({}, 409);
  const p = await read();
  for (const k of [
    "displayName",
    "firstName",
    "lastName",
    "gender",
    "birth",
    "cityId",
    "email",
    "preferences",
    "avatar",
  ])
    assert.equal(p[k], data[k]);
  assert.equal(p.changes.length, 1);
  assert.equal((await change({ revision })).revision, revision);
  assert.deepEqual(await read("guest2"), other);
  assert.equal((await call("guest", "workspace")).me.name, data.displayName);
  for (const value of [p.changes, await call("host", "workspace"), other])
    for (const secret of [data.avatar, data.email, data.birth, data.preferences])
      assert(!JSON.stringify(value).includes(secret));
  const race = await Promise.all(
    ["یک", "دو"].map((preferences) =>
      change({ revision, preferences, photoAction: "keep", avatar: null }, null),
    ),
  );
  assert.deepEqual(race.sort(), [200, 409]);
  await change({ revision: revision + 1, photoAction: "remove", avatar: null, birth: null });
  assert.equal((await read()).avatar, null);
  const phone = "09121111111",
    req = await call("", "auth/otp/request", { phone });
  const { token } = await call("", "auth/otp/verify", {
    phone,
    code: req.demoCode,
    challenge: req.challenge,
  });
  const account = await read(token);
  assert(account.phoneVerified && account.phone.endsWith("1111") && !account.phone.includes(phone));
  await change({ revision: account.revision }, 200, token);
  assert.equal((await read(token)).phone, account.phone);
  console.log("PASS guest profile isolation, validation, OTP, photo, concurrency and audit");
});
