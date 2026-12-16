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
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-banks-"));
  const api = spawn("dotnet", [resolve("API/src/Jaman.Api/bin/Debug/net10.0/Jaman.Api.dll")], {
    cwd,
    windowsHide: true,
    env: {
      ...process.env,
      ASPNETCORE_URLS: "http://127.0.0.1:0",
      ASPNETCORE_ENVIRONMENT: "Development",
      LocalDemo: "true",
      FinanceDemo: "true",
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

    const home = "http://localhost:3001",
      path = home + "/host/bank-accounts";
    const root = p.locator(".ob"),
      dialog = root.locator("dialog"),
      card = (s) => root.locator('[data-suffix="' + s + '"]');
    const submit = async (s) => {
      const suffix = dialog.locator("[name=suffix]"),
        button = dialog.locator("button[type=submit]");
      await suffix.fill("۹۹۹۹");
      await dialog.locator("[name=confirm]").check();
      assert(await button.isDisabled());
      await suffix.fill(s);
      await dialog.locator("[name=confirm]").check();
      await button.click();
      await dialog.waitFor({ state: "detached", timeout: 7500 });
      await root.locator("[role=status]").waitFor();
    };
    const add = async (i, s) => {
      await root.locator(".ob-add").click();
      await dialog.locator("[name=sample]").selectOption({ index: i });
      await submit(s);
    };
    await p.goto(home + "/earnings");
    await p.getByText("مدیریت حساب‌های بانکی", { exact: true }).click();
    await root.waitFor();
    assert(await card("0000").locator(".ob-archive").isDisabled());
    await add(1, "۱۰۰۱");
    await card("1001").locator(".ob-default").click();
    await submit("1001");
    await add(2, "1002");
    await p.reload();
    await root.locator(".primary-bank").waitFor();
    assert.equal(await root.locator(".primary-bank").getAttribute("data-suffix"), "1001");
    assert(!/IR85|demo-bank-|ProviderToken/.test(await root.innerText()));
    await p.screenshot({ path: "artifacts/banks.png", fullPage: true });
    await p.setViewportSize({ width: 375, height: 852 });
    await card("1002").locator(".ob-default").click();
    await p.screenshot({ path: "artifacts/banks-mobile.png" });
    assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await submit("1002");
    assert.equal(await root.locator(".primary-bank").getAttribute("data-suffix"), "1002");
    await card("1001").locator(".ob-archive").click();
    await submit("1001");
    assert.equal(await card("1001").count(), 0);
    await root.getByRole("button", { name: /^بایگانی \(/ }).click();
    await card("1001").waitFor();
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.goto(home + "/properties/new");
    const { basic, next } = require("./listing-steps.cjs");
    await basic(p, "ویلای آزمون حساب", "رامسر", "آزمون انتخاب حساب بانکی مالک");
    await next(p, 3);
    await next(p, 4);
    await require("./listing-steps.cjs").finish(p, false, async () => {
      await p.locator("[name=bank]").waitFor({ state: "attached", timeout: 4000 });
      assert((await p.locator("[name=bank] option:checked").innerText()).includes("1002"));
      assert(!(await p.locator("[name=bank]").innerText()).includes("1001"));
    });
    await p.goto(path);
    await card("1002").waitFor();
    assert(await card("1002").locator(".ob-archive").isDisabled());
    assert.deepEqual(errors, []);
    console.log(
      "PASS owner bank add, masked display, pending guard, confirmation, default, archive, mobile and listing",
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
