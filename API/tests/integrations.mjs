import { isolated } from "./harness.mjs";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import assert from "node:assert/strict";
const a = randomUUID(),
  b = randomUUID();
const hits = [];
let allowB = false,
  deny = false;
const provider = createServer((req, res) => {
  const key = req.headers.authorization;
  hits.push([req.url, key]);
  if (req.url === "/redirect") {
    res.writeHead(302, { Location: "/must-not-follow" });
    res.end();
    return;
  }
  if (req.url === "/slow") {
    setTimeout(() => res.end(), 1700);
    return;
  }
  res.writeHead(!deny && (key === "Bearer " + a || (allowB && key === "Bearer " + b)) ? 200 : 403);
  res.end("provider-private-body");
});
await new Promise((r) => provider.listen(0, "127.0.0.1", r));
const server = "http://127.0.0.1:" + provider.address().port;
for (const [service, path] of [
  ["sms", "health"],
  ["email", "redirect"],
  ["push", "slow"],
  ["storage", "health?query=invalid"],
]) {
  const prefix = "Integrations__" + service + "__sandbox__";
  process.env[prefix + "HealthUrl"] = server + "/" + path;
  process.env[prefix + "KeyA"] = a;
  process.env[prefix + "KeyB"] = b;
}
try {
  await isolated(async ({ call }) => {
    const path = "admin/integrations";
    const read = async (service = "sms", mode = "sandbox") => {
      const data = await call("admin", path + "?service=" + service + "&mode=" + mode);
      for (const secret of [a, b, server, "provider-private-body", "configStamp"])
        assert(!JSON.stringify(data).includes(secret));
      return data;
    };
    const act = (action, revision, extra = {}, status = 200) =>
      call(
        "admin",
        path,
        {
          service: "sms",
          mode: "sandbox",
          action,
          revision,
          confirm: true,
          reason: "test action",
          ...extra,
        },
        status,
        "PUT",
      );
    await call("guest", path, undefined, 403);
    await call("operator", path, undefined, 403);
    await call(
      "host",
      path,
      { service: "sms", mode: "sandbox", action: "test", confirm: true, reason: "test action" },
      403,
      "PUT",
    );
    assert.equal((await call("admin", path)).rows.length, 6);
    await act("test", 0, { mode: "production" }, 409);
    await act("test", 0, { service: "unknown" }, 400);
    await act("test", 0, { service: "storage" }, 409);
    await act("configure", 0, { intervalMinutes: 3, timeoutSeconds: 40 }, 400);
    await act("test", 0, { confirm: false }, 400);
    assert.equal(hits.length, 0);
    await act("configure", 0, { intervalMinutes: 20, timeoutSeconds: 3 });
    await act("test", 1, { url: server + "/must-not-follow" });
    assert.equal((await read()).rows[0].result, "ok");
    await act("enable", 2);
    await act("rotate", 3);
    const failed = await read();
    assert.equal(failed.rows[0].slot, "A");
    assert.equal(failed.rows[0].enabled, true);
    assert.equal(failed.history[0].result, "denied");
    allowB = true;
    await act("rotate", 4);
    await act("rotate", 4, {}, 409);
    assert.equal((await read()).rows[0].slot, "B");
    await act("test", 5);
    assert.equal(hits.at(-1)[1], "Bearer " + b);
    await act("disable", 6);
    assert.equal((await read()).rows[0].enabled, false);
    await act("test", 0, { service: "email" });
    assert.equal((await read("email")).rows[0].result, "redirect");
    assert(!hits.some(([url]) => url === "/must-not-follow"));
    await act("configure", 0, { service: "push", intervalMinutes: 20, timeoutSeconds: 1 });
    await act("test", 1, { service: "push" });
    assert.equal((await read("push")).rows[0].result, "timeout");
    deny = true;
    for (let r = 7; r < 10; r++) await act("test", r);
    await act("test", 10, {}, 409);
    assert.ok((await read()).rows[0].retryUtc);
    assert.deepEqual(
      (
        await Promise.all([
          act("configure", 10, { timeoutSeconds: 5, intervalMinutes: 10 }, null),
          act("configure", 10, { timeoutSeconds: 7, intervalMinutes: 20 }, null),
        ])
      ).sort(),
      [200, 409],
    );
    console.log(
      "PASS six providers, scope, redaction, timeout, circuit, redirect blocking, safe rotation and concurrency",
    );
  });
} finally {
  provider.closeAllConnections();
  provider.close();
}
