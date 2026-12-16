import { isolated } from "./harness.mjs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
await isolated(async ({ call, url }) => {
  const id = randomUUID(),
    path = "admin/content";
  const save = (action, revision, extra = {}, status = 200) =>
    call("admin", path, { id, action, revision, reason: "editor test", ...extra }, status, "PUT");
  const value = { title: "first page", body: "page content", kind: "article", slot: "home", position: 2 };
  const live = async (q = "slot=home") => {
    const res = await fetch(url + "content?" + q);
    assert.equal(res.status, 200);
    return await res.json();
  };
  await call("guest", path, undefined, 403);
  await call("operator", path, undefined, 403);
  await call("host", path, { id, action: "draft", value, reason: "test", revision: 0 }, 403, "PUT");
  for (const v of [
    { link: "//outside.invalid", label: "test" },
    { kind: "banner" },
    { image: "YWJjZA==" },
    { position: -1 },
    { startUtc: "2030-01-03T00:00:00Z", endUtc: "2030-01-02T00:00:00Z" },
  ])
    await save("draft", 0, { value: { ...value, ...v } }, 400);
  await save("draft", 0, { value });
  assert.equal((await live()).length, 0);
  await save("publish", 1);
  const [page] = await live("id=" + id);
  assert.equal(page.title, value.title);
  assert.equal(page.actorId, undefined);
  assert.equal(page.reason, undefined);
  await save("draft", 2, { value: { ...value, title: "later title", startUtc: "2100-01-01T00:00:00Z" } });
  await save("publish", 3);
  assert.equal((await live())[0].title, value.title);
  await save("archive", 4);
  assert.equal((await live()).length, 0);
  await save("restore", 5, { source: 1 });
  assert.equal((await live()).length, 0);
  await save("publish", 6);
  assert.equal((await live()).length, 1);
  await save("draft", 7, { value: { ...value, endUtc: "2000-01-01T00:00:00Z" } });
  await save("publish", 8, {}, 400);
  assert.deepEqual(
    (await Promise.all([save("draft", 8, { value }, null), save("draft", 8, { value }, null)])).sort(),
    [200, 409],
  );
  assert.equal((await call("admin", path + "?id=" + id)).rows.length, 9);
  console.log("PASS content access, validation, public scope, scheduling, archive, rollback, concurrency");
});
