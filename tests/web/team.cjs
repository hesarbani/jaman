const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });

  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(35000);

  const g = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  g.on("pageerror", (e) => errors.push(e.message));
  p.on("pageerror", (e) => errors.push(e.message));
  const { spawn } = require("node:child_process");
  const { mkdtempSync } = require("node:fs");
  const { resolve, join } = require("node:path");
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-team-"));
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
    for (const page of [p, g]) {
      await page.route("**/api/v1/**", async (route) => {
        const path = new URL(route.request().url());
        const response = await route.fetch({
          url: url + path.pathname + path.search,
          ...(page === g
            ? { headers: { ...route.request().headers(), authorization: "Bearer host2" } }
            : {}),
        });
        await route.fulfill({
          response,
          headers: {
            ...response.headers(),
            "access-control-allow-origin": new URL(page.url()).origin,
          },
        });
      });
    }

    const home = "http://localhost:3001/host/team";
    const load = async (page) => {
      await page.goto(home);
      await page.locator(".tm-hero").waitFor();
    };
    const button = (page, name) => page.getByRole("button", { name, exact: true });
    const agree = async (page) => {
      await page.locator(".tm dialog [name=confirm]").check();
      await button(page, "تأیید و ثبت").click();
      await page.locator(".tm dialog").waitFor({ state: "hidden" });
    };
    const shot = async (page, name) => {
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: "artifacts/" + name + ".png", fullPage: true });
    };
    await load(p);
    await button(p, "دعوت همکار").click();
    await p.locator(".tm dialog input[dir=ltr]").fill("host2");
    await p.locator(".tm dialog select").selectOption("manager");
    const checks = p.locator(".tm fieldset input");
    await checks.first().check();
    await checks.nth(1).check();
    await shot(p, "team-invite");
    await agree(p);
    await p.locator(".tm-state.invited").waitFor();
    await load(g);
    await g.getByText(/مشاهده دعوت‌ها/).click();
    await button(g, "پذیرش دعوت").click();
    await agree(g);
    await g.locator(".tm-state.active").waitFor();
    await g.locator(".tm-card a").first().click();
    await g.locator(".tm-days").waitFor();
    g.on("dialog", (d) => d.accept());
    const free = g.locator(".tm-days button").filter({ hasText: "آزاد" }).first();
    await free.click();
    await g.getByLabel("دلیل مسدودسازی").fill("تعمیرات");
    await button(g, "مسدود کردن").click();
    await g.locator(".tm-days .blocked").waitFor();
    await shot(g, "team-work");
    await load(p);
    await button(p, "تعلیق دسترسی").waitFor();
    await shot(p, "team");
    await p.setViewportSize({ width: 375, height: 852 });
    await shot(p, "team-mobile");
    await button(p, "تعلیق دسترسی").click();
    await agree(p);
    await p.locator(".tm-state.paused").waitFor();
    await g.reload();
    await g.locator(".tm [role=alert]").waitFor();
    await button(p, "فعال‌سازی").click();
    await agree(p);
    await button(p, "تغییر دسترسی").click();
    await p.locator(".tm dialog select").selectOption("viewer");
    await agree(p);
    await p.locator(".tm-state.invited").waitFor();
    await button(p, "لغو دسترسی").click();
    await agree(p);
    await p.locator(".tm-state.revoked").waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS owner team browser");
  } catch (e) {
    console.error(
      g.url(),
      (await g.locator("body").innerText()).slice(-300),
      p.url(),
      (await p.locator("body").innerText()).slice(-650),
    );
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
