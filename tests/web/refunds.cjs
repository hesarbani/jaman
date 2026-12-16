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
      RefundDemo: "true",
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
      name: "Refund reviewer",
      permissions: ["refunds.read", "refunds.approve"],
    });
    const rid = (await apiCall("admin", "admin/roles")).roles.find((r) => r.name === "Refund reviewer").id;
    await role("members", 1, { id: rid, members: ["operator"] });
    const path = "/admin/finance/refunds";
    await p.goto(origin + path);
    await p.locator("form button[type=submit]").click();
    const row = (page, code) => page.locator("article.po-line").filter({ hasText: code });
    await row(p, "کلبه نمونه استرداد").waitFor();
    const shot = async (name) => {
      await p.evaluate(() => document.fonts.ready);
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.screenshot({ path: "artifacts/" + name + ".png", fullPage: true });
    };
    await shot("refunds");
    await p.setViewportSize({ width: 375, height: 852 });
    await shot("refunds-mobile");
    await row(p, "کلبه نمونه استرداد").locator("a").click();
    await p.getByRole("button", { name: "تأیید اولیه" }).waitFor();
    await shot("refund-mobile-detail");
    await p.setViewportSize({ width: 1440, height: 960 });
    await p.goto(origin + path);
    async function submit(page, action) {
      await page.getByRole("button", { name: action, exact: true }).click();
      const dlg = page.locator("dialog.fn-modal");
      await dlg.locator("textarea").fill("تطبیق آزمایشی پرونده");
      await dlg.locator("input[type=checkbox]").check();
      await dlg.getByRole("button", { name: "ثبت و ادامه" }).click();
      await dlg.waitFor({ state: "detached" });
    }
    const download = p.waitForEvent("download");
    await submit(p, "خروجی Excel");
    await (await download).saveAs("artifacts/refunds.xlsx");
    await row(p, "کلبه نمونه استرداد").locator("a").click();
    await p.getByRole("button", { name: "تأیید اولیه" }).waitFor();
    await shot("refund-detail");
    await submit(p, "تأیید اولیه");
    await p.locator(".po .fn-badge", { hasText: "در انتظار تأیید دوم" }).waitFor();
    assert.equal(await p.getByRole("button", { name: "تأیید نهایی" }).count(), 0);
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
    await reviewer.goto(origin + path);
    await reviewer.locator("#manager-name").fill("operator");
    await reviewer.locator("form button[type=submit]").click();
    await row(reviewer, "کلبه نمونه استرداد").locator("a").click();
    await submit(reviewer, "تأیید نهایی");
    await reviewer.locator(".po .fn-badge", { hasText: "در انتظار درگاه" }).waitFor();
    await submit(reviewer, "شبیه‌سازی بازگشت وجه");
    await reviewer.locator(".po .fn-badge", { hasText: "مسترد شده" }).waitFor();
    await reviewer.close();
    await p.reload();
    await p.getByRole("link", { name: "بررسی درخواست جدید" }).click();
    await p.getByRole("button", { name: "ثبت درخواست", exact: true }).click();
    const dlg = p.locator("dialog.fn-modal");
    await dlg.locator("textarea").fill("باقی‌مانده مجاز طبق قرارداد آزمایشی");
    await dlg.locator("input[type=checkbox]").check();
    await dlg.locator("input[inputmode=numeric]").fill("۴۰۰۰۰۰۱");
    assert(await dlg.locator("button.fn-primary").isDisabled());
    await dlg.locator("input[inputmode=numeric]").fill("۳۰۰۰۰۰۰");
    await shot("refund-request");
    await dlg.locator("button.fn-primary").click();
    await dlg.waitFor({ state: "detached" });
    await p.locator(".po-check.po-red").first().waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS refund queue, controls, download, independent approval, responsive details");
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
