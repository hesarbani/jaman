import { isolated } from "./harness.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
await isolated(async ({ call, sql, connection, cwd }) => {
  const execute = (query) =>
    execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        `
$ErrorActionPreference='Stop'
$c=[System.Data.SqlClient.SqlConnection]::new($env:WALLET_DB)
$c.Open()
try{
$cmd=$c.CreateCommand()
$cmd.CommandText=$env:WALLET_SQL
$cmd.ExecuteNonQuery()
}finally{$c.Dispose()}
`,
      ],
      {
        env: { ...process.env, WALLET_DB: connection, WALLET_SQL: query },
        windowsHide: true,
        stdio: "pipe",
      },
    );
  if (sql) {
    assert.match(connection, /Database=JamanCheck_[a-f0-9]{32};/);
  }
  const stay = randomUUID().toUpperCase(),
    other = randomUUID().toUpperCase(),
    foreign = randomUUID().toUpperCase();
  const today = (await call("host", "workspace")).today;
  const date = (i) => new Date(Date.parse(today) + i * 86400000).toISOString().slice(0, 10);
  const query = async (sqlText) => {
    if (sql) return execute(sqlText);
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(join(cwd, "jaman-demo-v3.db"));
    try {
      db.exec(sqlText);
    } finally {
      db.close();
    }
  };
  for (const id of [stay, other, foreign])
    await query(
      "INSERT INTO Stays(Id,Owner,Title,City,Kind,Description,Capacity,RateIrr,Picture,Status,Reason,Version) VALUES('" +
        id +
        "','" +
        (id === foreign ? "host2" : "host") +
        "','villa','Test','test','test',2,30000000,1,'published','','" +
        id +
        "')",
    );
  const path = "host/team",
    work = path + "/work";
  const list = (who = "host") => call(who, path);
  const board = (id = stay, status = 200) => call("host2", work + "?stayId=" + id, undefined, status);
  const save = (who, c, status = 200) => call(who, path, c, status, "PUT");
  const invite = { action: "invite", memberId: "host2", role: "viewer", stayIds: [stay, other] };
  await call("guest", path, undefined, 403);
  await save("admin", invite, 403);
  await save("host", { ...invite, memberId: "host" }, 400);
  await save("host", { ...invite, role: "admin" }, 400);
  await save("host", { ...invite, stayIds: [foreign] }, 403);
  const id = await save("host", invite);
  await save("host", invite, 409);
  const change = (action, revision, status = 200, extra = {}) =>
    save(
      ["accept", "decline", "leave"].includes(action) ? "host2" : "host",
      { id, action, revision, ...extra },
      status,
    );
  assert.equal((await list("host2")).items[0].stays.length, 2);
  await board(stay, 403);
  await save("host", { id, action: "accept", revision: 1 }, 403);
  await change("accept", 1);
  const v = await board();
  assert.equal(v.role, "viewer");
  assert.deepEqual(v.reservations, []);
  const block = {
    stayId: stay,
    action: "calendar",
    revision: 2,
    calendar: {
      stayId: stay,
      version: stay,
      days: [{ night: date(2) }],
      action: "block",
      reason: "service",
    },
  };
  const act = (c, status = 200) => call("host2", work, c, status, "PUT");
  await act(block, 403);
  await call("host2", "host/calendar", block.calendar, 404, "PUT");
  await change("edit", 2, 200, { role: "manager", stayIds: [stay] });
  await board(stay, 403);
  await change("accept", 3);
  await board(other, 403);
  await act(block, 409);
  await act({ ...block, revision: 4 });
  assert.equal((await board()).limits[0].blocked, true);
  await act({ ...block, revision: 4, calendar: { ...block.calendar, stayId: other } }, 403);
  await change("pause", 4);
  await board(stay, 403);
  await change("resume", 5);
  await query(
    "INSERT INTO Bookings(Id,Guest,StayId,Title,Arrival,Departure,Guests,TotalIrr,CreatedUtc,Status,Reason) VALUES('" +
      stay +
      "','guest','" +
      stay +
      "','Villa','" +
      date(4) +
      "','" +
      date(5) +
      "',1,30000000,'" +
      new Date().toISOString().slice(0, -1) +
      "','requested','')",
  );
  const res = (await board()).reservations[0];
  assert(res && !("guest" in res) && !("totalIrr" in res));
  await act({ stayId: stay, action: "confirm", revision: 6, bookingId: stay });
  assert.equal((await board()).reservations[0].status, "confirmed");
  await change("revoke", 6);
  await board(stay, 403);
  await change("renew", 7);
  await change("decline", 8);
  await change("renew", 9);
  await query("UPDATE HostTeams SET ExpiresUtc='2020-01-01'");
  await change("accept", 10, 409);
  assert.equal((await list()).items[0].state, "expired");
  await change("renew", 10);
  await change("accept", 11);
  await change("leave", 12);
  await board(stay, 403);
  assert.equal((await list()).items[0].history[0].action, "team.leave");
  console.log("PASS team scopes and permissions", sql ? "SQL" : "SQLite");
});
