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
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-profile-"));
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

    const host = "http://localhost:3001/host/profile";
    await p.goto(host);
    await p.locator(".op-banner a").click();
    const form = p.locator("form.op");
    await form.locator("[name=business]").fill("خانه‌های سبز");
    await form.locator("[name=email]").fill("owner@example.org");
    await form.locator("[name=province]").selectOption({ index: 1 });
    await form.locator("[name=city]").selectOption({ index: 1 });
    const city = await form.locator("[name=city] option:checked").innerText();
    await form.locator("[name=year]").fill("۱۳۹۹");
    await form.locator("[value=fa]").check();
    await form.locator("[value=en]").check();
    const bio =
      "از سال ۱۳۹۹ میزبان مسافران هستم و برای برنامه‌ریزی سفر و آشنایی با دیدنی‌های منطقه راهنمایی‌تان می‌کنم.";
    await form.locator("[name=bio]").fill(bio);
    const picture = await p.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 200;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#086651";
      ctx.fillRect(0, 0, 200, 200);
      ctx.fillStyle = "white";
      ctx.font = "68px sans-serif";
      ctx.fillText("ج", 80, 120);
      return canvas.toDataURL().split(",")[1];
    });
    await form
      .locator("[name=avatar]")
      .setInputFiles({ name: "sample.png", mimeType: "image/png", buffer: Buffer.from(picture, "base64") });
    await form.locator("canvas").waitFor();
    await form.locator("[name=confirm]").check();
    await p.screenshot({ path: "artifacts/profile-edit.png", fullPage: true });
    await form.locator("button[type=submit]").click();
    await p.locator(".op-banner canvas").waitFor();
    await p.locator(".op-side canvas").waitFor();
    await p.goto(host);
    assert.equal(await p.locator(".op-bio").innerText(), bio);
    assert((await p.locator(".op dl").innerText()).includes("۱۳۹۹"));
    assert((await p.locator(".op-banner").innerText()).includes(city));
    assert((await p.locator(".op-stay").count()) > 1);
    assert.equal(await p.locator("progress").getAttribute("value"), "100");
    await p.screenshot({ path: "artifacts/profile.png", fullPage: true });
    await p.setViewportSize({ width: 375, height: 852 });
    async function checkWidth() {
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await checkWidth();
    await p.screenshot({ path: "artifacts/profile-mobile.png", fullPage: true });
    await p.locator(".op-banner a").click();
    await form.locator("canvas").waitFor();
    await checkWidth();
    await p.screenshot({ path: "artifacts/profile-edit-mobile.png", fullPage: true });
    await form.locator(".danger").click();
    await form.locator("[name=confirm]").check();
    await form.locator("button[type=submit]").click();
    await p.locator(".op-banner span.op-photo").waitFor();
    assert.equal(await p.locator(".op-bio").innerText(), bio);
    assert.deepEqual(errors, []);
    console.log("PASS owner profile, photo, multiple properties, persistence, mobile edit and removal");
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
