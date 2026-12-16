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
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-smart-"));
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

    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(join(cwd, "jaman-demo-v3.db"));
    const today = (
      await (await fetch(url + "/api/v1/workspace", { headers: { Authorization: "Bearer host" } })).json()
    ).today;
    const id = () => require("node:crypto").randomUUID().toUpperCase();
    const insert = db.prepare(
      "INSERT INTO Stays(Id,Owner,Title,City,Kind,Description,Capacity,RateIrr,Picture,Status,Reason,Version) VALUES(?,?,?,'رامسر','ویلا','آزمون',5,?,1,'published','',?)",
    );
    const mine = id();
    insert.run(mine, "host", "ویلای ساحلی آفتاب", 24000000, id());
    const solo = id();
    insert.run(solo, "host", "کلبه ییلاقی", 13000000, id());
    db.prepare("UPDATE Stays SET City='آزمون' WHERE Id=?").run(solo);
    const extras = ["ایوان اختصاصی", "پارکینگ سرپوشیده", "میز بیلیارد", "استخر آب گرم"].map((name, i) => {
      const key = id();
      db.prepare(
        "INSERT INTO Amenities(Id,Name,Published,Category,SortOrder,Revision) VALUES(?,?,1,'general',?,1)",
      ).run(key, name, i);
      return key;
    });
    const attach = (unit, n) =>
      extras
        .slice(0, n)
        .forEach((key) =>
          db.prepare("INSERT INTO StayAmenities(StayId,AmenityId) VALUES(?,?)").run(unit, key),
        );
    attach(mine, 2);
    for (const [i, title] of ["خانه دریا", "ویلای سپیدار", "باغ ساحلی نارنج", "ویلای مهتاب"].entries()) {
      const peer = id();
      insert.run(peer, "host2", title, 18000000 + i * 3000000, id());
      attach(peer, i + 1);
      for (const n of [2, 3, 4])
        db.prepare("INSERT INTO DailyRates(StayId,Night,RateIrr) VALUES(?,?,?)").run(
          peer,
          new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10),
          20000000 + i * 3000000 + (n === 3 ? 2000000 : 0),
        );
    }
    db.close();
    p.setDefaultTimeout(11000);
    const root = p.locator(".sp");
    const shot = async (n) => {
      await p.evaluate(() => window.scrollTo(0, 0));
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.screenshot({ path: "artifacts/" + n + ".png", fullPage: true });
    };
    await p.goto("http://localhost:3001/host/pricing?unit=" + mine.toLowerCase());
    const rows = root.locator(".sp-row");
    await rows.first().waitFor();
    assert.equal(await rows.count(), 7);
    const confirm = root.locator(".sp-confirm input"),
      save = root.locator(".sp-confirm button");
    assert(await save.isDisabled());
    await confirm.check();
    await rows.first().locator("input").uncheck();
    assert(!(await confirm.isChecked()));
    await shot("smart");
    await p.setViewportSize({ width: 390, height: 844 });
    await shot("smart-mobile");
    const count = await root.locator(".sp-on").count();
    await confirm.check();
    await save.click();
    await root.getByRole("status").waitFor();
    const workspace = await (
      await fetch(url + "/api/v1/workspace", { headers: { Authorization: "Bearer host" } })
    ).json();
    const changed = workspace.dailyRates.filter((r) => r.stayId === mine.toLowerCase());
    assert.equal(changed.length, count);
    assert(!changed.some((r) => r.night === today));
    await p.reload();
    await rows.first().waitFor();
    assert.equal(await root.getByText("نرخ روزانه محفوظ", { exact: true }).count(), count);
    await root.locator("select").first().selectOption(solo.toLowerCase());
    assert.equal(await rows.count(), 0);
    await root.getByText("دریافت پیشنهاد").click();
    await root.getByText(/کمتر از سه نمونه مشابه/).waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS smart pricing web");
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
