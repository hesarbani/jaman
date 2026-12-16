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
  const id = randomUUID().toUpperCase(),
    other = randomUUID().toUpperCase();
  const script = `
INSERT INTO Stays(Id,Owner,Title,City,Kind,Description,Capacity,RateIrr,Picture,Status,Reason,Version)
VALUES('${id}','host','villa','Test','test','test',2,30000000,1,'published','','${id}');
INSERT INTO Bookings(Id,Guest,StayId,Title,Arrival,Departure,Guests,TotalIrr,CreatedUtc,Status,Reason)
VALUES('${id}','guest','${id}','Villa','2023-01-01','2023-01-02',1,30000000,'2022-12-01','confirmed',''),
('${other}','guest','${id}','Villa','2030-01-01','2030-01-02',1,30000000,'2022-12-01','confirmed','');`;
  if (sql) execute(script);
  else {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(join(cwd, "jaman-demo-v3.db"));
    db.exec(script);
    db.close();
  }
  const admin = "admin/reviews",
    publicPath = "reviews?stayId=" + id;
  const submit = { id, text: "محیط بسیار آرام و تمیز بود", action: "submit", revision: 0, rating: 4 };
  const save = (actor, c, status = 200) =>
    call(actor, actor === "admin" ? admin : "reviews", c, status, "PUT");
  await call("operator", admin, undefined, 403);
  await call("guest", admin, undefined, 403);
  await save("guest2", submit, 403);
  await save("guest", { ...submit, id: other }, 409);
  await save("guest", { ...submit, rating: 6 }, 400);
  const byBooking = "reviews?bookingId=" + id;
  await call("guest2", byBooking, undefined, 404);
  await call("guest", byBooking + "&stayId=" + id, undefined, 400);
  await call("host", byBooking, undefined, 400);
  await save("guest", { ...submit, text: "\u200b".repeat(10) }, 400);
  await save("guest", { ...submit, text: "متن\u0001 تست" }, 400);
  await save("guest", { ...submit, rating: 0 }, 400);
  await save("guest", submit);
  const own = await call("guest", byBooking);
  assert.equal(own.rows[0].status, "pending");
  assert.equal(own.rows[0].bookingId.toUpperCase(), id);
  assert.deepEqual(own.ratingCounts, []);
  assert.deepEqual((await call("guest2", publicPath)).ratingCounts, [0, 0, 0, 0, 0]);
  await save("guest", submit, 409);
  const review = (await call("admin", admin + "?status=pending&rating=4")).rows[0];
  const visible = async () => await call("guest2", publicPath);
  const rows = async () => await call("admin", admin + "?id=" + review.id);
  const cmd = (action, revision) => ({ action, revision, text: "متن خصوصی بررسی مدیر", id: review.id });
  assert.equal((await visible()).total, 0);
  await save("admin", cmd("reject", 1));
  await save("guest", cmd("appeal", 2));
  assert.equal((await call("admin", admin + "?issue=appeal")).appeals, 1);
  assert.deepEqual(
    (
      await Promise.all([save("admin", cmd("publish", 3), null), save("admin", cmd("publish", 3), null)])
    ).sort(),
    [200, 409],
  );
  assert.equal((await visible()).average, 4);
  const empty = await call("guest2", publicPath + "&rating=5");
  assert.equal(empty.total, 0);
  assert.deepEqual(empty.ratingCounts, [0, 0, 0, 1, 0]);
  assert.equal((await visible()).rows[0].guest, null);
  assert.equal((await visible()).rows[0].bookingId, null);
  assert.equal((await call("guest", "workspace")).stays.find((s) => s.id === review.stayId).rating, 4);
  await save("host2", cmd("reply", 4), 403);
  const hostList = (status) => call("host", "reviews?stayId=" + id + "&status=" + status);
  assert.equal((await hostList("unanswered")).unanswered, 1);
  await call("guest", publicPath + "&status=unanswered", undefined, 400);
  await save("host", cmd("reply", 4));
  assert.equal((await visible()).rows[0].hostReply, null);
  assert(!JSON.stringify(await visible()).includes("خصوصی"));
  await save("host2", cmd("editReply", 5), 403);
  await save("guest", cmd("withdrawReply", 5), 403);
  await save("host", { ...cmd("editReply", 5), rating: 1 }, 400);
  await save("admin", cmd("rejectReply", 5));
  await save("host", cmd("appealReply", 6));
  await save("host", { ...cmd("editReply", 7), text: "attempt during appeal" }, 409);
  await save("admin", cmd("publishReply", 7));
  assert((await visible()).rows[0].hostReply);
  await save("host", { ...cmd("editReply", 8), text: "published change" }, 409);
  await save("host", cmd("withdrawReply", 8), 409);
  await save("guest", cmd("reportReply", 8));
  await save("admin", cmd("rejectReply", 9));
  assert.equal((await visible()).rows[0].hostReply, null);
  await save("host", cmd("report", 10));
  assert.equal((await call("admin", admin + "?issue=report")).reported, 1);
  await save("admin", cmd("reject", 11));
  assert.equal((await visible()).total, 0);
  assert.equal((await rows()).history.length, 12);
  assert.equal((await call("guest", "workspace")).stays.find((s) => s.id === review.stayId).rating, null);
  await save("admin", cmd("publishReply", 12), 409);
  await save("admin", cmd("publish", 12));
  assert.equal((await hostList("replyRejected")).total, 1);
  const edit = (revision, text) => ({ ...cmd("editReply", revision), text });
  await save("host", edit(13, "پاسخ اصلاح شده"));
  const edited = (await hostList("reply")).rows[0];
  assert.equal(edited.replyDecision, null);
  assert.equal(edited.replyStatus, "pending");
  assert.equal((await visible()).rows[0].hostReply, null);
  await save("host", edit(14, "پاسخ اصلاح شده"), 400);
  assert.deepEqual(
    (
      await Promise.all(["ویرایش اول", "ویرایش دوم"].map((text) => save("host", edit(14, text), null)))
    ).sort(),
    [200, 409],
  );
  await save("admin", cmd("publishReply", 14), 409);
  await save("host", cmd("withdrawReply", 15));
  const unanswered = (await hostList("unanswered")).rows[0];
  assert.equal(unanswered.hostReply, null);
  assert.equal(unanswered.repliedUtc, null);
  await save("admin", cmd("publishReply", 16), 409);
  await save("host", { ...cmd("reply", 16), text: "پاسخ نهایی مالک" });
  await save("admin", cmd("publishReply", 17));
  assert.equal((await hostList("replyPublished")).total, 1);
  assert.equal((await visible()).rows[0].hostReply, "پاسخ نهایی مالک");
  assert.equal((await visible()).average, 4);
  console.log(
    "PASS review ownership, eligibility, moderation, appeal, reports, anonymous ratings, replies, concurrency and audit",
  );
});
