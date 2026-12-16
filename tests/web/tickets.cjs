const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const origin = "http://localhost:3002";
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(55000);

  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const { spawn } = require("node:child_process");
  const { mkdtempSync } = require("node:fs");
  const { resolve, join } = require("node:path");
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-ticket-"));
  const api = spawn("dotnet", [resolve("API/src/Jaman.Api/bin/Debug/net10.0/Jaman.Api.dll")], {
    cwd,
    windowsHide: true,
    env: {
      ...process.env,
      ASPNETCORE_URLS: "http://127.0.0.1:0",
      ASPNETCORE_ENVIRONMENT: "Development",
      LocalDemo: "true",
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

    const path = origin + "/support",
      guest = "http://localhost:3000/support",
      host = "http://localhost:3001/support";
    const button = (name) => p.locator(".tk").getByRole("button", { name, exact: true });
    const save = async (text) => {
      await p.locator(".tk textarea").fill(text);
      await p.locator(".tk [name=confirm]").check();
      await button("تأیید و ثبت").click();
      await p.locator(".tk dialog").waitFor({ state: "hidden" });
      await p.locator(".tk-message").getByText(text, { exact: true }).waitFor();
    };
    await p.goto(path);
    await p.locator("form button[type=submit]").click();
    await p.locator(".tk article").first().waitFor();
    await p.goto(guest);
    await button("ثبت تیکت").click();
    await p.locator(".tk [name=subject]").fill("پیگیری وضعیت پرداخت رزرو");
    await p.locator(".tk [name=department]").selectOption("booking");
    await save("مبلغ از حساب کم شده ولی تأیید رزرو را دریافت نکرده‌ام.");
    const id = p.url().split("/").pop();
    await p.goto(path);
    await p.locator(".tk article").filter({ hasText: "پیگیری وضعیت پرداخت" }).getByRole("link").click();
    await button("پذیرش تیکت").click();
    await save("بررسی اولیه درخواست مسافر");
    await button("تغییر اولویت").click();
    await p.locator("[name=priority]").selectOption("urgent");
    await save("زمان ورود مسافر نزدیک است.");
    const bytes = await p.screenshot({ type: "jpeg", clip: { x: 0, y: 0, width: 350, height: 180 } });
    await button("یادداشت داخلی").click();
    await p
      .locator(".tk input[type=file]")
      .setInputFiles({ name: "case.jpg", mimeType: "image/jpeg", buffer: bytes });
    await p.locator(".tk dialog img").waitFor();
    await save("بررسی داخلی با واحد مالی هماهنگ شد.");
    const urlTicket = url + "/api/v1/tickets/" + id;
    const get = async (key, suffix = "") =>
      fetch(urlTicket + suffix, { headers: { Authorization: "Bearer " + key } });
    const data = await (await get("admin")).json();
    const file = data.entries.find((x) => x.action === "note").id;
    assert.equal((await get("guest", "?attachment=" + file)).status, 404);
    assert.equal((await get("host")).status, 404);
    await button("نمایش تصویر").click();
    await p.waitForFunction(() => document.querySelector(".tk-message img")?.naturalWidth > 0);
    await button("ارجاع تیکت").click();
    await p.locator("[name=department]").selectOption("finance");
    await save("تطبیق شماره مرجع با گزارش بانکی");
    await button("پاسخ به کاربر").click();
    await save("لطفاً ساعت پرداخت را برای ما بفرستید.");
    await p.goto(guest + "/" + id);
    await button("ارسال پیام").waitFor();
    assert.doesNotMatch(await p.locator(".tk").innerText(), /بررسی داخلی|گزارش بانکی/);
    await button("ارسال پیام").click();
    await save("ساعت پرداخت ۱۰ و ۳۰ دقیقه بود.");
    await p.screenshot({ path: "artifacts/tickets-guest.png" });
    await p.goto(path);
    await p.locator(".tk article").filter({ hasText: "پیگیری وضعیت پرداخت" }).waitFor();
    await p.screenshot({ path: "artifacts/tickets.png" });
    await p.locator(".tk select[aria-label=بخش]").selectOption("finance");
    assert.equal(await p.locator(".tk article").count(), 1);
    await p.locator(".tk article a").click();
    await button("پاسخ به کاربر").waitFor();
    assert(await p.locator(".tk-info").evaluate((x) => x.clientWidth >= 210 && x.clientHeight < 800));
    await p.screenshot({ path: "artifacts/tickets-details.png", fullPage: true });
    await button("پاسخ به کاربر").click();
    await save("تأیید رزرو در بخش سفرهای من قابل مشاهده است.");
    await button("بستن تیکت").click();
    await save("پیگیری درخواست تکمیل شد.");
    await p.setViewportSize({ width: 375, height: 852 });
    await p.goto(guest + "/" + id);
    await button("بازگشایی تیکت").click();
    assert(await p.locator(".tk dialog").evaluate((x) => x.scrollWidth <= x.clientWidth));
    await save("هنوز تأییدیه را در حساب نمی‌بینم.");
    await p.goto(origin + "/admin/support/" + id);
    await button("پذیرش تیکت").waitFor();
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert(await p.locator(".tk-info").evaluate((x) => x.clientWidth >= 280));
    await p.screenshot({ path: "artifacts/tickets-mobile.png" });
    await p.goto(host);
    await p.locator(".tk article a").first().click();
    await button("ارسال پیام").click();
    await save("منتظر راهنمایی شما هستم.");
    assert.deepEqual(errors, []);
    console.log(
      "PASS support queue, private image access, transfer, priority, agent replies, customer follow-up, close/reopen, host and mobile",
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
