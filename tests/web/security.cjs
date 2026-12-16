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
          headers: { ...response.headers(), "access-control-allow-origin": origin },
        });
      });
      await page.goto(origin + "/admin/security");
      await page.locator("form button[type=submit]").click();
      await page.locator(".ss-open").first().waitFor();
    }
    const { randomUUID } = require("node:crypto");
    for (const [id, os] of [
      ["guest", "Android"],
      ["host", "iOS"],
      ["guest2", "Android"],
    ]) {
      const headers = {
        Authorization: "Bearer " + id,
        "X-Jaman-Device": randomUUID(),
        "X-Jaman-Demo": randomUUID(),
        "X-Jaman-App": os,
      };
      const response = await fetch(url + "/api/v1/workspace", { headers });
      assert.equal(response.status, 200);
      if (id === "guest2")
        assert.equal((await fetch(url + "/api/v1/auth/logout", { method: "POST", headers })).status, 204);
    }
    await p.reload();
    const rows = p.locator("article.ss-row");
    await rows.nth(4).waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "artifacts/security.png", fullPage: true });
    await p.locator(".ss-group").click();
    await p.locator(".ss-table[aria-busy=false]").waitFor();
    assert.equal(await rows.count(), 4);
    await rows.first().locator(".ss-open").click();
    await p.locator(".ss-table[aria-busy=false]").waitFor();
    assert.equal(await rows.count(), 1);
    await p.locator(".ss-filters button").click();
    await rows.nth(4).waitFor();
    const dialog = p.locator(".ss-dialog");
    const fit = async () =>
      assert(
        await p.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            Array.from(document.querySelectorAll("dialog")).every(
              (d) => d.scrollWidth <= d.clientWidth + 1,
            ),
        ),
      );
    await rows.filter({ hasText: "نشست شما" }).locator(".ss-open").click();
    assert.equal(await dialog.locator("form").count(), 0);
    await p.keyboard.press("Escape");
    await p.locator(".ss-filters select").selectOption("Android");
    await p.locator(".ss-table[aria-busy=false]").waitFor();
    assert.equal(await rows.count(), 3);
    await p.locator(".ss-filters input").fill("admin");
    await p.locator(".ss-table[aria-busy=false]").waitFor();
    assert.equal(await rows.count(), 1);
    await p.setViewportSize({ width: 390, height: 844 });
    await fit();
    await rows.locator(".ss-open").click();
    await dialog.locator(".ss-scopes button").nth(1).click();
    await fit();
    await p.screenshot({ path: "artifacts/security-mobile.png" });
    const submit = dialog.locator("button[type=submit]");
    assert(await submit.isDisabled());
    await dialog.locator("textarea").fill("پایان آزمایشی دستگاه دوم");
    assert(await submit.isDisabled());
    await dialog.locator("input[type=checkbox]").check();
    await submit.click();
    await dialog.waitFor({ state: "detached" });
    await rows.locator(".ss-revoked").waitFor();
    await rows.locator(".ss-open").click();
    await dialog.getByText("پایان آزمایشی دستگاه دوم", { exact: false }).waitFor();
    await p.keyboard.press("Escape");
    await other.reload();
    await other.waitForURL("**/admin/login?**");
    await p.reload();
    await rows.filter({ hasText: "نشست شما" }).first().waitFor();
    await p.goto(origin + "/users/host");
    await p.locator("a[href^='/admin/security?userId=host']").click();
    await rows.first().waitFor();
    assert.equal(await rows.count(), 1);
    assert.deepEqual(errors, []);
    console.log(
      "PASS independent browsers, device revocation, current session protection, audit, user link and mobile",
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
