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

    const path = origin + "/admin/reviews";
    const button = (name) => p.getByRole("button", { name, exact: true });
    const note = "اقامت بسیار خوبی در این کلبه داشتیم";
    const answer = "از همراهی شما بسیار سپاسگزاریم";
    const save = async (text) => {
      await p.locator(".rv dialog textarea").fill(text);
      await p.locator(".rv dialog [name=confirm]").check();
      await button("تأیید و ثبت").click();
      await p.locator(".rv dialog").waitFor({ state: "hidden" });
    };
    await p.goto(path);
    await p.locator("form button[type=submit]").click();
    await p.locator(".rv-line").nth(1).waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "artifacts/reviews.png" });
    await p.locator(".rv select[aria-label=پیگیری]").selectOption("report");
    await p
      .locator(".rv-line")
      .filter({ hasText: "برای پیدا کردن" })
      .getByText("بررسی", { exact: true })
      .click();
    await button("رد گزارش و حفظ انتشار").waitFor();
    await p.getByText("نشانی دقیق پیش از ورود ارسال شد.").waitFor();
    await p.screenshot({ path: "artifacts/reviews-detail.png" });
    await button("رد گزارش و حفظ انتشار").click();
    await save("گزارش بررسی شد و تخلف تأیید نشد");
    await p.goto("http://localhost:3000/account/bookings");
    await button("ثبت نظر").first().waitFor();
    await p.getByRole("link", { name: "همه نظرها و امتیازها" }).click();
    await button("ثبت نظر").first().waitFor();
    await p.screenshot({ path: "artifacts/guest-reviews.png", fullPage: true });
    await button("ثبت نظر").first().click();
    await p.locator(".rv input[value='5']").check();
    const reviewDialog = p.locator(".rv dialog");
    await reviewDialog.locator("textarea").fill("   ");
    assert(await button("تأیید و ثبت").isDisabled());
    await reviewDialog.locator("textarea").fill(note);
    await button("پیش‌نمایش نظر").click();
    await p.locator(".rv-preview").getByText(note).waitFor();
    await reviewDialog.locator("[name=confirm]").check();
    await p.locator(".rv input[value='4']").check();
    assert(!(await reviewDialog.locator("[name=confirm]").isChecked()));
    await p.locator(".rv input[value='5']").check();
    await p.screenshot({ path: "artifacts/reviews-submit.png" });
    await p.setViewportSize({ width: 375, height: 852 });
    assert(await reviewDialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await p.screenshot({ path: "artifacts/guest-review-mobile.png" });
    await save(note);
    await p.setViewportSize({ width: 1440, height: 960 });
    await p.getByText(note).waitFor();
    await p.getByLabel("وضعیت نظر", { exact: true }).selectOption("pending");
    await p.locator(".rv-post").filter({ hasText: note }).locator("a").click();
    await p.getByRole("link", { name: "ثبت و پیگیری نظر و امتیاز" }).click();
    await p.getByText(note).waitFor();
    assert.equal(await button("ثبت نظر").count(), 0);
    await p.getByText("نظر شما برای این سفر ثبت شده است.").waitFor();
    async function decide(action) {
      await p.goto(path);
      await p.locator(".rv-line").filter({ hasText: note }).getByText("بررسی", { exact: true }).click();
      await button(action).click();
      await save(
        action === "رد پاسخ" ? "لطفاً جمله پایانی را کامل کنید." : "محتوای ارسال شده بررسی و تأیید شد",
      );
      await p.locator(".rv [role=status]").waitFor();
    }
    await decide("انتشار نظر");
    await p.goto("http://localhost:3001/host/reviews");
    const post = p.locator(".rv-post").filter({ hasText: note });
    const status = p.getByLabel("وضعیت نظر", { exact: true });
    await Promise.all([
      p.waitForResponse((r) => r.url().includes("status=unanswered")),
      status.selectOption("unanswered"),
    ]);
    const property = p.locator('.rv select[aria-label="اقامتگاه"]');
    const chosen = await post.locator("h3").innerText();
    const option = await property
      .locator("option")
      .filter({ hasText: chosen })
      .first()
      .getAttribute("value");
    await Promise.all([
      p.waitForResponse((r) => r.url().includes("stayId=" + option)),
      property.selectOption(option),
    ]);
    await post.getByText("جزئیات نظر").click();
    await button("پاسخ به نظر").click();
    await p.locator(".rv-context").getByText(note).waitFor();
    await p.locator(".rv dialog textarea").fill(answer);
    await button("پیش‌نمایش پاسخ").click();
    await p.locator(".rv-preview").getByText(answer).waitFor();
    await p.screenshot({ path: "artifacts/reply-editor.png" });
    await save(answer);
    await button("ویرایش پاسخ").click();
    assert.equal(await p.locator(".rv dialog textarea").inputValue(), answer);
    await save(answer + " و به امید دیدار دوباره");
    await post.getByText(/دیدار دوباره/).waitFor();
    await button("پس گرفتن پاسخ").click();
    await save("نیاز به بازبینی متن دارم");
    await button("پاسخ به نظر").click();
    await save(answer + " و به امید دیدار");
    await post.getByText(/امید دیدار/).waitFor();
    await decide("رد پاسخ");
    await p.goto("http://localhost:3001/host/reviews");
    await status.selectOption("replyRejected");
    await post.getByText("اصلاح و ارسال مجدد").click();
    await p.setViewportSize({ width: 375, height: 852 });
    await p.locator(".rv dialog textarea").fill(answer);
    await button("پیش‌نمایش پاسخ").click();
    await p.screenshot({ path: "artifacts/reply-mobile.png" });
    assert(await p.locator(".rv dialog").evaluate((x) => x.scrollWidth <= x.clientWidth));
    await save(answer);
    await p.setViewportSize({ width: 1440, height: 960 });
    await status.selectOption("reply");
    await post.getByText(answer, { exact: true }).waitFor();
    await p.screenshot({ path: "artifacts/reviews-host.png" });
    await decide("انتشار پاسخ");
    const reviews = await (
      await fetch(url + "/api/v1/admin/reviews", { headers: { Authorization: "Bearer admin" } })
    ).json();
    const id = reviews.rows.find((r) => r.body === note).stayId;
    await p.goto("http://localhost:3000/properties/" + id);
    await p.locator(".rv-public").getByText(answer).waitFor();
    await button("نظرهای ۵ ستاره").click();
    await button("همه امتیازها").waitFor();
    await p.locator(".rv-public").getByText(answer).waitFor();
    await p.locator(".rv-public").getByText(answer).scrollIntoViewIfNeeded();
    await p.screenshot({ path: "artifacts/reviews-public.png" });
    await p.setViewportSize({ width: 375, height: 852 });
    await p.goto(path);
    await p.locator(".rv-line").nth(1).waitFor();
    await p.screenshot({ path: "artifacts/reviews-mobile.png" });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.locator(".rv-line").filter({ hasText: note }).getByText("بررسی", { exact: true }).click();
    await button("توقف انتشار نظر").click();
    const dialog = p.locator(".rv dialog");
    assert(await dialog.evaluate((x) => x.scrollWidth <= x.clientWidth));
    assert.deepEqual(errors, []);
    console.log("PASS review reports, guest rating, admin approval, host reply, public view, mobile");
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
