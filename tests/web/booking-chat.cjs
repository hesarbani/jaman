const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });

  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(35000);

  const g = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  g.on("pageerror", (e) => errors.push(e.message));
  p.on("pageerror", (e) => errors.push(e.message));
  const { spawn } = require("node:child_process");
  const { mkdtempSync } = require("node:fs");
  const { resolve, join } = require("node:path");
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-owner-wallet-"));
  const api = spawn("dotnet", [resolve("API/src/Jaman.Api/bin/Debug/net10.0/Jaman.Api.dll")], {
    cwd,
    windowsHide: true,
    env: {
      ...process.env,
      ASPNETCORE_URLS: "http://127.0.0.1:0",
      ASPNETCORE_ENVIRONMENT: "Development",
      LocalDemo: "true",
      Finance__PayoutDelayDays: "0",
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
    for (const page of [p, g]) {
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

    require("../../API/tests/owner-wallet-fixture.cjs")(cwd);
    const home = "http://localhost:3001/host/messages";
    const guest = "http://localhost:3000/account/messages";
    const card = p.locator(".bc-card").filter({ hasText: "Villa" });
    await p.goto(home);
    await card.click();
    const id = new URL(p.url()).searchParams.get("booking");
    const send = async (page, text) => {
      await page.getByLabel("متن پیام").fill(text);
      await page.getByLabel("ارسال پیام", { exact: true }).click();
      await page.locator(".bc-log").getByText(text, { exact: true }).waitFor();
    };
    const message = "سلام، برای تحویل کلید چه ساعتی می‌رسید؟";
    const reply = "سلام، حدود ساعت ۴ عصر می‌رسیم. امکان پارک خودرو هست؟";
    await send(p, message);
    await g.goto(guest);
    await g.locator(".bc-card em").waitFor();
    await g.locator(".bc-card").filter({ hasText: "Villa" }).click();
    await g.locator(".bc-log").getByText(message).waitFor();
    await send(g, reply);
    await p.locator(".bc-log").getByText(reply).waitFor();
    await p.getByLabel("خوانده شده", { exact: true }).waitFor();
    await send(p, "بله، یک جای پارک اختصاصی در حیاط برای شما در نظر گرفته شده است.");
    async function shot(page, name) {
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: "artifacts/" + name + ".png", fullPage: true });
    }
    await shot(p, "booking-chat");
    await shot(g, "guest-chat");
    await p.setViewportSize({ width: 375, height: 852 });
    await shot(p, "booking-chat-mobile");
    await p.getByLabel("بازگشت به گفتگوها").click();
    await p.locator(".bc-card").filter({ hasText: "Cottage" }).click();
    await p.locator(".bc-log .bc-empty").waitFor();
    await p.goto("http://localhost:3001/reservations/" + id);
    await p.getByRole("link", { name: "گفتگو با مسافر", exact: true }).click();
    await p.locator(".bc-log").getByText(reply).waitFor();
    await g.goto("http://localhost:3000/account/notifications");
    await g.locator('a[href="/account/messages"]').first().click();
    await g.locator(".bc-card").filter({ hasText: "Villa" }).waitFor();
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(join(cwd, "jaman-demo-v3.db"));
    try {
      db.exec("UPDATE Payments SET Status='pending'");
    } finally {
      db.close();
    }
    await p.reload();
    await p.getByText(/این گفتگو در دسترس نیست/).waitFor();
    assert.equal(await p.locator("textarea").count(), 0);
    await p.goto("http://localhost:3001/reservations/" + id);
    await p.getByText(/گفتگو پس از تأیید رزرو/).waitFor();
    assert.equal(await p.getByRole("link", { name: "گفتگو با مسافر", exact: true }).count(), 0);
    assert.deepEqual(errors, []);
    console.log("PASS host and guest chat");
  } catch (e) {
    console.error(
      g.url(),
      (await g.locator("body").innerText()).slice(-300),
      p.url(),
      (await p.locator("body").innerText()).slice(-650),
    );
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
