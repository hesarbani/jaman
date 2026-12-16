const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const origin = "http://localhost:3002";
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(35000);

  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const { spawn } = require("node:child_process");
  const { mkdtempSync } = require("node:fs");
  const { resolve, join } = require("node:path");
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-gallery-"));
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

    const host = "http://localhost:3001/host/gallery";
    const file = async (color, wide = false) => ({
      name: "test.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        await p.evaluate(
          ([color, wide]) => {
            const c = document.createElement("canvas");
            c.width = wide ? 800 : 600;
            c.height = 400;
            const ctx = c.getContext("2d");
            const g = ctx.createLinearGradient(0, 0, c.width, 400);
            g.addColorStop(0, color);
            g.addColorStop(1, "#122a47");
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, c.width, 400);
            ctx.fillStyle = "white";
            ctx.font = "32px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText("عکس آزمایشی جامان", c.width / 2, 200);
            return c.toDataURL().split(",")[1];
          },
          [color, wide],
        ),
        "base64",
      ),
    });
    const album = p.locator(".og");
    const button = (name) => album.getByRole("button", { name, exact: true });
    const upload = async (name, photos) => {
      await album.locator("[name=" + name + "]").setInputFiles(photos);
      await album.locator("fieldset:enabled").waitFor();
    };
    await p.goto("http://localhost:3001/properties");
    await p.locator(".lw-nav").getByText("گالری تصاویر",{exact:true}).click();
    await p.waitForURL(host);
    await album.locator(".ge-drop").waitFor();
    await p.screenshot({ path: "artifacts/gallery.png", fullPage: true });
    const first = await album.locator("[name=stay]").inputValue();
    const a = await file("#159871"),
      b = await file("#be7041"),
      c = await file("#415edb");
    await upload("images", [a, b, c]);
    await album.locator(".ge-strip button").nth(2).waitFor();
    await album.locator("[name=caption]").fill("نمای ورودی");
    await button("عکس ۲").click();
    await album.locator("[name=caption]").fill("حیاط");
    await button("انتخاب به‌عنوان عکس اصلی").click();
    assert.equal(await album.locator("[name=caption]").inputValue(), "حیاط");
    await button("یک جایگاه بعد").click();
    await button("یک جایگاه قبل").click();
    await upload("images", a);
    await album.getByText(/عکس تکراری/).waitFor();
    await button("عکس ۳").click();
    await upload("replace", await file("#934a8d"));
    await button("حذف عکس").click();
    await button("بازگردانی آخرین تغییر").click();
    assert.equal(await album.locator(".ge-strip button").count(), 3);
    await upload("panorama", await file("#008978", true));
    await album.locator(".ge-main canvas.wide").waitFor();
    await button("نمایش بزرگ").click();
    await album.locator("dialog canvas").waitFor();
    await button("بستن").click();
    await button("عکس ۱").click();
    await album.locator("[name=confirm]").check();
    await p.screenshot({ path: "artifacts/gallery-manage.png", fullPage: true });
    await p.setViewportSize({ width: 375, height: 852 });
    await p.screenshot({ path: "artifacts/gallery-mobile.png", fullPage: true });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await album.locator("button[type=submit]").click();
    await album.getByText(/تغییرات گالری برای بررسی ارسال شد/).waitFor();
    await p.reload();
    await album.locator(".ge-main canvas").waitFor();
    assert.equal(await album.locator("[name=caption]").inputValue(), "حیاط");
    assert.equal(await album.locator(".ge-strip button").count(), 4);
    await album.locator("[name=stay]").selectOption({ index: 1 });
    await album.locator(".ge-guide").waitFor();
    assert.notEqual(first, await album.locator("[name=stay]").inputValue());
    assert.deepEqual(errors, []);
    console.log(
      "PASS gallery multi-upload, ordering, duplicate, replace, undo, panorama, mobile, persistence and isolation",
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
