const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });

  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(35000);

  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const { spawn } = require("node:child_process");
  const { mkdtempSync } = require("node:fs");
  const { resolve, join } = require("node:path");
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-pricing-"));
  const api = spawn("dotnet", [resolve("API/src/Jaman.Api/bin/Debug/net10.0/Jaman.Api.dll")], {
    cwd,
    windowsHide: true,
    env: {
      ...process.env,
      ASPNETCORE_URLS: "http://127.0.0.1:0",
      ASPNETCORE_ENVIRONMENT: "Development",
      LocalDemo: "true",
      DisputeDemo: "true",
      ReviewDemo: "true",
      RefundDemo: "true",
      ReconciliationDemo: "true",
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

    await p.goto("http://localhost:3001/pricing");
    const root = p.locator(".bp"),
      units = root.locator("[name=unit]"),
      mode = root.locator("[name=mode]"),
      days = root.locator("[data-day]:enabled"),
      review = root.locator(".bp-review"),
      apply = root.locator(".bp-apply");
    await root.waitFor({ timeout: 12000 });
    await root.getByRole("button", { name: "ماه بعد" }).click();
    await days.first().click();
    await days.nth(4).click();
    assert.equal(await root.locator("[data-day][aria-pressed=true]").count(), 5);
    await root.locator(".bp-tip button").click();
    assert(Number(await root.locator("[name=amount]").inputValue()) > 0);
    await units.nth(1).check();
    await mode.selectOption("percent+");
    await root.locator("[name=percent]").fill("۱۵");
    await review.click();
    await apply.waitFor({ timeout: 7000 });
    assert.equal(await root.locator("tbody tr").count(), 10);
    await root.locator("[name=max]").fill("9000000");
    assert.equal(await apply.count(), 0);
    await review.click();
    await apply.waitFor();
    await p.evaluate(() => scrollTo(0, 0));
    await p.screenshot({ path: "artifacts/pricing.png", fullPage: true });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.screenshot({ path: "artifacts/pricing-mobile.png", fullPage: true });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await apply.click();
    await root.locator(".bp-success").waitFor({ timeout: 8000 });
    await p.reload();
    await root.waitFor();
    await root.getByText("روزانه و مناسبتی", { exact: true }).click();
    await root.getByText("حذف قیمت", { exact: true }).first().waitFor({ timeout: 6000 });
    await root.getByText("قیمت‌گذاری گروهی", { exact: true }).click();
    await root.getByRole("button", { name: "ماه بعد" }).click();
    await root.getByText("کل ماه", { exact: true }).click();
    await root.getByText("پنجشنبه و جمعه", { exact: true }).click();
    const weekends = await root
      .locator("[data-day][aria-pressed=true]")
      .evaluateAll((list) => list.map((x) => new Date(x.dataset.day).getUTCDay()));
    assert(weekends.length >= 8 && weekends.every((n) => n === 4 || n === 5));
    await root.getByText("همه روزها", { exact: true }).click();
    await units.nth(1).check();
    await mode.selectOption("reset");
    await review.click();
    await apply.waitFor({ timeout: 6000 });
    assert(await apply.isEnabled());
    await apply.click();
    await root.locator(".bp-success").waitFor({ timeout: 8000 });
    assert.deepEqual(errors, []);
    console.log(
      "PASS multi-stay pricing, Jalali selection, Persian numbers, preview invalidation, mobile, persistence and reset",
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
