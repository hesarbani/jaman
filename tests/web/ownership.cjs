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
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-ownership-"));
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

    const host = "http://localhost:3001/host/ownership",
      admin = origin;
    await p.goto(host);
    const form = p.locator(".own form");
    const picture = await p.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 1000;
      canvas.height = 1200;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 1000, 1200);
      ctx.strokeStyle = "#444";
      ctx.lineWidth = 5;
      ctx.strokeRect(40, 40, 920, 1120);
      ctx.fillStyle = "#333";
      ctx.font = "44px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("تصویر آزمایشی جامان", 500, 190);
      ctx.fillText("فاقد اعتبار", 500, 640);
      return canvas.toDataURL().split(",")[1];
    });
    const send = async () => {
      await form
        .locator("input[type=file]")
        .setInputFiles({
          name: "sample.png",
          mimeType: "image/png",
          buffer: Buffer.from(picture, "base64"),
        });
      await form.locator("canvas").waitFor();
      await form.locator("[name=consent]").check();
      await form.locator("button[type=submit]").click();
      await p.locator(".own-history .pending").waitFor();
      return await p.locator(".own article bdi").first().innerText();
    };
    await form.locator("input[type=file]").waitFor({ state: "attached" });
    await p.screenshot({ path: "artifacts/ownership.png", fullPage: true });
    const decide = async (id, action) => {
      await p.goto(admin + "/admin/verification");
      if (action === "reject") await p.locator("form button[type=submit]").click();
      const queue = p.locator(".vq");
      await queue.getByText("مدارک مالکیت", { exact: true }).click();
      await queue.locator(".rv-post").filter({ hasText: id }).waitFor();
      assert(!(await queue.innerText()).includes("1234567891"));
      if (action === "reject")
        await p.screenshot({ path: "artifacts/ownership-queue.png", fullPage: true });
      await queue.locator(".rv-post").filter({ hasText: id }).getByText("بررسی مدرک").click();
      const dialog = queue.locator("dialog");
      const submit = async (reason) => {
        await dialog.locator("textarea").fill(reason);
        await dialog.locator("[name=confirm]").check();
        await dialog.locator("button[type=submit]").click();
      };
      await submit("بررسی مالکیت مالک نمونه");
      await dialog.locator("canvas").waitFor();
      await dialog.locator("select").selectOption(action);
      await submit(action === "reject" ? "لطفاً تصویر واضح‌تری ارسال کنید" : "تطابق مالکیت تأیید شد");
      await queue.locator("[role=status]").waitFor();
      await p.goto(host);
    };
    await decide(await send(), "reject");
    await form.getByText(/دلیل رد قبلی/).waitFor();
    await p.setViewportSize({ width: 375, height: 852 });
    await p.screenshot({ path: "artifacts/ownership-mobile.png", fullPage: true });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.setViewportSize({ width: 1440, height: 960 });
    await decide(await send(), "approve");
    await p.locator(".own .approved").waitFor();
    await form.locator("[name=page]").selectOption("2");
    await form.locator("input[type=file]").waitFor({ state: "attached" });
    await p.screenshot({ path: "artifacts/ownership-history.png", fullPage: true });
    await p.locator("[name=stay]").selectOption({ index: 1 });
    await p.locator(".own-empty").waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS ownership page, secure preview, reject, correct, approve, mobile and stay switch");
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
