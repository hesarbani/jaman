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
    const id = await call("guest", "bookings", {
      stayId,
      version: (await find()).version,
      arrival: day(4),
      departure: day(6),
      guests: 2,
      expectedIrr: 32000000,
    });
    const btn = (name) => p.getByRole("button", { name, exact: true });
    const title = (name) => p.getByRole("heading", { name, exact: true }).waitFor();
    await p.goto(origin + "/account/bookings/" + id);
    await p.locator('a[href="/payment/' + id + '"]').click();
    await title("در انتظار تأیید مالک");
    await call("host", "bookings/" + id, { status: "confirmed", reason: "" });
    await p.goto(origin + "/account/messages?booking=" + id);
    await p.getByText(/این گفتگو در دسترس نیست/).waitFor();
    assert.equal(await p.locator(".bc textarea").count(), 0);
    await p.locator('.bc a[href="/payment/' + id + '"]').click();
    await title("انتخاب روش پرداخت");
    await p.locator(".cost-total").waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "artifacts/guest-payment.png", fullPage: true });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.screenshot({ path: "artifacts/guest-payment-mobile.png", fullPage: true });
    const start = () => btn("شروع پرداخت آزمایشی").click();
    await start();
    await btn("پرداخت ناموفق").click();
    await start();
    await btn("قطع ارتباط").click();
    await p.locator(".jp [role=alert]").waitFor();
    const path = "bookings/" + id + "/payments";
    const attempt = (await call("guest", path)).attempts[0].id;
    await p.goto(origin + "/payment/" + id + "?attempt=" + attempt + "&Status=OK&Authority=fake");
    await title("در انتظار نتیجه پرداخت");
    await btn("پرداخت موفق آزمایشی").click();
    await title("پرداخت موفق");
    await p.reload();
    await title("پرداخت موفق");
    await p.getByText("گفتگو با میزبان", { exact: true }).waitFor();
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.setViewportSize({ width: 1440, height: 960 });
    await p.locator(".cost-total").waitFor();
    await p.screenshot({ path: "artifacts/guest-receipt.png", fullPage: true });
    await p.getByRole("link", { name: "گفتگو با میزبان", exact: true }).click();
    await p.locator(".bc-log .bc-empty").waitFor();
    await btn("تحویل کلید").click();
    const composer = p.getByLabel("متن پیام");
    assert.match(await composer.inputValue(), /کلید/);
    const chat = "chats/" + id;
    assert.equal((await call("host", chat)).items.length, 0);
    const text = "سلام، حدود ساعت ۴ عصر می‌رسیم. برای تحویل کلید کجا بیاییم؟";
    await composer.fill(text);
    await btn("ارسال پیام").click();
    await p.locator(".bc-log").getByText(text).waitFor();
    const sent = (await call("host", chat)).items[0];
    assert.equal(sent.body, text);
    await call("host", chat + "/read", { messageId: sent.id }, "PUT");
    await p.goto(origin + "/account/bookings");
    const reply = "سلام، خوش آمدید! در ورودی ویلا منتظرتان هستم. پارکینگ کنار در اصلی است.";
    await call("host", chat, { requestId: randomUUID(), body: reply }, "PUT");
    await p.reload();
    const card = p.locator('.bc-trip-list a[href="/account/messages?booking=' + id + '"]');
    await card.locator("em").waitFor();
    await card.click();
    await p.locator(".bc-log").getByText(reply).waitFor();
    await p.getByLabel("خوانده شده", { exact: true }).waitFor();
    await p.locator(".bc-card em").waitFor({ state: "detached" });
    await p.evaluate(() => document.fonts.ready);
    for (const [width, height, file] of [
      [1440, 960, "guest-chat"],
      [390, 844, "guest-chat-mobile"],
    ]) {
      await p.setViewportSize({ width, height });
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.screenshot({ path: "artifacts/" + file + ".png", fullPage: true });
    }
    await p.locator(".bc-info a").click();
    await title("پرداخت موفق");
    assert.deepEqual(errors, []);
    console.log("PASS guest checkout, receipt, gated chat, read status and trip inbox desktop + mobile");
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
