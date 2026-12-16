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
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-otp-"));
  const api = spawn("dotnet", [resolve("API/src/Jaman.Api/bin/Debug/net10.0/Jaman.Api.dll")], {
    cwd,
    windowsHide: true,
    env: {
      ...process.env,
      ASPNETCORE_URLS: "http://127.0.0.1:0",
      ASPNETCORE_ENVIRONMENT: "Development",
      LocalDemo: "true",
      Finance__PayoutDelayDays: "0",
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

    p.setDefaultTimeout(12000);
    const home = "http://localhost:3000";
    const shot = async (n) => {
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.screenshot({ path: "artifacts/" + n + ".png", fullPage: true });
    };
    const mobile = p.locator("#mobile"),
      otp = p.locator("#otp"),
      submit = p.locator(".gl-submit");
    const persian = (s) => s.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);
    await p.goto(home + "/auth/login?returnTo=%2Faccount%2Fbookings");
    await mobile.fill("۱۲۳");
    await submit.click();
    await p.locator(".gl").getByRole("alert").waitFor();
    await mobile.fill("۰۹۱۲۱۲۳۴۵۶۷");
    await shot("guest-login");
    await submit.click();
    await otp.waitFor();
    await p.getByText("ویرایش شماره همراه").click();
    await mobile.waitFor();
    await p.waitForFunction(() => document.querySelector("#mobile")?.value === "09121234567");
    await mobile.fill("۰۹۱۲۱۲۳۴۵۶۸");
    await submit.click();
    const demo = p.locator(".gl-demo bdi");
    await demo.waitFor();
    const code = await demo.textContent();
    assert.equal(await p.locator(".gl button[type=button]").isDisabled(), true);
    await p.setViewportSize({ width: 390, height: 844 });
    await shot("guest-otp");
    await otp.fill(code === "000000" ? "111111" : "000000");
    await submit.click();
    await p.locator(".gl").getByRole("alert").waitFor();
    await otp.fill(persian(code));
    await submit.click();
    await p.waitForURL(home + "/account/bookings");
    await p.locator(".guest").waitFor();
    await p.reload();
    await p.locator(".guest").waitFor();
    await p.getByRole("button", { name: "فهرست", exact: true }).click();
    await p.getByRole("button", { name: "خروج", exact: true }).click();
    await p.getByText("ورود یا ثبت‌نام با پیامک").waitFor();
    assert(!(await p.evaluate(() => sessionStorage.getItem("guest-otp-token"))));
    assert.deepEqual(errors, []);
    console.log("PASS guest OTP browser");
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
