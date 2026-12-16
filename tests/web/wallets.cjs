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

    await p.goto(origin + "/finance/wallets");
    await p.locator("form button[type=submit]").click();
    const host = p.locator(".wl-item").filter({ hasText: "W-2001" });
    await host.waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "artifacts/wallets.png" });
    await p.locator(".wl-filter select").first().selectOption("host");
    await Promise.all([
      p.waitForResponse((r) => r.url().includes("kind=host")),
      p.locator(".wl-filter button").first().click(),
    ]);
    await host.waitFor();
    assert.equal(await p.locator(".wl-item").count(), 2);
    await host.locator("a").click();
    await p.locator(".wl-profile").waitFor();
    await p.screenshot({ path: "artifacts/wallet-statement.png" });
    assert.match(await p.locator(".fn-summary article").nth(1).innerText(), /۲٬۲۰۰٬۰۰۰/);
    await p.locator(".wl-profile button").filter({ hasText: "کاهش اعتبار" }).click();
    const dialog = p.locator(".wl-modal"),
      submit = dialog.locator("form button");
    await dialog.locator("input[inputmode=numeric]").fill("۲۲۰۰۰۰۰۱");
    await dialog.locator("textarea").fill("آزمون محدودیت مبلغ");
    await dialog.locator("input[type=checkbox]").check();
    assert(await submit.isDisabled());
    await dialog.locator("input[inputmode=numeric]").fill("۱۰۰۰");
    await dialog.locator("input[type=checkbox]").check();
    await submit.click();
    await p.locator(".wl-pending").waitFor();
    await p.locator(".wl-pending").click();
    await p.locator(".wl-request").waitFor();
    await p.screenshot({ path: "artifacts/wallet-requests.png" });
    assert.equal(await p.getByRole("button", { name: "تأیید و اجرا" }).count(), 0);
    await p.locator(".wl-request button").click();
    await dialog.locator("textarea").fill("آزمون لغو درخواست");
    await dialog.locator("input[type=checkbox]").check();
    await submit.click();
    await p.locator(".wl-request .fn-badge").filter({ hasText: "لغو شده" }).waitFor();
    await p.locator(".wl-request a").click();
    await p.locator(".wl-profile").waitFor();
    await p.locator(".wl-filter select").selectOption("credit");
    await Promise.all([
      p.waitForResponse((r) => r.url().includes("direction=credit")),
      p.locator(".wl-filter button").first().click(),
    ]);
    await p.locator(".wl-move").first().waitFor();
    assert.equal(await p.locator(".wl-out").count(), 0);
    await p.getByRole("button", { name: "خروجی Excel" }).click();
    await dialog.locator("textarea").fill("آزمون خروجی گردش");
    await dialog.locator("input[type=checkbox]").check();
    const [file] = await Promise.all([p.waitForEvent("download"), submit.click()]);
    await file.saveAs("artifacts/wallet-sample.xlsx");
    await p.setViewportSize({ width: 375, height: 852 });
    await p.locator(".wl-profile").waitFor();
    assert(
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      "statement overflow",
    );
    await p.goto(origin + "/finance/wallets");
    await host.waitFor();
    await p.screenshot({ path: "artifacts/wallets-mobile.png" });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "mobile overflow");
    await p.getByRole("button", { name: "ایجاد کیف پول" }).click();
    assert(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth));
    assert.deepEqual(errors, []);
    console.log("PASS wallet list, filters, balances, request, own approval denied, cancel, Excel, mobile");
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
