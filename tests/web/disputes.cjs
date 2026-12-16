const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const origin = "http://localhost:3002";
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
      ReviewDemo: "true",
      CampaignDemo: "true",
      DisputeDemo: "true",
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

    const path = origin + "/admin/disputes",
      guest = "http://localhost:3000/account/disputes",
      host = "http://localhost:3001/host/disputes";
    const button = (name) => p.locator(".dp").getByRole("button", { name, exact: true });
    const save = async (text) => {
      await p.locator(".dp textarea[name=body]").fill(text);
      await p.locator(".dp [name=confirm]").check();
      await button("تأیید و ثبت").click();
      await p.locator(".dp dialog").waitFor({ state: "hidden" });
      await p.locator(".dp-event").getByText(text, { exact: true }).waitFor();
    };
    await p.goto(path);
    await p.locator("form button[type=submit]").click();
    await p.locator(".dp article").first().waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "artifacts/disputes.png" });
    const ws = await (
      await fetch(url + "/api/v1/workspace", { headers: { Authorization: "Bearer host" } })
    ).json();
    const booking = ws.bookings.find((b) => b.guest === "guest").id;
    await p.goto(guest + "?booking=" + booking);
    await button("ثبت اختلاف").click();
    assert.equal(await p.locator("[name=bookingId]").inputValue(), booking);
    await p.locator("[name=category]").last().selectOption("other");
    await p.locator("[name=subject]").fill("مغایرت ساعت خروج");
    await save("زمان خروج در پیام با توافق اولیه متفاوت است.");
    const suffix = "/details" + new URL(p.url()).search;
    const bytes = await p.screenshot({ type: "jpeg", clip: { x: 0, y: 0, width: 350, height: 180 } });
    await button("ثبت مدرک").click();
    await p
      .locator(".dp input[type=file]")
      .setInputFiles({ name: "case.jpg", mimeType: "image/jpeg", buffer: bytes });
    await p.locator(".dp dialog img").waitFor();
    await save("تصویر خصوصی مسافر");
    await p.screenshot({ path: "artifacts/disputes-guest.png" });
    await p.goto(path + suffix);
    await button("نمایش تصویر").click();
    await p.waitForFunction(() => document.querySelector(".dp-event img")?.naturalWidth > 0);
    await button("پذیرش پرونده").click();
    await save("بررسی مکاتبات را شروع کردم.");
    await button("یادداشت داخلی").click();
    await save("یادداشت محرمانه مدیر");
    await button("درخواست پاسخ مالک").click();
    await save("لطفاً زمان توافق شده را توضیح دهید.");
    await p.goto(host);
    await button("منتظر پاسخ من").click();
    await p.locator(".dp-line").filter({ hasText: "مغایرت ساعت خروج" }).getByRole("link").click();
    await button("ارسال پیام").waitFor();
    assert.doesNotMatch(await p.locator(".dp").innerText(), /محرمانه|تصویر خصوصی/);
    await button("ارسال پیام").click();
    await save("با درخواست مهمان موافقت شد.");
    await button("پیشنهاد سازش").click();
    await save("با خروج در ساعت اعلام‌شده موافقم.");
    await p.screenshot({ path: "artifacts/disputes-host.png", fullPage: true });
    await p.goto(guest + suffix);
    await button("پذیرش پیشنهاد").click();
    await save("با پیشنهاد مالک موافقم.");
    await p.goto(host + suffix);
    await p.getByText("پیشنهاد پذیرفته شد · در انتظار تصمیم مدیر").waitFor();
    await p.goto(path + suffix);
    await button("ثبت رأی").click();
    await p.locator(".dp [name=outcome]").selectOption("agreement");
    await save("طبق توافق زمان خروج اصلاح شد.");
    await p.screenshot({ path: "artifacts/disputes-details.png", fullPage: true });
    await p.goto(guest + suffix);
    await button("ثبت اعتراض").click();
    await save("زمان ثبت شده نیاز به بررسی دوباره دارد.");
    await p.goto(host + "?booking=" + booking);
    await button("ثبت اختلاف").click();
    await p.locator(".dp dialog [name=category]").selectOption("other");
    await p.getByText(/پیگیری پرونده موجود/).waitFor();
    assert(await button("تأیید و ثبت").isDisabled());
    await p.locator(".dp dialog [name=category]").selectOption("conduct");
    await p.locator(".dp dialog [name=subject]").fill("هماهنگی تحویل کلید");
    await p.getByLabel("افزودن مدرک خصوصی برای کارشناس").check();
    await p.locator(".dp dialog [name=evidenceText]").fill("تصویر ویژه کارشناس مالک");
    await p
      .locator(".dp input[type=file]")
      .setInputFiles({ name: "case.jpg", mimeType: "image/jpeg", buffer: bytes });
    await p.locator(".dp dialog img").waitFor();
    await save("برای زمان تحویل کلید نیاز به هماهنگی داریم.");
    const ownerSuffix = "/details" + new URL(p.url()).search;
    await button("مدارک").click();
    await button("نمایش تصویر").click();
    await p.waitForFunction(() => document.querySelector(".dp-event img")?.naturalWidth > 0);
    await p.setViewportSize({ width: 375, height: 852 });
    await p.screenshot({ path: "artifacts/owner-dispute-mobile.png", fullPage: true });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.goto(guest + ownerSuffix);
    await button("ارسال پیام").waitFor();
    assert.doesNotMatch(await p.locator(".dp").innerText(), /تصویر ویژه کارشناس مالک/);
    await p.setViewportSize({ width: 1440, height: 960 });
    await p.goto(host);
    await p.locator(".dp article").first().waitFor();
    await p.screenshot({ path: "artifacts/owner-disputes.png", fullPage: true });
    await p.setViewportSize({ width: 375, height: 852 });
    await p.goto(path);
    await p.locator(".dp [name=state]").selectOption("appeal");
    await button("جستجو").click();
    await p.locator(".dp article").filter({ hasText: "مغایرت ساعت خروج" }).waitFor();
    await p.screenshot({ path: "artifacts/disputes-mobile.png" });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.locator(".dp article").filter({ hasText: "مغایرت ساعت خروج" }).getByRole("link").click();
    await button("پذیرش پرونده").click();
    assert(await p.locator(".dp dialog").evaluate((x) => x.scrollWidth <= x.clientWidth));
    assert.deepEqual(errors, []);
    console.log(
      "PASS guest opening and appeal, private JPEG, admin claim, notes, host response, resolution, filters and mobile",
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
