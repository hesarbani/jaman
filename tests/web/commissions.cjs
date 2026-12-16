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
      FinanceDemo: "true",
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
            "access-control-allow-origin": origin,
          },
        });
      });
    }

    const apiCall = async (key, route, body, method = "PUT") => {
      const response = await fetch(url + "/api/v1/" + route, {
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
          "Idempotency-Key": require("node:crypto").randomUUID(),
        },
        method: body ? method : "GET",
        body: JSON.stringify(body),
      });
      const text = await response.text();
      assert(response.ok, route + " " + response.status + " " + text.slice(0, 200));
      return text ? JSON.parse(text) : null;
    };
    const role = (operation, revision, body) =>
      apiCall("admin", "admin/roles", { operation, revision, reason: "Authorization testing", ...body });
    await role("create", 0, {
      name: "Commission reviewer",
      permissions: ["commissions.read", "commissions.approve"],
    });
    const rid = (await apiCall("admin", "admin/roles")).roles.find(
      (r) => r.name === "Commission reviewer",
    ).id;
    await role("members", 1, { id: rid, members: ["operator"] });
    await p.goto(origin + "/finance/commissions");
    await p.locator("form button[type=submit]").click();
    await p.locator(".cm .fn-empty strong").waitFor();
    await p.getByRole("button", { name: "پیشنهاد نرخ جدید" }).click();
    const dialog = p.locator(".cm-modal");
    await dialog.locator("input[maxlength='120']").fill("قرارداد آزمایشی بهار");
    await dialog.locator("input[inputmode=decimal]").fill("۱۲٫۵");
    await dialog.locator(".cm-split").waitFor();
    assert.match(await dialog.locator(".cm-split").innerText(), /۱۲۵٬۰۰۰/);
    await dialog.locator("textarea").fill("آزمون محاسبه کمیسیون");
    await dialog.locator("input[type=checkbox]").check();
    await p.screenshot({ path: "artifacts/commission-form.png" });
    await dialog.locator("form button").click();
    const row = p.locator("article.cm-line").first();
    await row.waitFor();
    await row.locator("button").click();
    assert.equal(await dialog.getByRole("button", { name: "تأیید نرخ" }).count(), 0);
    await p.keyboard.press("Escape");
    const reviewer = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    reviewer.setDefaultTimeout(20000);
    await reviewer.route("**/api/v1/**", async (route) => {
      const target = new URL(route.request().url());
      const response = await route.fetch({ url: url + target.pathname + target.search });
      await route.fulfill({
        response,
        headers: { ...response.headers(), "access-control-allow-origin": origin },
      });
    });
    await reviewer.goto(origin + "/finance/commissions");
    await reviewer.locator("#manager-name").fill("operator");
    await reviewer.locator("form button[type=submit]").click();
    await reviewer.locator("article.cm-line button").click();
    const approval = reviewer.locator(".cm-modal");
    await approval.getByRole("button", { name: "تأیید نرخ" }).click();
    await approval.locator("textarea").fill("تأیید مدیر مستقل");
    await approval.locator("input[type=checkbox]").check();
    await approval.locator("form button").click();
    await reviewer.locator("article.cm-line .fn-badge").filter({ hasText: "جاری" }).waitFor();
    await reviewer.close();
    await p.reload();
    await row.waitFor();
    await p.screenshot({ path: "artifacts/commissions.png" });
    await p.locator('.cm a[href$="/calculator"]').click();
    const calc = p.locator(".cm-calculator");
    await calc.locator("input[inputmode=numeric]").fill("10000000");
    await calc.locator("button").click();
    await calc.locator(".cm-split").waitFor();
    await p.screenshot({ path: "artifacts/commission-calculator.png" });
    assert.match(await calc.locator(".cm-split").innerText(), /۸۷۵٬۰۰۰/);
    const { today, stays } = await apiCall("guest", "workspace");
    const day = (n) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
    const stay = stays[0];
    const id = await apiCall(
      "guest",
      "bookings",
      { stayId: stay.id, version: stay.version, arrival: day(180), departure: day(181), guests: 1 },
      "POST",
    );
    await apiCall(stay.owner, "bookings/" + id, { status: "confirmed", reason: "Approved" }, "POST");
    await p.locator('.cm a[href$="/report"]').click();
    await p.locator("article.cm-share").waitFor();
    await p.screenshot({ path: "artifacts/commission-report.png" });
    assert((await p.locator("article.cm-share").innerText()).includes(id));
    await p.getByRole("button", { name: "خروجی Excel" }).click();
    await dialog.locator("textarea").fill("خروجی آزمایشی");
    await dialog.locator("input[type=checkbox]").check();
    const [file] = await Promise.all([p.waitForEvent("download"), dialog.locator("form button").click()]);
    await file.saveAs("artifacts/commission-sample.xlsx");
    await p.setViewportSize({ width: 375, height: 852 });
    await p.goto(origin + "/finance/commissions");
    await row.waitFor();
    await p.screenshot({ path: "artifacts/commissions-mobile.png" });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "mobile overflow");
    await row.locator("button").click();
    await dialog.getByRole("button", { name: "ثبت نسخه جدید" }).click();
    assert(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth), "form overflow");
    assert.deepEqual(errors, []);
    console.log("PASS commissioning, calculator, booking, report, export and mobile");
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
