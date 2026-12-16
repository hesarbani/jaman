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
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-guest-verify-"));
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

    const home = "http://localhost:3000",
      admin = origin;
    const shot = async (n) => {
      await p.evaluate(() => window.scrollTo(0, 0));
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.screenshot({ path: "artifacts/" + n + ".png", fullPage: true });
    };
    p.setDefaultTimeout(16000);
    await p.goto(home + "/auth/login?returnTo=%2Faccount%2Fverification");
    await p.locator("#mobile").fill("09121112345");
    await p.locator(".gl-submit").click();
    await p.locator("#otp").fill(await p.locator(".gl-demo bdi").innerText());
    await p.locator(".gl-submit").click();
    const gv = p.locator(".gv");
    await gv.locator("a.gp-btn").click();
    await p.locator("[name=firstName]").fill("مسافر");
    await p.locator("[name=lastName]").fill("آزمایشی");
    await p.locator("[name=birth]").fill("۱۳۷۰۰۴۱۲");
    await p.getByText("ذخیره تغییرات").click();
    const form = gv.locator("form");
    const picture = await p.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 800;
      canvas.height = 500;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#e1f3eb";
      ctx.fillRect(0, 0, 800, 500);
      ctx.fillStyle = "#085c45";
      ctx.font = "38px sans-serif";
      ctx.fillText("TEST DATA ONLY", 200, 260);
      return canvas.toDataURL().split(",")[1];
    });
    async function send() {
      await form.locator("[name=nationalId]").fill("۱۲۳۴۵۶۷۸۹۱");
      await form
        .locator("[type=file]")
        .setInputFiles({
          name: "sample.png",
          mimeType: "image/png",
          buffer: Buffer.from(picture, "base64"),
        });
      await form.locator("canvas").waitFor();
      assert(await form.locator("button[type=submit]").isDisabled());
      await form.locator("[name=consent]").check();
      await shot("guest-verification");
      await form.getByText("ارسال برای بررسی").click();
      await gv.locator(".pending").waitFor();
      return (await gv.locator(".gv-event bdi").first().innerText()).trim();
    }
    const decide = async (id, action) => {
      await p.goto(admin + "/admin/verification");
      if (action === "reject") await p.locator("form button[type=submit]").click();
      const queue = p.locator(".vq");
      await queue.locator("select[aria-label]").selectOption("guest");
      await queue.locator(".rv-post").filter({ hasText: id }).waitFor();
      assert(!(await queue.innerText()).includes("1234567891"));
      if (action === "reject") await p.screenshot({ path: "artifacts/guest-queue.png", fullPage: true });
      await queue.locator(".rv-post").filter({ hasText: id }).getByText("بررسی مدرک").click();
      const dialog = queue.locator("dialog");
      const submit = async (reason) => {
        await dialog.locator("textarea").fill(reason);
        await dialog.locator("[name=confirm]").check();
        await dialog.locator("button[type=submit]").click();
      };
      await submit("بررسی هویت مسافر نمونه");
      await dialog.locator("canvas").waitFor();
      await dialog.locator("select").selectOption(action);
      await submit(action === "reject" ? "لطفاً تصویر واضح‌تری ارسال کنید" : "تطابق هویت تأیید شد");
      await queue.locator("[role=status]").waitFor();
      await p.goto(home + "/account/verification");
    };
    await decide(await send(), "reject");
    await gv.locator(".rejected").waitFor();
    await p.setViewportSize({ width: 390, height: 844 });
    await shot("guest-verification-mobile");
    await p.setViewportSize({ width: 1440, height: 960 });
    await decide(await send(), "approve");
    await gv.locator(".approved").waitFor();
    assert.equal(await gv.locator(".gv-event").count(), 2);
    await shot("guest-verified");
    await p.goto(home + "/account/profile/edit");
    await p.locator("[name=birth]").waitFor();
    assert((await p.locator("[name=birth]").isEditable()) === false);
    assert.deepEqual(errors, []);
    console.log(
      "PASS guest OTP profile, upload, admin inspection, rejection, correction, approval, profile lock and mobile",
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
