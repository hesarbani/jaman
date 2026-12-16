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
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-search-"));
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
    const ids = ["سونا خشک", "پارکینگ اختصاصی", "میز بیلیارد"].map((name, i) => {
      const key = id();
      db.prepare(
        "INSERT INTO Amenities(Id,Name,Published,Category,SortOrder,Revision,Icon) VALUES(?,?,1,?,?,1,?)",
      ).run(key, name, ["outdoor", "general", "entertainment"][i], i, ["pool", "car", "game"][i]);
      return key;
    });
    for (let i = 0; i < 14; i++) {
      const key = id();
      insert.run(
        key,
        "host2",
        "ویلای دریایی " + ["سپیدار", "ساحل", "مهتاب", "آفتاب"][i % 4] + " " + (i + 1),
        14000000 + i * 1000000,
        id(),
      );
      db.prepare("UPDATE Stays SET Picture=? WHERE Id=?").run(i % 4, key);
      const link = db.prepare("INSERT INTO StayAmenities(StayId,AmenityId) VALUES(?,?)");
      if (i < 4) link.run(key, ids[0]);
      if (i > 1 && i < 6) link.run(key, ids[1]);
      if (i === 9) link.run(key, ids[2]);
      if (i === 0)
        db.prepare("INSERT INTO DailyRates(StayId,Night,RateIrr) VALUES(?,?,?)").run(key, today, 33000000);
    }
    db.close();
    p.setDefaultTimeout(13000);
    const home = "http://localhost:3000/search?q=دریایی";
    await p.route("https://tile.openstreetmap.org/**", (r) => r.abort());
    const shot = async (n) => {
      await p.evaluate(() => scrollTo(0, 0));
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.screenshot({ path: "artifacts/" + n + ".png", fullPage: true });
    };
    const root = p.locator(".as-layout"),
      rows = p.locator(".listing");
    const check = (name) => root.getByRole("checkbox", { name, exact: true });
    const search = root.getByLabel("جست‌وجوی امکانات");
    await p.goto(home);
    await rows.first().waitFor();
    assert.equal(await rows.count(), 12);
    await root.getByText("بعدی", { exact: true }).click();
    assert.equal(await rows.count(), 2);
    await search.fill("پاركينگ");
    await check("پارکینگ اختصاصی").check();
    assert.equal(await rows.count(), 4);
    await search.fill("");
    await check("سونا خشک").check();
    assert.equal(await rows.count(), 2);
    await root.getByText("حداقل یکی", { exact: true }).click();
    assert.equal(await rows.count(), 6);
    await shot("amenity-search");
    await p.reload();
    await rows.first().waitFor();
    assert.equal(await rows.count(), 6);
    assert.equal(new URL(p.url()).searchParams.getAll("amenity").length, 2);
    assert((await rows.first().innerText()).includes("۲ از ۲"));
    await root.getByLabel("مرتب‌سازی").selectOption("cheap");
    assert((await rows.first().innerText()).includes("۱٬۴۰۰٬۰۰۰"));
    await rows.first().locator("button.primary").click();
    await p.locator(".pd .gg-mosaic, .pd .gg-empty").waitFor();
    await p.locator(".pd-extra a").click();
    await p.waitForURL(/\/search\?/);
    await rows.first().waitFor();
    assert.equal(await rows.count(), 6);
    await root.getByText("همه موارد", { exact: true }).click();
    await check("میز بیلیارد").check();
    await root.getByText("نمایش اقامتگاه‌های دارای حداقل یک مورد").click();
    assert.equal(await rows.count(), 7);
    await root.getByText("نمایش نقشه", { exact: true }).click();
    await root.locator(".as-pin").first().waitFor();
    await root.getByText("بستن نقشه", { exact: true }).click();
    const tomorrow = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);
    await p.goto(
      home +
        "&arrival=" +
        today +
        "&departure=" +
        tomorrow +
        "&limit=1500000&amenity=" +
        ids[0].toLowerCase(),
    );
    await rows.first().waitFor();
    assert.equal(await rows.count(), 1);
    assert((await rows.first().innerText()).includes("۱٬۵۰۰٬۰۰۰"));
    await p.setViewportSize({ width: 390, height: 844 });
    await p.reload();
    await rows.first().waitFor();
    await root.locator(".as-options summary").click();
    await search.fill("سونا");
    await shot("amenity-search-mobile");
    await check("سونا خشک").uncheck();
    await root.getByText(/مشاهده نتایج/).click();
    await root.getByLabel("حداکثر قیمت هر شب").fill("۱۲۰۰۰۰۰");
    await root.locator(".as-empty").waitFor();
    await require("./map-search.cjs")({ p, home, url, cwd, id, rows, root, shot, ids });
    assert.deepEqual(errors, []);
    console.log(
      "PASS guest amenities, all/any, counts, URL, pagination, map fallback, nightly pricing and mobile",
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
