const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { randomUUID } = require("node:crypto");
module.exports = async ({ p, first, url, cwd }) => {
  const base = "http://localhost:3000";
  const dialog = p.locator(".pd, .dialog");
  const policy = dialog.locator(".gc-policy");
  await policy.getByText(/سیاست لغو ثبت نشده/).waitFor();
  const db = new DatabaseSync(require("node:path").join(cwd, "jaman-demo-v3.db"));
  const key = randomUUID().toUpperCase();
  const listing = first.toUpperCase();
  db.prepare(
    "INSERT INTO CancellationPolicies (Id,Name,Revision,Terms,CreatedUtc) VALUES (?,?,2,?,datetime('now'))",
  ).run(key, "لغو پلکانی آزمایشی", "درصد استرداد بر اساس فاصله تا زمان ورود تعیین می‌شود.");
  for (const [h, b] of [
    [240, 10000],
    [24, 8000],
    [0, 2500],
  ])
    db.prepare("INSERT INTO CancellationRules(PolicyId,HoursBefore,RefundBps) VALUES(?,?,?)").run(
      key,
      h,
      b,
    );
  db.prepare("UPDATE Stays SET PolicyId=? WHERE Id=?").run(key, listing);
  const headers = { Authorization: "Bearer guest", "Content-Type": "application/json" };
  const work = await (await fetch(url + "/api/v1/workspace", { headers })).json();
  const s = work.stays.find((s) => s.id === first.toLowerCase());
  const day = (n) => new Date(Date.parse(work.today) + 86400000 * n).toISOString().slice(0, 10);
  const dates = "?arrival=" + day(5) + "&departure=" + day(7) + "&guests=1";
  p.setDefaultTimeout(11000);
  await p.goto(base + "/properties/" + first + dates);
  await policy.locator(".gc-steps li[aria-current=step]").waitFor();
  assert.equal(await policy.locator("li").count(), 3);
  assert.match(await policy.locator(".gc-summary").innerText(), /۸۰٪/);
  assert.match(await policy.locator("li[aria-current=step]").innerText(), /۲۰٪ کسر/);
  await policy.scrollIntoViewIfNeeded();
  await p.screenshot({ path: "artifacts/guest-conditions.png" });
  await p.goto(base + "/checkout/" + first + dates);
  await policy.locator(".gc-summary strong").waitFor();
  assert((await dialog.locator(".house-view").innerText()).includes("حفظ آرامش"));
  await p.setViewportSize({ width: 390, height: 844 });
  await policy.scrollIntoViewIfNeeded();
  assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await p.screenshot({ path: "artifacts/guest-conditions-mobile.png" });
  const booking = randomUUID().toUpperCase();
  db.prepare(
    "INSERT INTO Bookings(Id,Guest,StayId,Title,Arrival,Departure,Guests,TotalIrr,CreatedUtc,Status,Reason,PolicyId) VALUES(?,'guest',?,?,?,?,1,20000000,datetime('now'),'confirmed','',?)",
  ).run(booking, listing, s.title, day(5), day(7), key);
  db.prepare("UPDATE Stays SET PolicyId=NULL WHERE Id=?").run(listing);
  db.close();
  await p.goto(base + "/account/bookings/" + booking.toLowerCase());
  await policy.locator(".gc-summary strong").waitFor();
  assert.match(await policy.innerText(), /۱٬۶۰۰٬۰۰۰ تومان/);
  assert.match(await policy.innerText(), /لغو پلکانی آزمایشی/);
  await dialog.getByPlaceholder("دلیل لغو").fill("آزمون اعمال شرایط");
  p.once("dialog", (d) => d.accept());
  await dialog.getByRole("button", { name: "لغو رزرو", exact: true }).click();
  await p.waitForURL(base + "/account/bookings");
  await p.goto(base + "/account/bookings/" + booking.toLowerCase());
  await policy.getByText(/سقف استرداد ثبت‌شده/).waitFor();
  assert.match(await policy.innerText(), /۱٬۶۰۰٬۰۰۰ تومان/);
  assert.equal(await dialog.getByPlaceholder("دلیل لغو").count(), 0);
  console.log(
    "PASS guest policy absence, bands, Tehran deadline, checkout, mobile, booking policy and recorded cancellation",
  );
};
