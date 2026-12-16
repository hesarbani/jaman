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
  const other = await browser.newPage({
    viewport: { width: 390, height: 844 },
    userAgent: "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));

  const { spawn } = require("node:child_process");
  const { mkdtempSync } = require("node:fs");
  const { resolve, join } = require("node:path");
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-accounts-"));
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
    for (const page of [other, p]) {
      await page.route("**/api/v1/**", async (route) => {
        const path = new URL(route.request().url());
        const response = await route.fetch({ url: url + path.pathname + path.search });
        await route.fulfill({
          response,
          headers: {
            ...response.headers(),
            "access-control-allow-origin": page === p ? origin : "http://localhost:3000",
          },
        });
      });
    }
    const { randomUUID } = require("node:crypto");
    async function apiCall(path, body, role = "admin") {
      const result = await fetch(url + path, {
        method: body ? "PUT" : "GET",
        headers: { Authorization: "Bearer " + role, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      assert(result.ok, path + " " + result.status);
      if (!body) return result.json();
    }
    for (let i = 0; i < 5; i++) {
      const r = await fetch(url + "/api/v1/auth/check", {
        headers: {
          Authorization: "Bearer host",
          "X-Jaman-Device": randomUUID(),
          "X-Jaman-Demo": randomUUID(),
        },
      });
      assert.equal(r.status, 204);
    }
    await p.goto(origin + "/admin/fraud");
    await p.locator("form button[type=submit]").click();
    await p.locator(".fr-scan").click();
    const rows = p.locator("article.fr-row");
    await rows.first().waitFor();
    await rows.first().locator("button").click();
    const dialog = p.locator(".fr-dialog");
    await dialog.locator(".fr-evidence time").first().waitFor();
    assert.equal(await dialog.locator(".fr-evidence time").count(), 5);
    await p.keyboard.press("Escape");
    await p.locator(".fr-create").click();
    await dialog.locator("input[name=subject]").fill("guest");
    await dialog.locator(".fr-subject select").selectOption("3");
    async function submit(reason) {
      const save = dialog.locator("button[type=submit]");
      await dialog.locator("textarea[name=reason]").fill(reason);
      assert(await save.isDisabled());
      await dialog.locator("input[type=checkbox]").check();
      await save.click();
      await dialog.waitFor({ state: "detached" });
    }
    await submit("گزارش آزمایشی برای بررسی تراکنش");
    const guest = rows.filter({ hasText: "guest" });
    await guest.locator("button").click();
    await submit("بررسی مستندات پرونده");
    await guest.locator(".fr-review").waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "artifacts/fraud.png", fullPage: true });
    await guest.locator("button").click();
    await dialog.locator("select[name=action]").selectOption("confirmed");
    await dialog.locator("textarea[name=message]").fill("نتیجه آزمایشی بررسی قابل اعتراض است.");
    await p.setViewportSize({ width: 390, height: 844 });
    assert(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.querySelector("dialog").scrollWidth <= document.querySelector("dialog").clientWidth + 1,
      ),
    );
    await p.screenshot({ path: "artifacts/fraud-mobile.png" });
    await submit("یادداشت خصوصی کارشناس");
    await guest.locator(".fr-confirmed").waitFor();
    await other.goto("http://localhost:3000/support");
    await other.locator("textarea[name=reason]").fill("توضیحات تکمیلی برای بازبینی مستقل");
    assert(!(await other.locator("body").innerText()).includes("یادداشت خصوصی کارشناس"));
    other.once("dialog", (d) => d.accept());
    await other.getByRole("button", { name: "ثبت اعتراض" }).click();
    await other.getByText("اعتراض در انتظار بازبینی").waitFor();
    await p.reload();
    await guest.locator(".fr-appealed").waitFor();
    await guest.locator("button").click();
    await dialog.getByText("رسیدگی به اعتراض باید توسط کارشناس دیگری انجام شود.").waitFor();
    assert.equal(await dialog.locator("form").count(), 0);
    await p.keyboard.press("Escape");
    const rolePath = "/api/v1/admin/roles";
    await apiCall(rolePath, {
      operation: "create",
      revision: 0,
      reason: "Appeals test",
      name: "Reviewer",
      permissions: ["fraud.read", "fraud.review"],
    });
    const id = (await apiCall(rolePath)).roles.find((r) => r.name === "Reviewer").id;
    await apiCall(rolePath, {
      operation: "members",
      revision: 1,
      reason: "Appeals test",
      id,
      members: ["operator"],
    });
    await p.evaluate(() => sessionStorage.setItem("demo-admin", "operator"));
    await p.reload();
    await guest.locator("button").click();
    await dialog.locator("select[name=action]").selectOption("overturned");
    await dialog.locator("textarea[name=message]").fill("اعتراض شما پذیرفته شد");
    await submit("تأیید توضیحات کاربر در بازبینی");
    await guest.locator(".fr-overturned").waitFor();
    await other.reload();
    await other.getByText("اعتراض پذیرفته شد", { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "PASS detection, manual case, review, guest appeal, private evidence, independent resolution and mobile layout",
    );
  } catch (e) {
    console.error(p.url(), (await p.locator("body").innerText()).slice(-350));
    throw e;
  } finally {
    await p.unrouteAll({ behavior: "wait" });
    await other.unrouteAll({ behavior: "wait" });
    await browser.close();
    api.kill();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
