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
      PayoutDemo: "true",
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
            "access-control-allow-origin": origin,
          },
        });
      });
    }

    const path = "/admin/finance/reports";
    await p.goto(origin + path);
    await p.locator("form button[type=submit]").click();
    const shot = async (name) => {
      await p.evaluate(() => document.fonts.ready);
      assert(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        "overflow " + name,
      );
      await p.screenshot({ path: "artifacts/" + name + ".png", fullPage: true });
    };
    await p.locator(".fr-trend").waitFor();
    await shot("financial");
    await p.setViewportSize({ width: 375, height: 852 });
    await shot("financial-mobile");
    await p.locator(".fr-trend select").selectOption("1");
    assert.equal(await p.locator(".fr-bars button").count(), 30);
    await p.locator(".fr-bars button").first().click();
    await p.setViewportSize({ width: 1440, height: 960 });
    const excel = async (mode) => {
      await p.getByRole("button", { name: "خروجی اکسل", exact: true }).click();
      const dlg = p.locator("dialog.fn-modal");
      await dlg.locator("select").selectOption(mode);
      assert(await dlg.locator("button.fn-primary").isDisabled());
      await dlg.locator("textarea").fill("تطبیق گزارش مالی دوره آزمایشی");
      await dlg.locator("input[type=checkbox]").check();
      if (mode === "full") await shot("financial-export");
      const pending = p.waitForEvent("download");
      await dlg.locator("button.fn-primary").click();
      const file = await pending;
      assert(file.suggestedFilename().endsWith(mode + ".xlsx"));
      await file.saveAs("artifacts/financial-browser-" + mode + ".xlsx");
      await dlg.waitFor({ state: "detached" });
    };
    await excel("full");
    await p.getByRole("link", { name: "به تفکیک مالک", exact: true }).click();
    await p.locator(".fr-table article").first().waitFor();
    await shot("financial-owners");
    await p.locator(".fr-table article").filter({ hasText: "demo-payout" }).locator("a").click();
    await p.locator(".fr-table article").first().waitFor();
    assert.equal(new URL(p.url()).searchParams.get("owner"), "demo-payout");
    await p.locator(".fn-filter select").selectOption("commission");
    await p.locator(".fn-filter button").click();
    await p.waitForURL(/kind=commission/);
    await p.locator(".fr-table article").first().waitFor();
    assert.equal(await p.locator(".fr-table article").count(), 1);
    await shot("financial-entries");
    await excel("summary");
    await p.locator(".fn-filter input[name=owner]").fill("not-an-owner");
    await p.locator(".fn-filter button").click();
    await p.locator(".fr .fn-empty a").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "PASS financial dashboard, grouping, owner, filters, empty results, full and summary downloads, mobile",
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
