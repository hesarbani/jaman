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
            "access-control-allow-origin": new URL(page.url()).origin,
          },
        });
      });
    }

    await p.goto(origin + "/admin/locations");
    await p.locator("form button[type=submit]").click();
    const button = (name) => p.getByRole("button", { name, exact: true });
    await button("افزودن استان").waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "artifacts/locations.png" });
    await p.locator(".loc-tree button").filter({ hasText: "مازندران" }).click();
    await p.locator(".loc-city").filter({ hasText: "رامسر" }).click();
    await p.locator(".loc-line b").getByText("منطقه نمونه").waitFor();
    await button("افزودن منطقه").click();
    const dialog = p.locator("dialog");
    async function save() {
      await dialog.locator("textarea").fill("آزمون ثبت مقصد محلی");
      await dialog.locator("[name=confirm]").check();
      await button("ذخیره تغییرات").click();
      await dialog.waitFor({ state: "hidden" });
    }
    await dialog.locator("[name=name]").fill("میدان نمونه");
    await dialog.locator("[name=slug]").fill("sample");
    await p.screenshot({ path: "artifacts/locations-form.png" });
    await save();
    await button("ویرایش میدان نمونه").click();
    await dialog.locator("[name=published]").uncheck();
    await save();
    const row = p.locator(".loc-line").filter({ hasText: "میدان نمونه" });
    await row.getByText("غیرفعال", { exact: true }).waitFor();
    await row.getByText("جزئیات").click();
    await p.locator(".loc-event").first().waitFor();
    assert.equal(await p.locator(".loc-event").count(), 2);
    await p.screenshot({ path: "artifacts/locations-detail.png" });
    await p.setViewportSize({ width: 375, height: 852 });
    await p.goto(origin + "/admin/locations");
    await button("افزودن استان").waitFor();
    await p.screenshot({ path: "artifacts/locations-mobile.png" });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.getByLabel("جست‌وجوی مقصد").fill("sample");
    await button("ویرایش میدان نمونه").click();
    assert(await dialog.evaluate((x) => x.scrollWidth <= x.clientWidth));
    await p.goto("http://localhost:3001/properties/new");
    await p.locator("[name=title]").fill("آزمون منطقه");
    await p.locator("[name=description]").fill("آزمون انتخاب مقصد");
    await require("./listing-steps.cjs").next(p,2);
    await p
      .locator("label")
      .filter({ hasText: "استان" })
      .locator("select")
      .selectOption({ label: "مازندران" });
    await p.locator("[name=city]").fill("رامسر");
    await p.locator("[name=districtId]").selectOption({ label: "منطقه نمونه" });
    assert(await p.locator("[name=cityId]").inputValue());
    assert.equal(await p.locator("[name=districtId] option").count(), 2);
    await p.goto("http://localhost:3000/search");
    await p.locator('[list="destinations"]').fill("مازندران");
    await p
      .locator(".cards")
      .getByText(/مازندران،/)
      .first()
      .waitFor();
    assert(!(await p.locator(".cards").innerText()).includes("گیلان،"));
    assert.deepEqual(errors, []);
    console.log("PASS destination tree, form, publication, details, history, mobile and search");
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
