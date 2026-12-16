import { isolated } from "./harness.mjs";
import assert from "node:assert/strict";
await isolated(async ({ call }) => {
  const id = await call("guest", "tickets", {
    subject: "test",
    text: "test ticket",
    department: "booking",
  });
  const route = "tickets/" + id;
  const read = (key, status) => call(key, route, undefined, status);
  const post = (key, action, revision, extra = {}, status) =>
    call(key, route, { action, revision, text: "sample " + action, ...extra }, status);
  await read("host", 404);
  await read("guest2", 404);
  await read("operator", 403);
  await post("guest", "claim", 1, {}, 403);
  await post("admin", "claim", 1);
  const due = (await read("admin")).ticket.dueUtc;
  await post("admin", "note", 2, { text: "private data" });
  await post("admin", "transfer", 3, { department: "finance", text: "internal handoff" });
  assert.equal((await read("admin")).ticket.dueUtc, due);
  await post("admin", "priority", 4, { priority: "urgent" });
  await post("admin", "reply", 5, { attachment: "YWJjZA==" }, 400);
  await post("admin", "reply", 5);
  const guest = await read("guest");
  assert.equal(guest.ticket.dueUtc, null);
  assert.equal(guest.ticket.assigneeId, null);
  assert.equal(guest.entries.length, 2);
  assert.doesNotMatch(JSON.stringify(guest), /private data|internal handoff/);
  assert.equal((await read("admin")).entries.length, 6);
  assert.deepEqual(
    (
      await Promise.all([post("guest", "follow", 6, {}, null), post("guest", "follow", 6, {}, null)])
    ).sort(),
    [200, 409],
  );
  assert.ok((await read("guest")).ticket.dueUtc);
  await post("admin", "reply", 7);
  await post("admin", "close", 8);
  await post("guest", "follow", 9, {}, 403);
  await post("guest", "reopen", 9);
  assert.equal((await read("admin")).ticket.state, "open");
  assert.equal((await read("guest")).entries.filter((x) => x.action === "reply").length, 2);
  console.log(
    "PASS ticket isolation, private notes, assignment, SLA, concurrency, multiple replies, close and reopen",
  );
});
