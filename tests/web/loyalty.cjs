const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const origin = "http://localhost:3000";
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(22000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const { spawn } = require("node:child_process");
  const { mkdtempSync } = require("node:fs");
  const { resolve, join } = require("node:path");
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-stays-"));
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
      Payments__Provider: "Simulation",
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

    const { randomUUID } = require("node:crypto");
    async function call(actor, path, body, method) {
      const res = await fetch(url + "/api/v1/" + path, {
        method: method || (body ? "POST" : "GET"),
        headers: {
          Authorization: "Bearer " + actor,
          "Content-Type": "application/json",
          "Idempotency-Key": randomUUID(),
        },
        body: JSON.stringify(body),
      });
      const text = await res.text();
      assert(res.ok, path + " " + text.slice(0, 200));
      return text ? JSON.parse(text) : null;
    }

    require("../../API/tests/owner-wallet-fixture.cjs")(cwd, undefined, true);
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(join(cwd, "jaman-demo-v3.db"));
    db.exec(
      "INSERT INTO BookingVisits(BookingId,StayId,Headcount,EnteredUtc,EnteredBy,ExitedUtc,ExitedBy) SELECT Id,StayId,1,'2023-01-03','host','2023-01-04','host' FROM Bookings WHERE Guest='guest' AND Title IN ('Villa','Cottage')",
    );
    db.close();
    const btn = (name) => p.getByRole("button", { name, exact: true });
    const home = origin + "/account/loyalty";
    await p.goto(home);
    await btn("دریافت کد").waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "artifacts/loyalty.png", fullPage: true });
    await btn("دریافت کد").click();
    await btn("تأیید صدور کد").click();
    const voucher = p.locator(".jc-voucher code");
    await voucher.waitFor();
    const token = await voucher.innerText();
    assert.match(token, /^JC\./);
    await p.setViewportSize({ width: 390, height: 844 });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.screenshot({ path: "artifacts/loyalty-mobile.png", fullPage: true });
    const w = await call("guest", "workspace");
    const stay = w.stays.find((s) => s.title === "villa");
    const day = (i) => new Date(Date.parse(w.today) + i * 86400000).toISOString().slice(0, 10);
    await p.goto(
      origin + "/properties/" + stay.id + "?arrival=" + day(4) + "&departure=" + day(5) + "&guests=1",
    );
    await p.locator(".cost-total").waitFor();
    await btn("استفاده از پاداش باشگاه").click();
    await p.locator(".jc-apply .primary").click();
    await p
      .locator(".cost-total")
      .getByText(/۵٬۹۰۰٬۰۰۰/)
      .waitFor();
    assert.equal(await p.locator("input[name=discountCode]").inputValue(), token);
    await p.locator(".cost-total").scrollIntoViewIfNeeded();
    await p.screenshot({ path: "artifacts/loyalty-apply.png" });
    await p.goto(home);
    await p.locator(".jc-voucher button").last().click();
    await btn("تأیید بازگردانی").click();
    await p.locator(".jc-entry").filter({hasText:"امتیاز آزاد شد"}).waitFor();
    await btn("دریافت کد").waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS loyalty page, personal voucher, checkout price and release on mobile");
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
