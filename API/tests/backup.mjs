import { isolated } from "./harness.mjs";
import { randomUUID } from "node:crypto";
import { mkdtempSync, renameSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const dir = mkdtempSync(join(tmpdir(), "jaman-backup-"));
process.env.Backup__Directory = dir;
const scheduled = process.argv.includes("--scheduled");
process.env.Backup__IntervalHours = scheduled ? "24" : "0";
await isolated(async ({ call, sql }) => {
  const path = "admin/backup";
  const request = (body, status = 200) => call("admin", path, body, status, "PUT");
  const prepare = (action, sourceId) => ({ action, sourceId, reason: "isolated SQL test" });
  const confirm = (id) => ({ action: "confirm", id, confirm: true, code: id.slice(0, 6) });
  await call("guest", path, undefined, 403);
  await call("operator", path, undefined, 403);
  await call("operator", path, prepare("full"), 403, "PUT");
  const first = await call("admin", path);
  assert.equal(first.enabled, sql);
  if (scheduled && sql) {
    for (let i = 0; i < 30; i++) {
      const rows = (await call("admin", path + "?history=true")).data.rows;
      if (rows[0]?.state === "done") {
        assert.equal(rows[0].actorId, null);
        await new Promise((resolve) => setTimeout(resolve, 5000));
        assert.equal((await call("admin", path + "?history=true")).data.total, 1);
        console.log("PASS scheduled backup and duplicate prevention");
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw Error("automatic backup failed");
  }
  assert.equal(first.data.count, 0);
  await request(prepare("delete"), 400);
  await request({ ...prepare("full"), confirm: true }, 400);
  if (!sql) {
    await request(prepare("full"), 409);
    console.log("PASS disabled backup on SQLite");
    return;
  }
  const history = async () => (await call("admin", path + "?history=true")).data.rows;
  async function execute(kind, sourceId, expected = "done") {
    const { id } = await request(prepare(kind, sourceId));
    await request({ ...confirm(id), code: "invalid" }, 400);
    const queued = await request(confirm(id));
    assert.equal(queued.state, "queued");
    await request(confirm(id), 409);
    for (let i = 0; i < 80; i++) {
      await new Promise((resolve) => setTimeout(resolve, 750));
      const row = (await history()).find((x) => x.id === id);
      if (row && ["done", "failed"].includes(row.state)) {
        console.log(kind, row.state, row.failure, row.target);
        assert.equal(row.state, expected);
        assert(!("sessionId" in row));
        return row;
      }
    }
    throw Error("backup timeout");
  }
  await request(prepare("test", randomUUID()), 404);
  const full = await execute("full");
  assert(full.bytes > 0);
  await request(prepare("restore", full.id), 409);
  await execute("test", full.id);
  const older = await request(prepare("test", full.id));
  await execute("test", full.id);
  const restored = await execute("restore", full.id);
  assert.match(restored.target, /^JamanRecovery_[0-9a-f]{32}$/);
  const file = join(dir, "jaman-" + full.id.replaceAll("-", "") + ".bak");
  renameSync(file, file + ".missing");
  await request(confirm(older.id));
  for (let i = 0; i < 60; i++) {
    const row = (await history()).find((x) => x.id === older.id);
    if (row?.state === "failed") break;
    await new Promise((resolve) => setTimeout(resolve, 750));
  }
  assert.equal((await history())[0].state, "failed");
  assert.equal((await call("admin", path)).data.rows[0].test, "failed");
  await request(prepare("restore", full.id), 409);
  assert.equal((await call("admin", path)).data.count, 1);
  console.log("PASS real backup, verify, drill, restore, missing media, repeat prevention");
});
