const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  try {
    for (const [role, port] of [
      ["admin", 3002],
      ["host", 3001],
    ]) {
      const origin = "http://localhost:" + port;
      const p = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultTimeout(13000);
      await p.addInitScript(() => sessionStorage.setItem("demo-admin", "admin"));
      await p.route("**/api/v1/workspace", async (route) => {
        const response = await route.fetch();
        const w = await response.json();
        const villa = { ...w.stays[0], title: "ویلای کوهستان 12345", city: "رامسر" };
        w.stays = [villa, { ...w.stays[1], title: "باغ ساحلی", city: "نوشهر" }];
        w.bookings = Array.from({ length: 22 }, (_, i) => ({
          ...w.bookings[0],
          id: "12345678-1000-4000-8000-" + String(i).padStart(12, "0"),
          stayId: w.stays[i % 2].id,
          title: i === 18 ? "خانه قدیمی" : w.stays[i % 2].title,
          status: i % 3 === 0 ? "confirmed" : "requested",
          guests: 2,
          arrival: "2027-01-05",
          departure: "2027-01-08",
          totalIrr: 10000000 + i * 10000,
        }));
        await route.fulfill({
          response,
          json: w,
          headers: { ...response.headers(), "access-control-allow-origin": origin },
        });
      });
      await p.goto(origin + "/reservations");
      const list = p.locator("section.panel.list"),
        rows = list.locator("button.line"),
        q = list.locator("input[type=search]");
      await q.waitFor();
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: "artifacts/" + role + "-reservation-filters.png", fullPage: true });
      await list.getByRole("button", { name: "بعدی" }).click();
      await q.fill("ويلاي كوهستان ۱۲۳۴۵");
      assert.equal(await rows.count(), 8);
      assert(await list.getByRole("button", { name: "قبلی" }).isDisabled());
      await list.locator('select[aria-label="وضعیت رزرو"]').selectOption("confirmed");
      assert.equal(await rows.count(), 4);
      assert((await rows.allTextContents()).some((t) => t.includes("خانه قدیمی")));
      await list.locator("summary").click();
      await list.locator("input[type=date]").first().fill("2027-01-08");
      assert.equal(await rows.count(), 0);
      await list.locator("input[type=date]").first().fill("2027-01-07");
      await list.getByLabel("حداقل مبلغ (تومان)").fill("۱٬۰۱۸٬۰۰۰");
      assert.equal(await rows.count(), 1);
      await list.getByRole("button", { name: "پاک کردن فیلترها" }).click();
      assert.equal(await rows.count(), 8);
      await list.locator('select[aria-label="اقامتگاه"]').selectOption({ index: 1 });
      assert.match(await list.locator(".lf-foot").innerText(), /۱۱ از ۲۲/);
      await p.setViewportSize({ width: 390, height: 844 });
      await p.screenshot({ path: "artifacts/" + role + "-reservation-mobile.png", fullPage: true });
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "overflow " + role);
      await p.goto(origin + "/properties");
      await p.locator(".lf input[type=search]").fill("كوهستان ۱۲۳۴۵");
      assert.match(await p.locator(".lf-foot").innerText(), /۱ از ۲/);
      await p.locator('.lf select[aria-label="شهر"]').selectOption("نوشهر");
      assert.match(await p.locator(".lf-foot").innerText(), /۰ از ۲/);
      assert.deepEqual(errors, []);
      console.log("PASS", role, "property and reservation filters before paging");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
