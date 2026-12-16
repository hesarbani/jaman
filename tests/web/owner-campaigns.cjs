const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });

  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(22000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const { spawn } = require("node:child_process");
  const { mkdtempSync } = require("node:fs");
  const { resolve, join } = require("node:path");
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-owner-campaign-"));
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

    const path = "http://localhost:3001/host/campaigns";
    const form = p.locator(".oc"),
      next = form.locator(".oc-next"),
      save = form.locator(".oc-save");
    const input = (name) => form.locator('[name="' + name + '"]');
    const submit = async () => {
      await input("reason").fill("تست توقف و ثبت تخفیف مالک");
      await input("confirm").check();
      await save.click();
      await p.waitForURL("**/campaigns/details?id=*", { timeout: 8000 });
      await p.locator(".cp-code").first().waitFor();
    };
    await p.goto(path);
    await p.getByText("ایجاد کمپین", { exact: true }).click();
    await form.waitFor();
    await next.click();
    await form.locator("[role=alert]").waitFor();
    await input("name").fill("جشنواره سفر به شمال");
    await input("budget").fill("۲۵٬۰۰۰٬۰۰۰");
    await input("stay").first().check();
    await input("stay").nth(1).check();
    const id = await input("stay").first().getAttribute("value");
    await p.screenshot({ path: "artifacts/owner-campaigns.png", fullPage: true });
    await next.click();
    await form.getByLabel("تولید کد").click();
    assert.match(await input("coupon").inputValue(), /^JM-/);
    await input("coupon").fill("safar15");
    await input("percent").fill("۱۵");
    await input("cap").fill("۲۰۰۰۰۰");
    await input("nights").fill("۲");
    await form.locator(".oc-add").click();
    await input("coupon").last().fill("SAFAR15");
    await next.click();
    assert((await form.locator("[role=alert]").innerText()).includes("تکراری"));
    await input("coupon").last().fill("TRIP");
    await input("type").last().selectOption("fixed");
    await input("fixed").fill("150000");
    await p.screenshot({ path: "artifacts/owner-campaigns-codes.png", fullPage: true });
    await next.click();
    const day = (i) => new Date(Date.now() + i * 86400000).toISOString().slice(0, 10);
    await input("arrival").fill(day(100));
    await input("enabled").check();
    assert(await save.isDisabled());
    await p.setViewportSize({ width: 375, height: 852 });
    await p.screenshot({ path: "artifacts/owner-campaigns-mobile.png", fullPage: true });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await submit();
    const details = p.url();
    const checkout =
      "http://localhost:3000/checkout/" +
      id +
      "?arrival=" +
      day(100) +
      "&departure=" +
      day(102) +
      "&guests=2";
    const redeem = async () => {
      await p.goto(checkout);
      await p.locator("[name=discountCode]").fill("SAFAR15");
      await p.getByRole("button", { name: "اعمال کد", exact: true }).click();
    };
    await redeem();
    await p.locator(".coupon-box [role=status]").waitFor({ timeout: 6000 });
    await p.goto(details);
    await p.getByText("توقف کمپین", { exact: true }).click();
    await submit();
    await p.locator(".rv-badge").filter({ hasText: "متوقف" }).waitFor();
    await redeem();
    await p.locator(".coupon-box [role=alert]").waitFor({ timeout: 6000 });
    await p.goto(details);
    await p.getByText("فعال‌سازی کمپین", { exact: true }).click();
    await submit();
    await redeem();
    await p.locator(".coupon-box [role=status]").waitFor({ timeout: 6000 });
    assert.deepEqual(errors, []);
    console.log(
      "PASS owner campaigns, multiple stays, Persian inputs, codes, confirmation, mobile, guest discount, pause and resume",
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
