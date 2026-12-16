const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const origin = "http://localhost:3002";
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(22000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const { spawn } = require("node:child_process");
  const { mkdtempSync } = require("node:fs");
  const { resolve, join } = require("node:path");
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-finance-"));
  const api = spawn("dotnet", [resolve("API/src/Jaman.Api/bin/Debug/net10.0/Jaman.Api.dll")], {
    cwd,
    windowsHide: true,
    env: {
      ...process.env,
      ASPNETCORE_URLS: "http://127.0.0.1:0",
      ASPNETCORE_ENVIRONMENT: "Development",
      LocalDemo: "true",
      ReconciliationDemo: "true",
      RefundDemo: "true",
      FinanceDemo: "false",
      CampaignDemo: "true",
      SqlDemo: "false",
      ConnectionStrings__Jaman: "unused",
      Logging__EventLog__LogLevel__Default: "None",
    },
  });
  try {
    const url = await new Promise((ok, fail) => {
      const timer = setTimeout(() => fail(Error("API startup")), 30000);
      api.stderr.pipe(process.stderr);
      api.once("exit", () => {
        clearTimeout(timer);
        fail(Error("Server closed"));
      });
      api.stdout.on("data", (chunk) => {
        const match = String(chunk).match(/Now listening on: (http:\/\/127.0.0.1:\d+)/);
        if (match) {
          clearTimeout(timer);
          ok(match[1]);
        }
      });
    });
    {
      const page = p;
      await page.route("**/api/v1/**", async (route) => {
        const path = new URL(route.request().url());
        const response = await route.fetch({ url: url + path.pathname + path.search });
        await route.fulfill({
          response,
          headers: {
            ...response.headers(),
            "access-control-allow-origin": new URL(page.url()).origin,
          },
        });
      });
    }

    const path = origin + "/admin/campaigns";
    const button = (name) => p.getByRole("button", { name, exact: true });
    const dialog = p.locator(".cp dialog");
    const save = async () => {
      await dialog.locator("textarea").fill("تست مدیریت کمپین تخفیف");
      await dialog.locator("[name=confirm]").check();
      await button("ذخیره کمپین").click();
      await dialog.waitFor({ state: "hidden" });
    };
    const get = async (endpoint) =>
      (await fetch(url + "/api/v1/" + endpoint, { headers: { Authorization: "Bearer admin" } })).json();
    await p.goto(path);
    await p.locator("form button[type=submit]").click();
    await button("ایجاد کمپین").waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "artifacts/campaigns.png" });
    await button("ایجاد کمپین").click();
    await dialog.locator("[name=name]").fill("جشنواره سفر");
    await dialog.locator("[name=stay]").first().check();
    await dialog.locator("[name=coupon]").fill("HOLIDAY");
    await dialog.locator("[name=enabled]").check();
    await dialog.evaluate((x) => (x.scrollTop = 0));
    await p.screenshot({ path: "artifacts/campaigns-form.png" });
    await save();
    await button("ویرایش جشنواره سفر").click();
    await dialog.locator("[name=enabled]").uncheck();
    await save();
    await p.locator(".cp-line").filter({ hasText: "جشنواره سفر" }).getByText("متوقف").waitFor();
    const campaign = (await get("admin/campaigns")).rows.find((x) =>
      x.codes.some((c) => c.terms.code === "JAMAN10"),
    );
    const day = (i) => new Date(Date.now() + i * 86400000).toISOString().slice(0, 10);
    const id = campaign.stayIds[0];
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(join(cwd, "jaman-demo-v3.db"));
    db.prepare(
      "INSERT INTO SeasonRates(Id,StayId,Occasion,StartsOn,EndsOn,RateIrr,Priority) VALUES(?,?,?,?,?,30000000,12)",
    ).run(
      require("node:crypto").randomUUID().toUpperCase(),
      id.toUpperCase(),
      "نرخ تعطیلات",
      day(100),
      day(102),
    );
    db.prepare("INSERT INTO DailyRates(StayId,Night,RateIrr) VALUES(?,?,40000000)").run(
      id.toUpperCase(),
      day(100),
    );
    db.close();
    const base = "http://localhost:3000";
    await p.goto(
      base + "/properties/" + id + "?arrival=" + day(100) + "&departure=" + day(102) + "&guests=2",
    );
    const code = p.locator("[name=discountCode]");
    const bill = p.locator(":is(.pd, .dialog) .cost-summary");
    const total = bill.locator(".cost-total strong");
    await total.waitFor();
    assert.match(await total.innerText(), /۷٬۰۰۰٬۰۰۰/);
    await bill.getByText("نرخ روزانه").waitFor();
    await bill.getByText("نرخ مناسبتی").waitFor();
    await code.fill("trip۵۰۰");
    await button("اعمال کد").click();
    await bill.locator("[role=status]").waitFor();
    assert.match(await total.innerText(), /۶٬۵۰۰٬۰۰۰/);
    await button("ادامه رزرو").click();
    await p.waitForURL("**/checkout/**");
    await bill.locator("[role=status]").waitFor();
    assert.equal(await code.inputValue(), "TRIP500");
    assert(!p.url().includes("TRIP500"));
    await button("حذف کد").click();
    await total.waitFor();
    assert.match(await total.innerText(), /۷٬۰۰۰٬۰۰۰/);
    await code.fill("INVALID");
    await button("اعمال کد").click();
    await p.locator(".coupon-box [role=alert]").waitFor();
    assert(await button("ثبت درخواست رزرو").isDisabled());
    await code.fill("jaman10");
    await button("اعمال کد").click();
    await p.locator(".coupon-box [role=status]").waitFor();
    assert.match(await total.innerText(), /۶٬۳۰۰٬۰۰۰/);
    await p.reload();
    await bill.locator("[role=status]").waitFor();
    assert.equal(await code.inputValue(), "JAMAN10");
    await p.locator(".coupon-box").scrollIntoViewIfNeeded();
    await p.screenshot({ path: "artifacts/campaigns-checkout.png" });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.locator(".coupon-box").scrollIntoViewIfNeeded();
    assert(await p.locator(".dialog").evaluate((el) => el.scrollWidth <= el.clientWidth));
    await p.screenshot({ path: "artifacts/guest-cost-mobile.png" });
    await p.setViewportSize({ width: 1440, height: 960 });
    await button("ثبت درخواست رزرو").click();
    await p.waitForURL("**/booking/success/**");
    await p.getByText(/تخفیف اعمال/).waitFor();
    assert.match(await total.innerText(), /۶٬۳۰۰٬۰۰۰/);
    const bookingId = new URL(p.url()).pathname.split("/").pop();
    await p.goto(base + "/account/bookings/" + bookingId);
    await total.waitFor();
    assert.match(await total.innerText(), /۶٬۳۰۰٬۰۰۰/);
    assert.equal(await bill.locator(".cost-nights div").count(), 2);
    console.log(
      "PASS guest cost breakdown, rate priority, code handoff, removal, receipt and booking details",
    );
    await p.goto(path + "/details?id=" + campaign.id);
    await p.getByText("در انتظار تأیید", { exact: true }).waitFor();
    await p.screenshot({ path: "artifacts/campaigns-detail.png" });
    await p.goto("http://localhost:3001/host/campaigns");
    await p.locator(".cp-line").getByText("WEEKEND").waitFor();
    assert.equal(await p.locator(".cp-line").getByText("JAMAN10").count(), 0);
    await p.screenshot({ path: "artifacts/campaigns-host.png" });
    await p.setViewportSize({ width: 375, height: 852 });
    await p.goto(path);
    await button("ایجاد کمپین").waitFor();
    await p.screenshot({ path: "artifacts/campaigns-mobile.png" });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await button("ایجاد کمپین").click();
    assert(await dialog.evaluate((x) => x.scrollWidth <= x.clientWidth));
    assert.deepEqual(errors, []);
    console.log(
      "PASS campaign creation, pause, invalid and valid quote, checkout, redemption, host scope and mobile",
    );
  } catch (e) {
    console.error(p.url(), (await p.locator("body").innerText()).slice(-650));
    throw e;
  } finally {
    await p.unrouteAll({ behavior: "wait" });
    api.kill();
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
