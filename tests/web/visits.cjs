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
    for (const page of [p, g]) {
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
    const home = "http://localhost:3001/host/checkin";
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(join(cwd, "jaman-demo-v3.db"));
    const today = (
      await (await fetch(url + "/api/v1/workspace", { headers: { Authorization: "Bearer host" } })).json()
    ).today;
    const next = new Date(Date.parse(today) + 2 * 86400000).toISOString().slice(0, 10);
    try {
      db.prepare("UPDATE Bookings SET Arrival=?, Departure=? WHERE Title='Villa'").run(today, next);
      db.exec("UPDATE Stays SET Title='ویلا باغ سپیدار', City='رامسر' WHERE Title='villa'");
    } finally {
      db.close();
    }
    const root = p.locator(".vi");
    const button = (name) => root.getByRole("button", { name, exact: true });
    const shot = async (n) => {
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.screenshot({ path: "artifacts/" + n + ".png", fullPage: true });
    };
    await p.goto(home);
    await button("ثبت ورود").waitFor();
    await p.getByLabel("وضعیت اقامت").selectOption("arrivals");
    await button("ثبت ورود").waitFor();
    const link = await root.locator('article a[href^="/reservations/"]').first().getAttribute("href");
    await shot("visits");
    await button("ثبت ورود").click();
    await root.locator("dialog textarea").fill("کلید به مسافر تحویل شد.");
    assert(await button("تأیید و ثبت ورود").isDisabled());
    await root.locator("[name=confirm]").check();
    await shot("visit-entry");
    await button("تأیید و ثبت ورود").click();
    await button("ثبت خروج").waitFor();
    await p.setViewportSize({ width: 375, height: 852 });
    await p.goto("http://localhost:3001" + link);
    await p.getByText(/ورود ثبت‌شده/).waitFor();
    assert.equal(await p.getByText("لغو رزرو", { exact: true }).count(), 0);
    await p.getByRole("link", { name: "ورود و خروج مسافر", exact: true }).click();
    await button("ثبت خروج").click();
    await root.locator("[name=confirm]").check();
    assert(await button("تأیید و ثبت خروج").isDisabled());
    await root.locator("dialog textarea").fill("مسافر یک روز زودتر برگشت.");
    assert(!(await root.locator("[name=confirm]").isChecked()));
    await root.locator("[name=confirm]").check();
    await shot("visit-exit");
    await button("تأیید و ثبت خروج").click();
    await root.getByText("خروج ثبت‌شده", { exact: true }).waitFor();
    await p.reload();
    await root.getByText("مسافر یک روز زودتر برگشت.").waitFor();
    await shot("visit-history");
    await g.goto("http://localhost:3000/account/bookings/" + link.split("/").pop());
    await g.getByText(/خروج ثبت‌شده/).waitFor();
    assert(!(await g.locator("body").innerText()).includes("مسافر یک روز زودتر"));
    assert.deepEqual(errors, []);
    console.log("PASS visits browser");
  } catch (e) {
    console.error(
      g.url(),
      (await g.locator("body").innerText()).slice(-300),
      p.url(),
      (await p.locator("body").innerText()).slice(-650),
    );
    throw e;
  } finally {
    await Promise.all([p,g].map(page=>page.unrouteAll({ behavior: "wait" })));
    api.kill();
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
