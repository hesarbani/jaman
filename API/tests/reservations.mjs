import {isolated} from "./harness.mjs";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import assert from "node:assert/strict";
await isolated(async({call,cwd,sql,url,credentials})=>{
  const read = (k) => call(k, "workspace");
  await call("unknown", "workspace", undefined, 401);
  await call("guest", "health/ready");
  if (!sql) {
    let seed;
    for (let n = 0; n < 40; n++) {
      seed = await read("admin");
      if (seed.bookings.some((b) => b.reason === "مهلت پاسخ مالک به پایان رسید")) break;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    const expired = seed.bookings.find((b) => b.reason === "مهلت پاسخ مالک به پایان رسید");
    assert(expired && expired.status === "cancelled");
    assert(
      !(
        await call("guest", "unavailable?arrival=" + expired.arrival + "&departure=" + expired.departure)
      ).includes(expired.stayId),
    );
    assert(seed.bookings.some((b) => b.status === "confirmed"));
  }
  for (const role of ["guest", "host"]) await call(role, "admin/users/guest", undefined, 403);
  await call("unknown", "admin/users/guest", undefined, 401);
  await call("admin", "admin/users/missing", undefined, 404);
  await call("admin", "admin/users/guest?page=0", undefined, 400);
  const detail = await call("admin", "admin/users/guest");
  assert.equal(detail.id, "guest");
  assert.deepEqual(detail.roles, ["guest"]);
  assert(detail.permissions.includes("guest.workspace"));
  assert.equal(detail.phone, null);
  if (!sql) {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(join(cwd, "jaman-demo-v3.db"));
    try {
      db.prepare("UPDATE Users SET PhoneNormalized=?, Email=? WHERE Id='guest'").run(
        "+989123456789",
        "synthetic@example.test",
      );
      const masked = await call("admin", "admin/users/guest");
      assert(masked.phone.endsWith("6789"));
      assert(masked.email.endsWith("@example.test"));
      assert(!/912345|synthetic/.test(JSON.stringify(masked)));
    } finally {
      db.close();
    }
  }
  assert(!/tokenHash|providerToken|privateObjectKey|subject|keyHash/i.test(JSON.stringify(detail)));
  const ids = [];
  const base = {
    city: "رامسر",
    kind: "ویلا",
    capacity: 4,
    description: "آزمون",
    rateIrr: 5000000,
    picture: 1,
  };
  for (let i = 0; i < 2; i++) {
    const id = await call("host", "stays", { ...base, title: "آزمون " + i });
    ids.push(id);
    assert(!(await read("host2")).stays.some((s) => s.id === id));
    assert(!(await read("guest")).stays.some((s) => s.id === id));
    const s = (await read("admin")).stays.find((s) => s.id === id);
    const review = { status: "published", reason: "تأیید", version: s.version };
    await call("guest", "stays/" + id + "/review", review, 403);
    await call("admin", "stays/" + id + "/review", review);
    await call("admin", "stays/" + id + "/review", review, 409);
  }
  const { stays, today } = await read("guest");
  const day = (n) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
  const request = (i) => ({
    stayId: ids[i],
    version: stays.find((s) => s.id === ids[i]).version,
    arrival: day(5),
    departure: day(8),
    guests: 3,
  });
  await call("guest", "bookings", { ...request(0), guests: 5 }, 400);
  await call("guest", "bookings", { ...request(0), departure: day(5) }, 400);
  await call("guest", "favorites/" + ids[0] + "?saved=true", {}, 204, "PUT");
  assert((await read("guest")).favorites.includes(ids[0]));
  assert(!(await read("guest2")).favorites.includes(ids[0]));
  await call("guest", "favorites/" + ids[0] + "?saved=false", {}, 204, "PUT");
  assert(!(await read("guest")).favorites.includes(ids[0]));
  const ratePath = "stays/" + ids[0] + "/rate";
  const seasonal = {
    version: request(0).version,
    start: day(40),
    end: day(42),
    rateIrr: 8000000,
    occasion: "نوروز",
    priority: 1,
  };
  await call("host2", ratePath, seasonal, 403, "PUT");
  await call("host", ratePath, seasonal, 200, "PUT");
  await call("host", ratePath, seasonal, 409, "PUT");
  const latest = async () => (await read("guest")).stays.find((s) => s.id === ids[0]).version;
  await call("host", ratePath, { version: await latest(), start: day(41), rateIrr: 9000000 }, 200, "PUT");
  stays.find((s) => s.id === ids[0]).version = await latest();
  const priced = { ...request(0), arrival: day(40), departure: day(43) };
  await call("guest", "bookings", { ...priced, expectedIrr: 15000000 }, 409);
  const pricedId = await call("guest", "bookings", { ...priced, expectedIrr: 22000000 });
  assert.equal((await read("guest")).bookings.find((b) => b.id === pricedId).totalIrr, 22000000);
  assert((await read("host")).notifications.some((n) => n.kind === "booking.requested"));
  await call("guest", "bookings/" + pricedId, { status: "cancelled", reason: "test" });
  const hostsRoute = "admin/hosts";
  const changePath = hostsRoute + "/host/status";
  const pause = { revision: 0, suspended: true, reason: "Temporary review" };
  await call("guest", hostsRoute, undefined, 403);
  await call("host", changePath, pause, 403, "PUT");
  await call("admin", hostsRoute + "/guest/status", pause, 404, "PUT");
  const directory = await call("admin", hostsRoute);
  assert.equal(directory.items.length, 2);
  assert(directory.canModerate);
  await call("admin", changePath, { ...pause, reason: " " }, 400, "PUT");
  await call("admin", changePath, pause, 200, "PUT");
  await call("admin", changePath, pause, 409, "PUT");
  assert(!(await read("guest")).stays.some((x) => x.owner === "host"));
  await call("guest", "bookings", request(0), 409);
  await call("host", "stays", { ...base, title: "blocked" }, 403);
  assert.equal((await call("admin", hostsRoute + "/host/history"))[0].reason, pause.reason);
  await call("admin", changePath, { revision: 1, suspended: false, reason: "Review complete" }, 200, "PUT");
  assert((await read("guest")).stays.some((x) => x.id === ids[0]));
  const retryKey = randomUUID();
  const first = await call("guest", "bookings", request(0), 200, "POST", retryKey);
  assert.equal(await call("guest", "bookings", request(0), 200, "POST", retryKey), first);
  await call("guest", "bookings", request(1), 409, "POST", retryKey);
  await call("guest", "bookings", request(1), 400, "POST", "bad");
  const duplicateKey = randomUUID();
  const retries = await Promise.all(
    Array.from({ length: 6 }, () =>
      call(
        "guest",
        "bookings",
        { ...request(0), arrival: day(21), departure: day(22) },
        200,
        "POST",
        duplicateKey,
      ),
    ),
  );
  assert.equal(new Set(retries).size, 1);
  const second = await call("guest", "bookings", request(1));
  const attempts = await Promise.all(
    [0, 1].map(() => call("admin", changePath, { ...pause, revision: 2 }, null, "PUT")),
  );
  assert.deepEqual(attempts.sort(), [200, 409]);
  assert((await read("host")).bookings.some((b) => b.id === second));
  assert((await read("guest")).bookings.some((b) => b.id === second));
  assert((await read("host")).notifications.some((n) => n.kind === "host.suspended"));
  await call("admin", changePath, { revision: 3, suspended: false, reason: "Review complete" }, 200, "PUT");
  const history = await call("admin", "admin/users/guest");
  assert(history.activity.some((x) => x.resourceId === second && x.action === "booking.requested"));
  assert(!(await call("admin", "admin/users/guest2")).activity.some((x) => x.resourceId === second));
  assert.equal((await read("guest")).bookings.filter((b) => [first, second].includes(b.id)).length, 2);
  assert(!(await read("guest2")).bookings.some((b) => b.id === first));
  const unavailable = "unavailable?arrival=" + day(5) + "&departure=" + day(8);
  assert(ids.every((id) => stays.some((s) => s.id === id)));
  const taken = await call("guest2", unavailable);
  assert(ids.every((id) => taken.includes(id)));
  await call("guest2", "bookings", { ...request(0), arrival: day(7) }, 409);
  await call("guest2", "bookings", { ...request(0), arrival: day(8), departure: day(10) });
  await call("host2", "bookings/" + first, { status: "confirmed", reason: "" }, 403);
  await call("host", "bookings/" + first, { status: "confirmed", reason: "" });
  await call("guest", "bookings/" + first, { status: "cancelled", reason: "آزمون" });
  const afterCancel = await call("guest2", unavailable);
  assert(!afterCancel.includes(ids[0]) && afterCancel.includes(ids[1]));
  const results = await Promise.all(
    Array.from({ length: 100 }, () => call("guest2", "bookings", request(0), null)),
  );
  assert.equal(results.filter((n) => n === 200).length, 1);
  assert.equal(results.filter((n) => n === 409).length, 99);
  // Start the management suite in the next IP rate-limit window after the concurrency test.
  if (sql) await new Promise((resolve) => setTimeout(resolve, 61000));
  const rolePath = "admin/roles";
  const roleList = () => call("admin", rolePath);
  const writeRole = (operation, revision, fields, expected = 200, key = "admin") =>
    call(key, rolePath, { operation, revision, reason: "Access review", ...fields }, expected, "PUT");
  await call("guest", rolePath, undefined, 403);
  await call("operator", rolePath, undefined, 403);
  const limited = await read("operator");
  for (const field of ["stays", "tickets", "bookings"]) assert.equal(limited[field].length, 0);
  assert.equal(limited.people.length, 1);
  await call("operator", "admin/users/guest", undefined, 403);
  await call("operator", "admin/hosts", undefined, 403);
  await call("operator", "stays/" + ids[0] + "/review", { status: "published", reason: "test" }, 403);
  const fields = { name: "Analyst", permissions: ["users.read", "roles.read"] };
  await writeRole("create", 0, fields, 403, "operator");
  await writeRole("create", 0, { ...fields, permissions: ["roles.manage"] }, 400);
  await writeRole("create", 0, { ...fields, permissions: ["bookings.manage"] }, 400);
  await writeRole("create", 0, { ...fields, reason: " " }, 400);
  await writeRole("edit", 0, { ...fields, id: "security" }, 403);
  await writeRole("members", 0, { id: "support", members: ["guest"] }, 403);
  await writeRole("members", 0, { id: "support", members: ["admin"] }, 403);
  await writeRole("members", 0, { id: "super-admin", members: ["operator"] }, 403);
  const parallel = await Promise.all([0, 1].map(() => writeRole("create", 0, fields, null)));
  assert.deepEqual(parallel.sort(), [200, 409]);
  const rid = (await roleList()).roles.find((r) => r.name === fields.name).id;
  await writeRole("members", 1, { id: rid, members: ["operator"] });
  await call("operator", "admin/users/guest");
  await call("operator", rolePath);
  await writeRole("edit", 2, { ...fields, id: rid }, 403, "operator");
  await writeRole("delete", 2, { id: rid }, 409);
  await writeRole("edit", 2, { id: rid, name: "Editor", permissions: ["stays.review"] });
  assert((await read("operator")).stays.length);
  await call("operator", "admin/users/guest", undefined, 403);
  await writeRole("members", 3, { id: "finance", members: ["operator"] });
  const combined = await read("operator");
  assert(combined.stays.length && combined.bookings.length);
  await call("operator", "bookings/" + second, { status: "cancelled", reason: "Not authorized" }, 403);
  await writeRole("members", 4, { id: rid, members: [] });
  await writeRole("delete", 5, { id: rid });
  await writeRole("members", 6, { id: "finance", members: [] });
  assert.equal((await read("operator")).bookings.length, 0);
  assert.equal((await roleList()).history.length, 7);
  console.log("PASS role CRUD, permissions, membership, isolation and conflicts");
  const changeAccount = (
    id,
    revision,
    status,
    expected = 200,
    hours,
    actor = "admin",
    reason = "Account review",
  ) => call(actor, "admin/users/" + id + "/status", { revision, status, hours, reason }, expected, "PUT");
  await call("guest", "admin/accounts", undefined, 403);
  await changeAccount("guest", 0, "blocked", 403, undefined, "host");
  await changeAccount("admin", 0, "blocked", 403);
  await changeAccount("guest", 0, "blocked", 400, undefined, "admin", "   ");
  await changeAccount("guest", 0, "suspended", 400);
  if (!sql) {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(join(cwd, "jaman-demo-v3.db"));
    db.prepare(
      "INSERT INTO Sessions (Id, UserId, TokenHash, ExpiresUtc) VALUES (?, 'guest2', ?, '2099-01-01 00:00:00')",
    ).run(randomUUID().toUpperCase(), randomUUID());
    await changeAccount("guest2", 0, "suspended", 200, 24);
    await call("guest2", "workspace", undefined, 403);
    assert(
      db.prepare("SELECT RevokedUtc FROM Sessions WHERE UserId='guest2' ORDER BY RevokedUtc DESC").get()
        .RevokedUtc,
    );
    db.exec("UPDATE Users SET SuspendedUntilUtc='2000-01-01 00:00:00' WHERE Id='guest2'");
    db.close();
    await read("guest2");
    assert.equal((await call("admin", "admin/accounts?id=guest2"))[0].status, "active");
  }
  await changeAccount("guest", 0, "suspended", 200, 1);
  await call("guest", "workspace", undefined, 403);
  const summary = (await call("admin", "admin/accounts")).find((x) => x.id === "guest");
  assert.equal(summary.status, "suspended");
  assert(summary.untilUtc);
  const races = await Promise.all([1, 2].map(() => changeAccount("guest", 1, "blocked", null)));
  assert.deepEqual(races.sort(), [200, 409]);
  await changeAccount("guest", 2, "suspended", 409, 24);
  await call("guest", "workspace", undefined, 403);
  await changeAccount("guest", 2, "active");
  assert((await read("guest")).bookings.some((b) => b.id === second));
  assert.deepEqual(
    (await call("admin", "admin/users/guest/history")).map((x) => x.status),
    ["active", "blocked", "suspended"],
  );
  await changeAccount("host", 0, "blocked");
  assert(!(await read("guest")).stays.some((s) => s.owner === "host"));
  await call("host", "workspace", undefined, 403);
  await call("admin", changePath, { ...pause, revision: 4 }, 200, "PUT");
  await changeAccount("host", 1, "active");
  await read("host");
  assert(!(await read("guest")).stays.some((s) => s.owner === "host"));
  await call("admin", changePath, { revision: 5, suspended: false, reason: "Review complete" }, 200, "PUT");
  assert((await read("guest")).stays.some((s) => s.owner === "host"));
  {
    const directory = "admin/sessions";
    await call("guest", directory, undefined, 403);
    await call("operator", directory, undefined, 403);
    const dev1 = randomUUID(),
      dev2 = randomUUID();
    const openSession = async (device, tag, expected = 204, path = "auth/check") => {
      const response = await fetch(url + path, {
        method: path === "auth/logout" ? "POST" : "GET",
        headers: {
          Authorization: "Bearer " + (credentials.get("guest") ?? "guest"),
          "X-Jaman-Device": device,
          "X-Jaman-Demo": tag,
          "X-Jaman-App": "Android",
        },
      });
      assert.equal(response.status, expected);
    };
    const tags = [randomUUID(), randomUUID(), randomUUID()];
    await openSession(dev1, tags[0]);
    await openSession(dev1, tags[1]);
    await openSession(dev2, tags[2]);
    const list = () => call("admin", directory + "?userId=guest&platform=Android&status=active");
    const sessions = await list();
    const grouped = await call("admin", directory + "?userId=guest&platform=Android&group=true");
    assert.equal(grouped.matches, 2);
    assert.deepEqual(grouped.items.map((s) => s.activeOnDevice).sort(), [1, 2]);
    assert.equal(sessions.devices, 2);
    assert.equal(sessions.active, 3);
    assert(!/tokenHash|deviceKey|authorization/i.test(JSON.stringify(sessions)));
    const revoke = (id, scope, status = 200, reason = "Security test") =>
      call("admin", directory + "/revoke", { id, scope, reason }, status, "PUT");
    const me = (await call("admin", directory + "?userId=admin")).items.find((s) => s.current);
    await revoke(me.id, "session", 403);
    const pair = sessions.items.filter((a) =>
      sessions.items.some((b) => a.id !== b.id && a.device === b.device),
    );
    assert.equal(pair.length, 2);
    assert.equal((await call("admin", directory + "?device=" + pair[0].id)).active, 2);
    await revoke(pair[0].id, "device", 400, " ");
    await revoke(pair[0].id, "device");
    await revoke(pair[0].id, "device", 409);
    await openSession(dev1, tags[0], 401);
    await openSession(dev1, tags[1], 401);
    await openSession(dev2, tags[2]);
    await revoke((await list()).items[0].id, "session");
    await openSession(dev2, tags[2], 401);
    const fresh = randomUUID();
    await openSession(dev1, fresh);
    await openSession(dev1, fresh, 204, "auth/logout");
    await openSession(dev1, fresh, 401);
    await openSession(dev2, randomUUID());
    await revoke((await list()).items[0].id, "account");
    assert.equal((await list()).active, 0);
    await call("guest", "workspace", undefined, 401);
  }
  console.log("PASS isolated sessions, device, account, logout, authorization and revocation");
  console.log(
    "PASS: account status, ownership, moderation, overlapping stays, checkout, cancellation, 100 concurrent requests",
  );
});
