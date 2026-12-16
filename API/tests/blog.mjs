import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { isolated } from "./harness.mjs";

await isolated(async ({ call, url }) => {
  const path = "admin/blog";
  const put = (data, status = 200) => call("admin", path, { reason: "بررسی نسخه", ...data }, status, "PUT");
  const category = (title, parentId = null) => ({
    id: randomUUID(),
    revision: 0,
    action: "category",
    title,
    slug: title,
    parentId,
  });
  const get = async (query = "") => {
    const r = await fetch(url + "blog" + query);
    assert.equal(r.status, 200);
    return r.json();
  };
  await call("guest", path, undefined, 403);
  const a = category("شمال"),
    b = category("رامسر", a.id);
  await put(a);
  await put(b);
  await put({ ...a, revision: 1, parentId: b.id }, 400);
  await put({ ...a, revision: 1, action: "remove" }, 409);
  await put({ ...a, id: randomUUID() }, 409);
  const post = {
    id: randomUUID(),
    revision: 0,
    kind: "post",
    action: "draft",
    title: "راهنمای رامسر",
    slug: "سفر-رامسر",
    categoryId: b.id,
    content: { body: "## جنگل\n[نمونه](/pages/missing)", seoTitle: "مقاله", description: "سفر شمال" },
  };
  await put({ ...post, slug: "x/y" }, 400);
  await put({ ...post, content: { ...post.content, canonical: "bad" } }, 400);
  await put(post);
  assert.equal((await get()).rows.length, 0);
  await put(post, 409);
  assert.equal((await call("admin", path + "?id=" + post.id)).selected.content.body, post.content.body);
  await put({ action: "publish", id: post.id, revision: 1 });
  await put({ ...post, revision: 2, title: "خصوصی" });
  const query = "?kind=post&slug=" + encodeURIComponent(post.slug);
  const live = await get(query);
  assert.equal(live.title, post.title);
  assert(!("actorId" in live));
  assert.equal(live.content.seoTitle, "مقاله");
  assert.deepEqual((await call("admin", path + "?audit=true"))[0].links, ["/pages/missing"]);
  assert.equal((await get("/map")).rows.length, 1);
  await put({
    ...post,
    revision: 3,
    action: "publish",
    publishUtc: new Date(Date.now() + 3600000).toISOString(),
    title: "آینده",
  });
  assert.equal((await get(query)).title, post.title);
  await put({ ...post, revision: 4, action: "trash" });
  assert.equal((await fetch(url + "blog" + query)).status, 404);
  await put({ id: post.id, action: "restore", revision: 5, source: 1 });
  assert.equal((await get()).rows.length, 0);
  await put({ ...post, kind: "page", categoryId: null, id: randomUUID(), action: "publish", noIndex: true });
  assert.equal((await get()).rows[0].noIndex, true);
  assert.equal((await get("/map")).rows.length, 0);
  console.log(
    "PASS blog category tree, public visibility, permissions, scheduling, revisions, metadata and pages",
  );
});
