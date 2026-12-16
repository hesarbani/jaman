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
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-integrations-"));
  const a = require("node:crypto").randomUUID(),
    b = require("node:crypto").randomUUID();
  const provider = require("node:http").createServer((req, res) => {
    res.writeHead(
      req.url === "/health" && [a, b].includes(req.headers.authorization?.slice(7)) ? 204 : 403,
    );
    res.end();
  });
  await new Promise((resolve) => provider.listen(0, "127.0.0.1", resolve));
  const endpoint = "http://127.0.0.1:" + provider.address().port + "/health";
  const api = spawn("dotnet", [resolve("API/src/Jaman.Api/bin/Debug/net10.0/Jaman.Api.dll")], {
    cwd,
    windowsHide: true,
    env: {
      ...process.env,
      ASPNETCORE_URLS: "http://127.0.0.1:0",
      ASPNETCORE_ENVIRONMENT: "Development",
      LocalDemo: "true",
      Integrations__sms__sandbox__HealthUrl: endpoint,
      Integrations__sms__sandbox__KeyA: a,
      Integrations__sms__sandbox__KeyB: b,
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

    const path = origin + "/admin/integrations";
    const button = (name) => p.locator(".int").getByRole("button", { name, exact: true });
    const submit = async (name, reason) => {
      await button(name).click();
      if (name === "تنظیم پایش") {
        await p.locator(".int [name=timeout]").fill("8");
        await p.locator(".int [name=interval]").fill("30");
      }
      await p.locator(".int [name=reason]").fill(reason);
      await p.locator(".int [name=confirm]").check();
      await button("تأیید و ثبت").click();
      await p.locator(".int .rv-post").getByText(reason, { exact: true }).waitFor();
    };
    await p.goto(path);
    await p.locator("form button[type=submit]").click();
    await p.locator(".int-card").nth(5).waitFor();
    await p.locator(".int-card").filter({ hasText: "پیامک" }).getByRole("link").click();
    await submit("تنظیم پایش", "تنظیم دوره بررسی سرویس پیامک");
    await submit("تست اتصال", "بررسی ارتباط با سرویس پیامک");
    await submit("فعال‌سازی پایش", "پایش دوره‌ای در محیط آزمایشی");
    await submit("چرخش کلید", "تأیید کلید جایگزین");
    await p.locator(".int-pair dd").getByText("B", { exact: true }).waitFor();
    await p.locator(".int-help summary").click();
    const html = await p.content();
    for (const value of [a, b, endpoint]) assert(!html.includes(value));
    await p.screenshot({ path: "artifacts/integrations-details.png", fullPage: true });
    await p.goto(path);
    await p.locator(".int-card").nth(5).waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "artifacts/integrations.png", fullPage: true });
    await p.locator(".int select").selectOption("enabled");
    assert.equal(await p.locator(".int-card").count(), 1);
    await p.getByRole("link", { name: "محیط عملیاتی" }).click();
    await p.locator(".int-card").filter({ hasText: "محیط قفل است" }).nth(5).waitFor();
    await p.setViewportSize({ width: 375, height: 852 });
    await p.goto(path + "/details?service=sms&mode=sandbox");
    await button("توقف پایش").waitFor();
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.screenshot({ path: "artifacts/integrations-mobile.png", fullPage: true });
    await submit("توقف پایش", "پایان بررسی آزمایشی");
    await button("فعال‌سازی پایش").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "PASS provider cards, filtering, settings, sandbox, connection, rotation, monitoring, privacy, mobile",
    );
  } catch (e) {
    console.error(p.url(), (await p.locator("body").innerText()).slice(-650));
    throw e;
  } finally {
    await p.unrouteAll({ behavior: "wait" });
    api.kill();
    provider.closeAllConnections();
    provider.close();
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
