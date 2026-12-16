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

    const path = origin + "/admin/amenities";
    await p.goto(path);
    await p.locator("form button[type=submit]").click();
    const button = (name) => p.getByRole("button", { name, exact: true });
    await button("افزودن امکان").waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "artifacts/amenities.png" });
    await button("افزودن امکان").click();
    const dialog = p.locator("dialog");
    async function save() {
      await dialog.locator("textarea").fill("تست مدیریت امکانات اقامتگاه");
      await dialog.locator("[name=confirm]").check();
      await button("ذخیره تغییرات").click();
      await dialog.waitFor({ state: "hidden" });
    }
    const name = "میز بیلیارد";
    await dialog.locator("[name=name]").fill(name);
    await dialog.locator("[name=category]").selectOption("entertainment");
    await dialog.locator('[title="بازی"]').click();
    await p.screenshot({ path: "artifacts/amenities-form.png" });
    await save();
    await button("ویرایش " + name).waitFor();
    const title = "ویلای آزمون امکانات";
    await p.goto("http://localhost:3001/properties/new");
    const wizard=require("./listing-steps.cjs");
    await wizard.basic(p,title,"رامسر","آزمون ثبت اقامتگاه");
    await wizard.next(p,3);
    await wizard.next(p,4);
    const check = (label) =>
      p.locator(".amenity-choices").getByRole("checkbox", { name: label, exact: true });
    await check(name).check();
    await check("پارکینگ").check();
    await wizard.finish(p);
    await p.getByText(title, { exact: true }).waitFor();
    await p.goto(origin + "/properties");
    await p.locator(".search input").fill(title);
    await p.locator(".line").filter({ hasText: title }).click();
    await p.locator(".dialog .amenity-choices").getByText(name).waitFor();
    await p.locator("textarea").fill("تأیید امکانات نمونه");
    await button("تأیید و انتشار").click();
    await p.locator(".dialog").waitFor({ state: "hidden" });
    await p.goto("http://localhost:3000/search");
    if (!(await p.locator(".as-options").evaluate(el=>el.open))) await p.locator("summary").filter({ hasText: "فیلتر امکانات" }).click();
    await check(name).check();
    await check("پارکینگ").check();
    await p.reload();
    await p.locator(".cards").getByText(title).waitFor();
    assert.equal(await p.locator(".listing").count(), 1);
    await button("رزرو اقامتگاه").click();
    await p.locator(".dialog .amenity-choices").getByText(name).waitFor();
    await p.goto(path);
    await button("ویرایش " + name).click();
    await dialog.locator("[name=published]").uncheck();
    await save();
    const row = p.locator(".am-line").filter({ hasText: name });
    await row.getByText("غیرفعال", { exact: true }).waitFor();
    await row.getByText("جزئیات").click();
    await p.locator(".am-event").first().waitFor();
    assert.equal(await p.locator(".am-event").count(), 2);
    await p.getByText(title).waitFor();
    await p.screenshot({ path: "artifacts/amenities-detail.png" });
    await p.setViewportSize({ width: 375, height: 852 });
    await p.goto(path);
    await button("افزودن امکان").waitFor();
    await p.screenshot({ path: "artifacts/amenities-mobile.png" });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.getByLabel("جست‌وجوی امکانات").fill(name);
    await button("ویرایش " + name).click();
    assert(await dialog.evaluate((x) => x.scrollWidth <= x.clientWidth));
    assert.deepEqual(errors, []);
    console.log(
      "PASS amenities CRUD, host selection, review, guest multi-filter and details, deactivation, audit, mobile",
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
