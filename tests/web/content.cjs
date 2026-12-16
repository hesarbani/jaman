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
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-content-"));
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

    const path = origin + "/admin/content",
      guest = "http://localhost:3000";
    const button = (name) => p.locator(".cms").getByRole("button", { name, exact: true });
    const submit = async (name, reason) => {
      await button(name).click();
      await p.locator(".cms [name=reason]").fill(reason);
      await p.locator(".cms [name=confirm]").check();
      await Promise.all([
        p.waitForEvent("framenavigated", {
          predicate: (f) => f === p.mainFrame() && f.url().includes("/details?id="),
        }),
        button("تأیید و ثبت").click(),
      ]);
      await p.locator(".cms .rv-post").getByText(reason, { exact: true }).waitFor();
    };
    const check = async (slot) => await (await fetch(url + "/api/v1/content?slot=" + slot)).json();
    await p.goto(guest);
    await p.locator(".hero .pitch").waitFor();
    await p.evaluate(async () => {
      const css = getComputedStyle(document.querySelector(".hero"), "::before").backgroundImage;
      const img = new Image();
      img.src = css.match(/url\("?([^")]+)/)?.[1] || "";
      await img.decode();
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const bytes = await p.screenshot({ type: "jpeg", clip: { x: 0, y: 78, width: 800, height: 245 } });
    await p.goto(path);
    await p.locator("form button[type=submit]").click();
    await p.locator(".cms a").filter({ hasText: "افزودن محتوا" }).click();
    const title = "اقامت در کلبه‌های جنگلی";
    await p.locator(".cms [name=title]").fill(title);
    await p.locator(".cms [name=body]").fill("برای سفر بعدی، اقامتگاه دلخواهتان را پیدا کنید.");
    await p
      .locator(".cms input[type=file]")
      .setInputFiles({ name: "forest.jpg", mimeType: "image/jpeg", buffer: bytes });
    await p.locator(".cms [name=alt]").fill("کلبه در جنگل");
    await p.locator(".cms [name=label]").fill("مشاهده اقامتگاه‌ها");
    await p.locator(".cms [name=link]").fill("/search");
    await p.screenshot({ path: "artifacts/content-editor.png", fullPage: true });
    await submit("ذخیره پیش‌نویس", "پیش‌نویس بنر سفر");
    const details = p.url();
    assert.equal((await check("home")).length, 0);
    await submit("انتشار نسخه ذخیره‌شده", "تأیید نمایش در خانه");
    await p.goto(guest);
    await p.locator(".sc-banner").getByText(title).waitFor();
    assert.equal(await p.locator(".sc-banner a").getAttribute("href"), "/search");
    await p.waitForFunction(() => document.querySelector(".sc-banner img")?.naturalWidth > 0);
    await p.screenshot({ path: "artifacts/content-home.png" });
    await p.goto(details);
    await p.locator(".cms [name=title]").fill("عنوان بازبینی شده");
    assert(await button("بایگانی").isDisabled());
    await submit("ذخیره پیش‌نویس", "پیشنهاد تغییر عنوان");
    assert.equal((await check("home"))[0].title, title);
    await p.locator(".cms").getByText("مشاهده نسخه ۱", { exact: true }).click();
    await submit("بازیابی این نسخه", "بازگشت به طرح اول");
    await submit("بایگانی", "پایان نمایش بنر");
    assert.equal((await check("home")).length, 0);
    await p.goto(path + "/details");
    await p.locator(".cms [name=kind]").selectOption("article");
    await p.locator(".cms [name=slot]").selectOption("support");
    await p.locator(".cms [name=title]").fill("راهنمای پیگیری رزرو");
    await p.locator(".cms [name=body]").fill("برای پیگیری، به سفرهای من بروید.");
    await submit("ذخیره پیش‌نویس", "آماده‌سازی مطلب");
    await submit("انتشار نسخه ذخیره‌شده", "انتشار راهنما");
    await p.goto(guest + "/support");
    await p.locator(".sc-article a").click();
    await p.locator(".sc-full").getByText("راهنمای پیگیری رزرو").waitFor();
    for (const [kind, slot, title] of [
      ["hero", "home", "سفر به مناطق سرسبز"],
      ["faq", "support", "چگونه تیکت بفرستم؟"],
      ["notice", "search", "پیشنهادهای اقامتگاه"],
    ]) {
      const id = require("node:crypto").randomUUID();
      const write = async (action, revision) => {
        const result = await fetch(url + "/api/v1/admin/content", {
          method: "PUT",
          headers: { Authorization: "Bearer admin", "Content-Type": "application/json" },
          body: JSON.stringify({
            id,
            revision,
            action,
            reason: "browser test",
            value: { kind, slot, title, body: "اطلاعات بیشتر در پشتیبانی جامان", position: 1 },
          }),
        });
        assert.equal(result.status, 200);
      };
      await write("draft", 0);
      if (kind !== "notice") await write("publish", 1);
    }
    await p.goto(guest);
    await p.locator(".sc-pitch h1").filter({ hasText: "سفر به مناطق سرسبز" }).waitFor();
    await p.goto(guest + "/support");
    await p.locator(".sc-faq summary").click();
    await p.locator(".sc-faq p").waitFor();
    await p.goto(path);
    await p.locator(".cms article").nth(4).waitFor();
    await p.screenshot({ path: "artifacts/content.png" });
    await p.setViewportSize({ width: 375, height: 852 });
    await p.locator(".cms select[aria-label='آخرین وضعیت']").selectOption("archive");
    assert.equal(await p.locator(".cms article").count(), 1);
    await p.locator(".cms article a").click();
    await p.locator(".cms-preview img").waitFor();
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.screenshot({ path: "artifacts/content-mobile.png", fullPage: true });
    assert.deepEqual(errors, []);
    console.log(
      "PASS banner upload, preview, publication, private draft, restore, withdrawal, public article, filters and mobile",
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
