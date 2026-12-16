const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const origin = "http://localhost:3002";
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(75000);

  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const { spawn } = require("node:child_process");
  const { mkdtempSync } = require("node:fs");
  const { resolve, join } = require("node:path");
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-broadcasts-"));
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

    const path = origin + "/admin/notifications",
      guest = "http://localhost:3000/account/notifications",
      host = "http://localhost:3001/host/notifications";
    const button = (name) => p.locator(".bc").getByRole("button", { name, exact: true });
    const submit = async (name, reason) => {
      await button(name).click();
      await p.locator(".bc [name=reason]").fill(reason);
      await p.locator(".bc [name=confirm]").check();
      await Promise.all([
        p.waitForEvent("framenavigated", {
          predicate: (f) => f === p.mainFrame() && f.url().includes("/details?id="),
        }),
        button("تأیید و ثبت").click(),
      ]);
      await p.locator(".bc .rv-post").getByText(reason, { exact: true }).waitFor();
    };
    await p.goto(path);
    await p.locator("form button[type=submit]").click();
    await p.locator(".bc a").filter({ hasText: "اعلان جدید" }).click();
    const title = "به‌روزرسانی تقویم رزرو";
    await p.locator(".bc [name=audience]").selectOption("guest");
    await p.locator(".bc [name=template]").selectOption("service.v1");
    await p.locator(".bc [name=title]").fill(title);
    await p
      .locator(".bc [name=body]")
      .fill("مسافر عزیز، برنامه سفر خود را پیش از ثبت رزرو در تقویم جدید بررسی کنید.");
    await p.screenshot({ path: "artifacts/broadcasts-editor.png", fullPage: true });
    await submit("ذخیره و بررسی مخاطبان", "بازبینی پیام تقویم");
    assert.match(await p.locator(".bc-count").innerText(), /۲ گیرنده/);
    const details = p.url();
    await submit("ارسال گروهی", "تأیید اطلاع‌رسانی مسافران");
    await p.goto(host);
    await p.locator(".notify-inbox .rv-check").waitFor();
    assert.doesNotMatch(await p.locator(".notify-inbox").innerText(), /به‌روزرسانی تقویم/);
    await p.goto(guest);
    const item = p.locator(".notify-inbox article").filter({ hasText: title });
    await item.waitFor();
    await p.screenshot({ path: "artifacts/broadcasts-inbox.png" });
    await item.getByText("خواندم", { exact: true }).click();
    await item.getByText("خوانده‌شده", { exact: true }).waitFor();
    await p.locator(".notify-inbox input[type=checkbox]").check();
    await p.locator(".notify-inbox [role=status]").waitFor();
    await p.reload();
    await p.waitForFunction(() => document.querySelector(".notify-inbox input[type=checkbox]")?.checked);
    await p.goto(details);
    await p.locator(".bc").getByText("خوانده‌شده · ۱", { exact: true }).waitFor();
    await p.screenshot({ path: "artifacts/broadcasts-details.png", fullPage: true });
    await p.goto(path + "/details");
    await p.locator(".bc [name=audience]").selectOption("all");
    await p.locator(".bc [name=template]").selectOption("offer.v1");
    await p.locator(".bc [name=timing]").selectOption("later");
    await p.locator(".bc [name=time]").fill("2099-12-01T10:00");
    await submit("ذخیره و بررسی مخاطبان", "بررسی رضایت کاربران");
    assert.match(await p.locator(".bc-count").innerText(), /۱ گیرنده/);
    await submit("تأیید زمان‌بندی", "تأیید پیشنهاد برای اعضا");
    await p.goto(path);
    await p.locator(".bc article").nth(1).waitFor();
    await p.screenshot({ path: "artifacts/broadcasts.png" });
    await p.setViewportSize({ width: 375, height: 852 });
    await p.locator(".bc select[aria-label=وضعیت]").selectOption("scheduled");
    assert.equal(await p.locator(".bc article").count(), 1);
    await p.locator(".bc article a").click();
    await button("لغو اعلان").waitFor();
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.screenshot({ path: "artifacts/broadcasts-mobile.png", fullPage: true });
    await submit("لغو اعلان", "لغو ارسال زمان‌بندی شده");
    assert.deepEqual(errors, []);
    console.log(
      "PASS preview, guest delivery, host isolation, read report, opt-in, scheduling, cancellation, filters and mobile",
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
