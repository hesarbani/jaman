const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const origin = "http://localhost:3002";
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(30000);

  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const { spawn } = require("node:child_process");
  const { mkdtempSync } = require("node:fs");
  const { resolve, join } = require("node:path");
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-ai-"));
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

    const path = origin + "/admin/ai";
    await p.goto(path);
    await p.locator("form button[type=submit]").click();
    const panel = p.locator(".ai");
    const button = (name) => panel.getByRole("button", { name, exact: true });
    const card = panel.locator('[data-feature="price"]');
    const dialog = panel.locator("dialog");
    async function submit() {
      await dialog.locator("textarea").fill("آزمون کنترل کیفی پیشنهاد");
      await dialog.locator("[name=confirm]").check();
      await dialog.locator("button[type=submit]").click();
      await dialog.waitFor({ state: "detached", timeout: 10000 });
    }
    await card.getByText("تنظیمات").click();
    await dialog.locator("[name=enabled]").check();
    await dialog.locator("[name=dailyLimit]").fill("3");
    await submit();
    await card.getByText("اجرای آزمایشی").click();
    await dialog.locator("[name=category]").selectOption("high");
    await submit();
    await button("ارزیابی نتیجه").click();
    await dialog.locator("[name=decision]").selectOption("approve");
    await dialog.locator("[name=score]").selectOption("4");
    await submit();
    await panel
      .getByText(/تأیید شده/)
      .first()
      .waitFor();
    await button("ارزیابی‌شده").click();
    await panel
      .getByText(/تأیید شده/)
      .first()
      .waitFor();
    await p.screenshot({ path: "artifacts/ai-evaluation.png", fullPage: true });
    await button("گزارش خطا").click();
    await panel.getByText("در این فهرست نتیجه‌ای ثبت نشده است.").waitFor();
    await button("قابلیت‌ها").click();
    await card.getByText("فعال", { exact: true }).waitFor();
    await p.screenshot({ path: "artifacts/ai.png", fullPage: true });
    await p.setViewportSize({ width: 375, height: 852 });
    await p.screenshot({ path: "artifacts/ai-mobile.png", fullPage: true });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await card.getByText("تنظیمات").click();
    await dialog.locator("[name=enabled]").uncheck();
    await submit();
    await card.getByText("غیرفعال", { exact: true }).waitFor();
    assert(await card.getByText("اجرای آزمایشی").isDisabled());
    assert.deepEqual(errors, []);
    console.log("PASS AI configuration, evaluation, reports, mobile and feature toggle");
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
