const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const origin = "http://localhost:3000";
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
      ReconciliationDemo: "true",
      RefundDemo: "true",
      FinanceDemo: "false",
      Payments__Provider: "Simulation",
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

    const { randomUUID } = require("node:crypto");
    async function call(actor, path, body, method) {
      const res = await fetch(url + "/api/v1/" + path, {
        method: method || (body ? "POST" : "GET"),
        headers: {
          Authorization: "Bearer " + actor,
          "Content-Type": "application/json",
          "Idempotency-Key": randomUUID(),
        },
        body: JSON.stringify(body),
      });
      const text = await res.text();
      assert(res.ok, path + " " + text.slice(0, 200));
      return text ? JSON.parse(text) : null;
    }
    const stayId = await call("host", "stays", {
      title: "ویلای جنگلی رامسر",
      city: "رامسر",
      kind: "ویلا",
      description: "اقامتگاه جنگلی با چشم‌انداز کوهستان",
      capacity: 4,
      picture: 0,
      rateIrr: 16000000,
    });
    const find = async () => (await call("host", "workspace")).stays.find((x) => x.id === stayId);
    await call("admin", "stays/" + stayId + "/review", {
      status: "published",
      version: (await find()).version,
      reason: "بررسی اقامتگاه",
    });
    const today = (await call("guest", "workspace")).today;
    const day = (i) => new Date(Date.parse(today) + i * 86400000).toISOString().slice(0, 10);

    const btn = (name) => p.getByRole("button", { name, exact: true });
    const home =
      origin +
      "/trip-planner?q=" +
      encodeURIComponent("رامسر") +
      "&arrival=" +
      day(4) +
      "&departure=" +
      day(6) +
      "&guests=2";
    await p.goto(home);
    await p.locator(".tp-day").first().waitFor();
    await p.locator("[name=tripBudget]").fill("۱");
    await btn("ساخت برنامه سفر").click();
    await btn("برداشتن محدودیت بودجه").click();
    await p.locator("[name=tripBudget]").fill("۴۰۰۰۰۰۰");
    await btn("خانوادگی").click();
    await btn("آرام و با استراحت").click();
    await btn("ساخت برنامه سفر").click();
    await p.locator(".tp-day").first().waitFor();
    const choice = p.locator(".tp-options button").filter({ hasText: "ویلای جنگلی رامسر" });
    if (await choice.count()) await choice.click();
    await p.locator(".tp-stay h2").getByText("ویلای جنگلی رامسر").waitFor();
    assert.equal(await p.locator(".tp-day").count(), 3);
    assert.match(await p.locator(".tp-bill").innerText(), /۳٬۲۰۰٬۰۰۰/);
    const old = await p.locator(".tp-day").first().innerText();
    await btn("پیشنهاد دیگر").click();
    await p.waitForFunction((t) => document.querySelector(".tp-day")?.innerText !== t, old);
    if (await choice.count()) await choice.click();
    await btn("ذخیره برنامه").click();
    await btn("مشاهده برنامه").waitFor();
    await p.evaluate(() => document.fonts.ready);
    for (const [width, height, file] of [
      [1440, 960, "trip-planner"],
      [390, 844, "trip-planner-mobile"],
    ]) {
      await p.setViewportSize({ width, height });
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.screenshot({ path: "artifacts/" + file + ".png", fullPage: true });
    }
    await p.reload();
    await btn("مشاهده برنامه").click();
    await p.locator(".tp-stay").getByText("ویلای جنگلی رامسر").waitFor();
    const link = p.getByRole("link", { name: "مشاهده و رزرو" });
    assert((await link.getAttribute("href")).includes(stayId));
    await link.click();
    await p.locator(".cost-total").waitFor();
    assert.match(await p.locator(".cost-total").innerText(), /۳٬۲۰۰٬۰۰۰/);
    await p.goto(home);
    await btn("حذف").click();
    await btn("تأیید حذف").click();
    await p.getByText("هنوز برنامه‌ای ذخیره نکرده‌اید.").waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS private itinerary, date handoff, budget and checkout price");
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
