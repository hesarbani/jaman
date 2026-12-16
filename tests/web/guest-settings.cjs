const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const origin = "http://localhost:3000";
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
      FinanceDemo: "false",
      Payments__Provider: "Simulation",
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

    const { randomUUID } = require("node:crypto");
    const other=await fetch(url+"/api/v1/guest/settings",{headers:{Authorization:"Bearer guest","X-Jaman-Demo":randomUUID(),"User-Agent":"Android Chrome"}});
    assert(other.ok);
    const home=origin+"/account/settings";
    const btn=name=>p.getByRole("button",{name,exact:true});
    await p.goto(home);
    await p.selectOption("[name=guests]","4");
    await p.selectOption("[name=style]","family");
    await p.selectOption("[name=pace]","slow");
    await p.getByRole("switch").first().click();
    await btn("ذخیره ترجیحات").click();
    await p.getByText("ترجیحات سفر ذخیره شد.").waitFor();
    await p.getByRole("switch").last().click();
    await p.getByText("تنظیم اعلان پیشنهادها ذخیره شد.").waitFor();
    await p.reload();
    await p.locator(".gs-device").first().waitFor();
    assert.equal(await p.inputValue("[name=guests]"),"4");
    assert.equal(await p.getByRole("switch").first().isChecked(),false);
    assert.equal(await p.getByRole("switch").last().isChecked(),true);
    await p.evaluate(()=>document.fonts.ready);
    for(const width of [1440,390]){
      await p.setViewportSize({width,height:900});
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await p.screenshot({path:"artifacts/guest-settings"+(width===390?"-mobile":"")+".png",fullPage:true});
    }
    await btn("خروج از همهٔ نشست‌های دیگر").click();
    await btn("تأیید خروج").click();
    await p.getByText("خروج از نشست‌های انتخابی انجام شد.").waitFor();
    assert.equal(await p.locator(".gs-device").count(),1);
    await p.goto(origin+"/trip-planner");
    await p.locator(".tp-pace").waitFor();
    assert.match(await p.locator(".tp-styles [aria-pressed=true]").innerText(),/خانوادگی/);
    assert.match(await p.locator(".tp-pace [aria-pressed=true]").innerText(),/آرام/);
    await p.goto(origin+"/search");
    assert.equal(await p.locator("select").filter({hasText:"۱۰۰ نفر"}).first().inputValue(),"4");
    await p.goto(origin+"/search?guests=3");
    assert.equal(await p.locator("select").filter({hasText:"۱۰۰ نفر"}).first().inputValue(),"3");
    assert.deepEqual(errors,[]);
    console.log("PASS guest settings, sessions, notifications, planner and search defaults");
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
