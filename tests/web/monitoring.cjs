const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const origin = "http://localhost:3002";
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(75000);

  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const { spawn } = require("node:child_process");
  const { mkdtempSync } = require("node:fs");
  const { resolve, join } = require("node:path");
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-monitoring-"));
  const api = spawn("dotnet", [resolve("API/src/Jaman.Api/bin/Debug/net10.0/Jaman.Api.dll")], {
    cwd,
    windowsHide: true,
    env: {
      ...process.env,
      ASPNETCORE_URLS: "http://127.0.0.1:0",
      ASPNETCORE_ENVIRONMENT: "Development",
      LocalDemo: "true", DisputeDemo:"true", ReviewDemo:"true", RefundDemo:"true", ReconciliationDemo:"true", CampaignDemo:"true",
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

    const path = origin + "/admin/monitoring";
    await p.goto(path);
    await p.locator("form button[type=submit]").click();
    const mon=p.locator(".mon");
    const button=name=>mon.getByRole("button",{name,exact:true});
    await mon.locator(".mon-bars").waitFor();
    await button("۶۰ دقیقه").click();
    await p.waitForFunction(()=>document.querySelectorAll(".mon-bars button").length===60);
    await button("۵ دقیقه").click();
    await p.waitForFunction(()=>document.querySelectorAll(".mon-bars button").length===5);
    await p.screenshot({path:"artifacts/monitoring.png",fullPage:true});
    await button("خطاها").click();
    await button("سرور").click();
    await button("صف‌ها").click();
    await mon.getByText("رزرو در انتظار لغو خودکار").waitFor();
    await mon.getByRole("button",{name:/^هشدارها/}).click();
    await button("ثبت بررسی").first().click({timeout:15000});
    await mon.locator("textarea").fill("ارجاع به پشتیبانی جامان");
    await mon.locator("[name=confirm]").check();
    await button("تأیید و ثبت").click();
    await mon.getByText(/بررسی توسط/).first().waitFor({timeout:12000});
    await p.screenshot({path:"artifacts/monitoring-alerts.png",fullPage:true});
    await button("نمای کلی").click();
    await p.setViewportSize({width:375,height:852});
    await p.screenshot({path:"artifacts/monitoring-mobile.png",fullPage:true});
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.route("**/admin/monitoring?minutes=*",route=>route.abort());
    await button("تازه‌سازی").click();
    await mon.getByRole("alert").waitFor({timeout:15000});
    await mon.locator(".mon-bars").waitFor();
    assert.deepEqual(errors,[]);
    console.log("PASS monitoring dashboard, filters, queues, incident review, mobile and stale snapshot");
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
