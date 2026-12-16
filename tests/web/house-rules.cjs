const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const origin = "http://localhost:3002";
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(35000);

  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const { spawn } = require("node:child_process");
  const { mkdtempSync } = require("node:fs");
  const { resolve, join } = require("node:path");
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-house-rules-"));
  const api = spawn("dotnet", [resolve("API/src/Jaman.Api/bin/Debug/net10.0/Jaman.Api.dll")], {
    cwd,
    windowsHide: true,
    env: {
      ...process.env,
      ASPNETCORE_URLS: "http://127.0.0.1:0",
      ASPNETCORE_ENVIRONMENT: "Development",
      LocalDemo: "true",
      Booking__CheckInTehran:"14:00",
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

    const host = "http://localhost:3001";
    await p.goto(host + "/properties");
    await p.locator(".lw-nav").getByText("امکانات و قوانین", { exact: true }).click();
    const form = p.locator(".hr form");
    const box = form.locator(".amenity-choices").getByRole("checkbox", { name: "پارکینگ", exact: true });
    await box.waitFor();
    const first = await p.locator(".hr [name=stay]").inputValue();
    const title = (await p.locator(".hr [name=stay] option:checked").innerText())
      .split(" · ")[0]
      .split(". ")[1];
    await form.getByLabel("جست‌وجوی امکانات").fill("پاركينگ");
    await box.check();
    await form.getByLabel("جست‌وجوی امکانات").fill("");
    await form.getByText("فقط انتخاب‌شده‌ها", { exact: true }).click();
    assert(await box.isChecked());
    await form.getByText("فقط انتخاب‌شده‌ها", { exact: true }).click();
    await form.locator("[name=pets][value=true]").check();
    await form.locator("[name=visitors][value=false]").check();
    await form.locator("[name=shoesOff]").check();
    await form.locator("[name=quiet]").check();
    await form.locator("[name=quietEnd]").fill("22:00");
    await form.locator("[role=alert]").waitFor();
    await form.locator("[name=quietEnd]").fill("07:30");
    await form.locator("[name=rules]").fill("حفظ آرامش در محوطه استخر الزامی است.");
    await form.locator("[name=confirm]").check();
    await p.screenshot({ path: "artifacts/house-rules.png", fullPage: true });
    await p.setViewportSize({ width: 375, height: 852 });
    await p.screenshot({ path: "artifacts/house-rules-mobile.png", fullPage: true });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await form.locator("button[type=submit]").click();
    await form.locator("[role=status]").waitFor();
    await p.reload();
    await box.waitFor();
    assert(await box.isChecked());
    assert.equal(await form.locator("[name=quietEnd]").inputValue(), "07:30");
    await p.locator(".hr [name=stay]").selectOption({ index: 1 });
    await p.waitForURL(/stayId=/);
    assert.notEqual(await p.locator(".hr [name=stay]").inputValue(), first);
    assert.equal(await form.locator("[name=rules]").inputValue(), "");
    await p.setViewportSize({ width: 1440, height: 960 });
    await p.goto(origin + "/admin/login");
    await p.locator("form button[type=submit]").click();
    await p.waitForURL(origin + "/");
    await p.goto(origin + "/properties");
    await p.locator(".line").filter({ hasText: title }).first().click();
    await p
      .locator(".dialog .house-view")
      .getByText(/حفظ آرامش/)
      .waitFor();
    await p.locator(".dialog textarea").fill("تأیید امکانات و قوانین");
    await p.getByText("تأیید و انتشار", { exact: true }).click();
    await p.locator(".dialog").waitFor({ state: "hidden" });
    await p.goto("http://localhost:3000/properties/" + first);
    await p
      .locator(".dialog .house-view")
      .getByText(/حفظ آرامش/)
      .waitFor();
    await p.locator(".dialog .amenity-choices").getByText("پارکینگ").waitFor();
    await require("./guest-conditions.cjs")({p,first,url,cwd});
    assert.deepEqual(errors, []);
    console.log(
      "PASS owner amenities search, rule validation, mobile, stay isolation, admin approval and guest display",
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
