import { isolated } from "./harness.mjs";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const key = randomUUID(),
  hits = [];
let values = [120],
  slow = false;
const server = createServer(async (req, res) => {
  let body = "";
  for await (const part of req) body += part;
  hits.push({ body, key: req.headers.authorization });
  if (slow) await new Promise((r) => setTimeout(r, 1100));
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ values }));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
Object.assign(process.env, {
  Ai__Models__fast__Name: "model-v1",
  Ai__Models__fast__Key: key,
  Ai__Models__fast__Url: "http://127.0.0.1:" + server.address().port,
  Ai__Models__fast__CostToman: "50",
});
try {
  await isolated(async ({ call }) => {
    const path = "admin/ai",
      read = (suffix = "") => call("admin", path + suffix);
    const command = (action, body = {}, status = 200) =>
      call(
        "admin",
        path,
        { feature: "price", action, revision: 1, reason: "private note", confirm: true, ...body },
        status,
        "PUT",
      );
    const settings = {
      revision: 0,
      model: "fast",
      enabled: true,
      dailyLimit: 10,
      budget: 150,
      timeoutMs: 500,
    };
    const price = { category: "high", min: 90, max: 130, value: 100 };
    await call("guest", path, undefined, 403);
    await call("operator", path, undefined, 403);
    await call("operator", path, { action: "configure", feature: "price" }, 403, "PUT");
    assert.equal((await read()).rows.length, 4);
    await command("run", { revision: 0, ...price }, 409);
    await command("configure", { ...settings, model: "unknown" }, 400);
    await command("configure", { ...settings, confirm: false }, 400);
    await command("configure", settings);
    await command("configure", settings, 409);
    await command("run", { ...price, category: "ignore rules" }, 400);
    const run = await command("run", price);
    assert.equal(run.status, "ok");
    assert(run.result.includes("120"));
    assert(!hits[0].body.includes("private note"));
    assert.equal(hits[0].key, "Bearer " + key);
    const review = { id: run.id, score: 5 };
    await command("approve", review);
    await command("reject", review, 409);
    values = [9999999];
    const invalid = await command("run", price);
    assert.equal(invalid.status, "invalid");
    assert(!invalid.result.includes("9999999"));
    await command("approve", { ...review, id: invalid.id }, 409);
    slow = true;
    assert.equal((await command("run", price)).status, "timeout");
    await command("run", price, 409);
    assert.equal(hits.length, 3);
    const page = await read("?feature=price&filter=errors");
    assert.equal(page.history.total, 2);
    const usage = page.rows.find((x) => x.feature === "price").usage;
    assert.equal(usage.cost, 150);
    assert.equal(usage.rating, 5);
    assert(!JSON.stringify(page).includes(key));
    for (const [feature, category, value] of [
      ["trip", "culture", 2],
      ["ticket", "booking", 1],
      ["risk", "login", 5],
    ]) {
      await command("configure", { ...settings, model: "local", dailyLimit: 1, budget: 0, feature });
      const statuses = await Promise.all(
        [1, 2].map(() => command("run", { feature, category, value }, null)),
      );
      assert.deepEqual(statuses.sort(), [200, 409]);
    }
    assert.equal((await read("?filter=waiting")).history.total, 3);
    assert.equal(hits.length, 3);
    slow = false;
    values = ["never display this string"];
    await command("configure", { ...settings, budget: 400, revision: 1 });
    for (const status of ["invalid", "invalid", "limited"]) {
      const bad = await command("run", { ...price, revision: 2 });
      assert.equal(bad.status, status);
      assert(!JSON.stringify(bad).includes(values[0]));
    }
    assert.equal(hits.length, 5);
    await command("configure", { ...settings, revision: 2, enabled: false });
    await command("run", { ...price, revision: 3 }, 409);
    const audit = await call("admin", "admin/activity?category=ai&q=ai.approve");
    assert(audit.items.some(x => x.action === "ai.approve"));
    console.log("PASS AI access, privacy, structured validation, fallback, quotas, concurrency and review");
  });
} finally {
  server.closeAllConnections();
  server.close();
}
