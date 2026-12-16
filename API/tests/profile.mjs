import { isolated } from "./harness.mjs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
await isolated(async ({ call }) => {
  const path = "host/profile";
  const original = await call("host", path);
  const other = await call("host2", path);
  const avatar = Buffer.alloc(96 * 96 * 3, 110).toString("base64");
  const data = {
    revision: original.revision,
    confirm: true,
    businessName: "باغ آفتاب",
    email: "owner@example.test",
    bio: "معرفی مجموعه اقامتی",
    languages: ["en", "fa"],
    hostingSince: 1399,
    avatar,
    photoAction: "replace",
  };
  const change = (fields = {}, status = 200) => call("host", path, { ...data, ...fields }, status, "PUT");
  for (const role of ["admin", "guest", "operator"]) {
    await call(role, path, undefined, 403);
    await call(role, path, data, 403, "PUT");
  }
  for (const fields of [
    { confirm: false },
    { email: "bad" },
    { hostingSince: original.year + 1 },
    { cityId: randomUUID() },
    { languages: ["fa", "fa"] },
    { languages: ["xx"] },
    { bio: "x".repeat(1501) },
    { avatar: "AQ==" },
    { userId: "host2" },
    { verifiedUtc: "2020-01-01" },
    { phone: "09000000000" },
  ])
    await change(fields, 400);
  const saved = await change();
  assert.equal(saved.revision, original.revision + 1);
  await change({}, 409);
  const profile = await call("host", path);
  assert.equal(profile.avatar, avatar);
  assert.equal(profile.email, data.email);
  assert.equal(profile.businessName, data.businessName);
  assert.deepEqual(profile.languages, ["fa", "en"]);
  assert.equal(profile.changes.length, 1);
  assert(!JSON.stringify(profile.changes).includes(data.email));
  assert(!JSON.stringify(profile).includes("providerToken"));
  assert.equal((await call("host", "workspace")).hostAvatar, avatar);
  assert.equal((await call("host2", path)).revision, other.revision);
  assert(!(await call("guest", "workspace")).hostAvatar);
  assert.equal((await change({ revision: saved.revision })).revision, saved.revision);
  const writes = await Promise.all(
    ["first", "second"].map((bio) =>
      change({ revision: saved.revision, bio, avatar: null, photoAction: "keep" }, null),
    ),
  );
  assert.deepEqual(writes.sort(), [200, 409]);
  await change({ revision: saved.revision + 1, avatar: null, photoAction: "remove" });
  assert.equal((await call("host", path)).avatar, null);
  console.log("PASS owner profile isolation, edit, avatar, validation, audit and concurrent writes");
});
