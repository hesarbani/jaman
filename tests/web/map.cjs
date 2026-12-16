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
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-map-"));
  const api = spawn("dotnet", [resolve("API/src/Jaman.Api/bin/Debug/net10.0/Jaman.Api.dll")], {
    cwd,
    windowsHide: true,
    env: {
      ...process.env,
      ASPNETCORE_URLS: "http://127.0.0.1:0",
      ASPNETCORE_ENVIRONMENT: "Development",
      LocalDemo: "true",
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

    const dialog = p.locator(".mp-dialog"),
      map = p.locator(".mp-map"),
      banner = p.locator(".mp-banner");
    const open = async () => {
      await banner.locator("button").click();
      await map.locator(".leaflet-control-zoom").waitFor();
    };
    const live = process.env.LIVE_MAP === "1";
    if (!live)
      await p.route("https://tile.openstreetmap.org/**", (r) =>
        r.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="lightblue"/></svg>',
        }),
      );
    await p.goto("http://localhost:3001/properties");
    await p.getByText("تعیین موقعیت روی نقشه", { exact: true }).first().click();
    await open();
    await p.waitForTimeout(live ? 4500 : 300);
    console.log("loaded", await map.locator(".leaflet-tile-loaded").count());
    if (live) await p.screenshot({ path: "artifacts/map-init.png" });
    await map.click({ position: { x: 280, y: 165 }, timeout: 5000 });
    const marker = dialog.locator(".mp-marker"),
      read = () => dialog.locator(".mp-location bdi").innerText();
    await marker.waitFor();
    const before = await read(),
      box = await marker.boundingBox();
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.mouse.down();
    await p.mouse.move(box.x + 70, box.y + 60, { steps: 10 });
    await p.mouse.up();
    const picked = await read();
    assert.notEqual(picked, before);
    if (live) await p.screenshot({ path: "artifacts/map.png" });
    await dialog.getByText("تأیید موقعیت", { exact: true }).click();
    assert.equal(await banner.locator("bdi").innerText(), picked);
    await p.locator(".lw-save").click();
    await p.locator(".lw-list a").first().click();
    await banner.locator("bdi").waitFor();
    assert.equal(await banner.locator("bdi").innerText(), picked);
    await p.setViewportSize({ width: 375, height: 852 });
    await p.context().grantPermissions(["geolocation"], { origin: "http://localhost:3001" });
    await p.context().setGeolocation({ latitude: 37.205, longitude: 50.01, accuracy: 25 });
    await open();
    await dialog.getByText("موقعیت فعلی من", { exact: true }).click();
    await dialog.getByText("37.205000, 50.010000", { exact: true }).waitFor({ timeout: 5000 });
    await p.waitForTimeout(live ? 3500 : 300);
    assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
    if (live) await p.screenshot({ path: "artifacts/map-mobile.png" });
    await dialog.getByText("انصراف", { exact: true }).click();
    assert.equal(await banner.locator("bdi").innerText(), picked);
    await p.locator(".mp-clear").click();
    const abort = (r) => r.abort();
    await p.route("https://tile.openstreetmap.org/**", abort);
    await open();
    await dialog.getByText("تلاش مجدد").waitFor();
    if (!live) {
      await p.unroute("https://tile.openstreetmap.org/**", abort);
      await dialog.getByText("تلاش مجدد").click();
      await map.locator(".leaflet-tile-loaded").first().waitFor();
      await dialog.getByRole("button", { name: "انتخاب مرکز نقشه" }).click();
      await marker.waitFor();
    }
    await p.keyboard.press("Escape");
    await p.locator(".mp summary").click();
    await p.fill("[name=latitude]", "36.21");
    await p.fill("[name=longitude]", "51.21");
    assert.equal(await banner.locator("bdi").innerText(), "36.210000, 51.210000");
    if (!live) {
      await p.goto("http://localhost:3001/properties/new");
      await require("./listing-steps.cjs").basic(
        p,
        "آزمون تعیین موقعیت",
        "رامسر",
        "آزمون انتخاب مختصات ملک",
      );
      await open();
      assert(await dialog.getByText("تأیید موقعیت").isDisabled());
      await dialog.getByRole("button", { name: "انتخاب مرکز نقشه" }).click();
      await dialog.getByText("تأیید موقعیت").click();
      assert.match(await banner.locator("bdi").innerText(), /^36\.[0-9]+, 50\./);
      await p.fill("[name=city]", "تهران");
      assert.equal(await banner.locator("bdi").count(), 0);
    }
    assert.deepEqual(errors, []);
    console.log("PASS owner map, drag, draft, mobile, GPS, cancel, clear and offline manual entry");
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
