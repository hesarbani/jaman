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
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-calendar-"));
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

    await p.goto("http://localhost:3001/calendar");
    const panel = p.locator(".hc"),
      future = p.locator(".hc-grid .free:enabled");
    await panel.waitFor();
    const next = panel.getByRole("button", { name: "ماه بعد" }),
      prev = panel.getByRole("button", { name: "ماه قبل" });
    await next.click();
    await prev.click();
    if ((await future.count()) < 4) await next.click();
    const target = await future.first().getAttribute("data-day"),
      day = panel.locator('[data-day="' + target + '"]');
    const select = panel.locator("[name=operation]"),
      save = panel.locator(".hc-save");
    const submit = async () => {
      await save.click();
      await panel.locator("strong[role=status]").waitFor({ timeout: 8000 });
    };
    await day.click();
    await select.selectOption("capacity");
    await panel.locator("[name=capacity]").selectOption("1");
    await submit();
    assert((await day.innerText()).includes("۱ نفر"));
    await day.click();
    await select.selectOption("block");
    await panel.locator("textarea").fill("تعمیرات");
    await submit();
    await p.reload();
    await panel.waitFor();
    if (!(await day.count())) await next.click();
    assert((await day.getAttribute("class")).includes("blocked"));
    await panel.locator(".hc-list button").first().click();
    assert((await panel.locator(".hc-summary").innerText()).includes("تعمیرات"));
    assert.equal(await select.inputValue(),"open");
    await p.screenshot({ path: "artifacts/calendar.png", fullPage: true });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.screenshot({ path: "artifacts/calendar-mobile.png", fullPage: true });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await submit();
    assert((await day.innerText()).includes("۱ نفر"));
    await panel.getByText("تکی و پراکنده", { exact: true }).click();
    await future.nth(1).click();
    await future.nth(3).click();
    assert.equal(await panel.locator("[data-day][aria-pressed=true]").count(), 2);
    await panel.getByText("پاک کردن", { exact: true }).click();
    await panel.getByText("بازه", { exact: true }).click();
    await future.nth(1).click();
    await future.nth(3).click();
    assert((await panel.locator("[data-day][aria-pressed=true]").count()) >= 3);
    await panel.getByText("پنجشنبه و جمعه", { exact: true }).click();
    const chosen = await panel
      .locator("[data-day][aria-pressed=true]")
      .evaluateAll((els) => els.map((e) => new Date(e.dataset.day).getUTCDay()));
    assert(chosen.length && chosen.every((n) => n === 4 || n === 5));
    const occupied = panel.locator("button.confirmed,button.requested").first();
    await panel.getByText("امروز", { exact: true }).click();
    if (await occupied.count()) {
      await occupied.click();
      await panel.locator(".hc-warn a").first().waitFor();
      assert(await save.isDisabled());
    }
    await panel.locator("select[aria-label]").selectOption({ index: 1 });
    await p.waitForURL(/unit=/);
    await panel.waitFor();
    assert.equal(await panel.locator("[data-day][aria-pressed=true]").count(), 0);
    assert.deepEqual(errors, []);
    console.log("PASS calendar capacity, block, persist, release, range, weekdays, mobile, stay switch");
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
