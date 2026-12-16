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
    await p.goto(
      origin + "/properties/" + stayId + "?arrival=" + day(4) + "&departure=" + day(6) + "&guests=2",
    );
    await p.locator(".cost-total").waitFor();
    await btn("هشدار کاهش قیمت").click();
    await btn("مبلغ دلخواه").click();
    await p.locator(".pa input").fill("۳۲۰۰۰۰۰");
    assert(await btn("فعال‌سازی هشدار").isDisabled());
    await p.locator(".pa input").fill("۳۰۰۰۰۰۰");
    await p.locator(".pa-create").scrollIntoViewIfNeeded();
    await p.screenshot({ path: "artifacts/price-alert-create.png" });
    await btn("فعال‌سازی هشدار").click();
    await p.locator(".pa [role=status]").waitFor();
    await p.getByText("مدیریت هشدارها", { exact: true }).click();
    await p.locator(".pa-card").waitFor();
    await call(
      "host",
      "stays/" + stayId + "/rate",
      { version: (await find()).version, start: day(4), rateIrr: 12000000 },
      "PUT",
    );
    await btn("بررسی قیمت").click();
    await p.locator(".pa-drop").waitFor();
    await btn("تاریخچه").click();
    await p.locator(".pa-events span").filter({ hasText: "ارسال اعلان کاهش قیمت" }).waitFor();
    await p.evaluate(() => document.fonts.ready);
    for (const [width, height, file] of [
      [1440, 960, "price-alerts"],
      [390, 844, "price-alerts-mobile"],
    ]) {
      await p.setViewportSize({ width, height });
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.screenshot({ path: "artifacts/" + file + ".png", fullPage: true });
    }
    await btn("توقف").click();
    await btn("فعال‌سازی مجدد").click();
    await btn("توقف").waitFor();
    await btn("ویرایش هدف").click();
    await btn("هر کاهش قیمت").click();
    await btn("ذخیره تغییرات").click();
    await p.getByText(/شرط اعلان · هر کاهش قیمت/).waitFor();
    await p.getByText("اعلان‌های من", { exact: true }).click();
    await p.locator('article a[href="/account/price-alerts"]').first().click();
    await p.locator(".pa-card").waitFor();
    await btn("حذف").click();
    await btn("تأیید حذف").click();
    await p.locator(".pa-empty").waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS guest price alert full journey, notification, desktop and mobile");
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
