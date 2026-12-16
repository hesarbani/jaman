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
      name: "Bank reviewer",
      permissions: ["reconciliation.read", "reconciliation.approve"],
    });
    const rid = (await apiCall("admin", "admin/roles")).roles.find((r) => r.name === "Bank reviewer").id;
    await role("members", 1, { id: rid, members: ["operator"] });
    const path = "/admin/finance/reconciliation";
    await p.goto(origin + path);
    await p.locator("form button[type=submit]").click();
    const row = (page, code) => page.locator("article.po-line").filter({ hasText: code });
    await row(p, "Jaman-Sandbox").waitFor();
    const shot = async (name) => {
      await p.evaluate(() => document.fonts.ready);
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.screenshot({ path: "artifacts/" + name + ".png", fullPage: true });
    };
    await shot("bank");
    await p.setViewportSize({ width: 375, height: 852 });
    await shot("bank-mobile");
    await row(p, "Jaman-Sandbox").locator("a").click();
    await p.locator(".bc article.po-line").first().waitFor();
    await shot("bank-mobile-detail");
    await p.setViewportSize({ width: 1440, height: 960 });
    await shot("bank-detail");
    await p.goto(origin + path + "/import");
    await p.locator(".bc-form select").first().selectOption("gateway");
    await p.locator(".bc-form input[type=date]").fill("2020-12-01");
    await p
      .locator("input[type=file]")
      .setInputFiles({
        name: "statement.csv",
        mimeType: "text/csv",
        buffer: Buffer.from("date,reference,kind,amountIrr\n2020-12-01,REF-101,capture,41800000"),
      });
    await p.getByRole("button", { name: "پیش‌نمایش تطبیق" }).click();
    await p.locator(".bc-form textarea").last().waitFor();
    await p.getByRole("button", { name: "ثبت گزارش", exact: true }).waitFor();
    await p.locator(".bc-form textarea").last().fill("ثبت گزارش آزمایشی درگاه");
    await p.locator(".bc-check input").check();
    await shot("bank-import");
    await p.getByRole("button", { name: "ثبت گزارش", exact: true }).click();
    await row(p, "REF-101").waitFor();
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
    await (await download).saveAs("artifacts/bank.xlsx");
    await submit(p, "ثبت بررسی");
    await row(p, "REF-101").locator(".fn-badge", { hasText: "در انتظار تأیید" }).waitFor();
    assert.equal(await p.getByRole("button", { name: "تأیید رسیدگی", exact: true }).count(), 0);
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
    await reviewer.goto(p.url());
    await reviewer.locator("#manager-name").fill("operator");
    await reviewer.locator("form button[type=submit]").click();
    await row(reviewer, "REF-101").waitFor();
    await submit(reviewer, "تأیید رسیدگی");
    await submit(reviewer, "بستن گزارش");
    await reviewer.getByRole("button", { name: "بازگشایی گزارش" }).waitFor();
    await reviewer.close();
    assert.deepEqual(errors, []);
    console.log("PASS reconciliation CSV, export, independent review, closure, mobile");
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
