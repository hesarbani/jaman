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
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-owner-wallet-"));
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

    require("../../API/tests/owner-wallet-fixture.cjs")(cwd);
    const home = "http://localhost:3001";
    const root = p.locator(".ow"),
      exact = (s) => root.getByText(s, { exact: true });
    const shot = async (n) => {
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.screenshot({ path: "artifacts/" + n + ".png", fullPage: true });
    };
    await p.goto(home + "/earnings");
    await exact("درخواست تسویه").waitFor();
    await root.locator("select").selectOption("debit");
    await exact("اعمال فیلتر").click();
    await exact("گردشی با این مشخصات پیدا نشد.").waitFor();
    await exact("پاک کردن").click();
    await root.locator(".credit").nth(1).waitFor();
    await shot("owner-wallet");
    await exact("درخواست تسویه").click();
    await exact("انتخاب همه").click();
    const submit = exact("ثبت درخواست تسویه");
    assert(await submit.isDisabled());
    await root.locator(".ow-check input").check();
    assert(await submit.isEnabled());
    await shot("owner-withdrawal");
    await submit.click();
    await exact("درخواست تسویه ثبت شد.").waitFor();
    await p.setViewportSize({ width: 375, height: 852 });
    await exact("مشاهده رسید").click();
    await exact("انصراف از تسویه").waitFor();
    await shot("owner-wallet-mobile");
    await exact("انصراف از تسویه").click();
    await exact("تأیید انصراف").click();
    await root.getByText(/لغو شده/).waitFor();
    await root.locator("a.ow-action").waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS owner wallet browser");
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
