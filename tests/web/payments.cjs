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
      FinanceDemo: "true",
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
            "access-control-allow-origin": origin,
          },
        });
      });
    }

    await p.goto(origin + "/finance");
    await p.locator("form button[type=submit]").click();
    const row = p.locator(".fn-line:not(.fn-head)").first();
    await row.waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "artifacts/payments.png" });
    await p.locator(".fn-footer [aria-label=بعدی]").click();
    await p.locator(".fn-footer [aria-current=page]").filter({ hasText: "۲" }).waitFor();
    await p.locator('.fn-nav a[href="/finance/transactions"]').click();
    await row.waitFor();
    await p.screenshot({ path: "artifacts/transactions.png" });
    await p.locator(".fn-filter select").first().selectOption("capture");
    await Promise.all([
      p.waitForResponse((r) => r.url().includes("kind=capture")),
      p.locator(".fn-filter button").first().click(),
    ]);
    await row.waitFor();
    assert.equal(await p.locator(".fn-line .fn-kind").filter({ hasNotText: "دریافت وجه" }).count(), 0);
    await row.locator("button").click();
    await p.locator(".fn-entry.selected").waitFor();
    await p.keyboard.press("Escape");
    await p.locator(".fn-row .fn-primary").first().click();
    assert(await p.locator(".fn-modal .fn-primary").isDisabled());
    await p.locator(".fn-modal textarea").fill("آزمون خروجی محلی");
    await p.locator(".fn-modal input[type=checkbox]").check();
    const [file] = await Promise.all([
      p.waitForEvent("download"),
      p.locator(".fn-modal .fn-primary").click(),
    ]);
    await file.saveAs("artifacts/finance-sample.xlsx");
    await p.locator('.fn-nav a[href="/finance/reviews"]').click();
    await row.waitFor();
    await row.locator("button").click();
    await p.locator(".fn-issues").waitFor();
    await p.locator(".fn-modal select").selectOption("open");
    assert(await p.locator(".fn-modal .fn-primary").isDisabled());
    await p.screenshot({ path: "artifacts/payment-detail.png" });
    await p.locator(".fn-modal textarea").fill("آزمون بررسی مغایرت");
    await p.locator(".fn-modal input[type=checkbox]").check();
    await p.locator(".fn-modal .fn-primary").click();
    await p.locator(".fn [role=status]").filter({ hasText: "پیگیری پرداخت ثبت شد" }).waitFor();
    await row.locator("button").click();
    await p.locator(".fn-entry").filter({ hasText: "آزمون بررسی مغایرت" }).waitFor();
    assert.equal(await p.locator(".fn-modal option[value=closed]").count(), 0);
    await p.keyboard.press("Escape");
    await p.setViewportSize({ width: 375, height: 852 });
    await p.goto(origin + "/finance/transactions");
    await row.waitFor();
    await p.screenshot({ path: "artifacts/payments-mobile.png" });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "mobile overflow");
    await row.locator("button").click();
    await p.locator(".fn-modal dl").waitFor();
    assert(await p.locator(".fn-modal").evaluate((d) => d.scrollWidth <= d.clientWidth));
    await p.keyboard.press("Escape");
    await p.locator(".fn-q input").fill("not-an-existing-payment");
    await p.locator(".fn-filter button").first().click();
    await p.locator(".fn-empty button").waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS payments, paging, transactions, detail, review, filter, empty, Excel, mobile");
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
