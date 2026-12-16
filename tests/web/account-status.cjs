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
    await p.route("**/api/v1/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url());
      const response = await route.fetch({ url: url + path.pathname + path.search });
      await route.fulfill({
        response,
        headers: { ...response.headers(), "access-control-allow-origin": origin },
      });
    });
    await p.goto(origin + "/users");
    await p.locator("form button[type=submit]").click();
    const row = p.locator(".person-row").filter({ has: p.locator("a.view-user[href^='/users/guest?']") });
    const dialog = p.locator("dialog.access-dialog");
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
    async function apply(status) {
      const submit = dialog.locator("button[type=submit]");
      assert(await submit.isDisabled());
      await dialog.locator("textarea").fill("بررسی آزمایشی حساب");
      assert(await submit.isDisabled());
      await dialog.locator("input[type=checkbox]").check();
      await submit.click();
      await dialog.waitFor({ state: "detached" });
      await p
        .locator(".access-tag." + status)
        .first()
        .waitFor();
    }
    await row.locator(".access-open").click();
    await dialog.locator("button.suspended").click();
    await p.setViewportSize({ width: 390, height: 844 });
    await p.evaluate(() => document.fonts.ready);
    await fit();
    await p.screenshot({ path: "artifacts/accounts-mobile.png" });
    await apply("suspended");
    await fit();
    await p.setViewportSize({ width: 1440, height: 960 });
    await p.screenshot({ path: "artifacts/accounts.png", fullPage: true });
    await p.locator(".access-filters .suspended").click();
    assert.equal(await p.locator(".person-row").count(), 1);
    await row.locator(".view-user").click();
    const open = p.locator(".person-heading .access-open");
    await open.click();
    await dialog.locator("summary").click();
    await dialog.locator("article").first().waitFor();
    await dialog.locator("button.blocked").click();
    await apply("blocked");
    await open.click();
    assert.equal(await dialog.locator("button.suspended").count(), 0);
    await dialog.locator(".access-choices button.active").click();
    await apply("active");
    await p.goto(origin + "/roles");
    await p
      .locator(".person-row")
      .filter({ has: p.locator("a[href^='/users/admin?']") })
      .locator(".access-open")
      .click();
    assert.equal(await dialog.locator("form").count(), 0);
    await p.keyboard.press("Escape");
    await p.goto(origin + "/admin/roles");
    const editor = p.locator(".rb-editor");
    await p.locator(".rb-create").waitFor();
    await p.evaluate(() => document.fonts.ready);
    await fit();
    await p.screenshot({ path: "artifacts/roles.png", fullPage: true });
    await p.locator(".rb-create").click();
    await editor.locator("[name=name]").fill("هماهنگی رزرو");
    await editor.locator("[value='bookings.manage']").check();
    assert(await editor.locator("[value='bookings.read']").isChecked());
    await p.setViewportSize({ width: 390, height: 844 });
    await fit();
    await p.screenshot({ path: "artifacts/roles-mobile.png" });
    async function save() {
      const submit = editor.locator("[type=submit]");
      await editor.locator("textarea").fill("تغییر آزمایشی نقش");
      assert(await submit.isDisabled());
      await editor.locator(".rb-confirm input").check();
      await submit.click();
      await editor.waitFor({ state: "detached" });
    }
    await save();
    await p.locator(".rb-edit").waitFor();
    await fit();
    await p.setViewportSize({ width: 1440, height: 960 });
    await p.locator(".rb-members").click();
    assert(await editor.locator("[value=admin]").isDisabled());
    await editor.locator("[value=operator]").check();
    await save();
    await p.locator(".rb-delete:disabled").waitFor();
    await p.locator(".rb-edit").click();
    await editor.locator("[value='bookings.manage']").uncheck();
    await save();
    await p.locator(".rb-toolbar nav button").nth(1).click();
    await p.locator(".rb-list details").filter({ hasText: "operator" }).locator("summary").click();
    assert.equal(await p.locator(".rb-list details[open] .yes").count(), 1);
    await p.locator(".rb-toolbar nav button").nth(2).click();
    await p.locator(".rb-list details").nth(2).waitFor();
    await p.locator(".rb-toolbar nav button").first().click();
    await p.locator(".rb-members").click();
    await editor.locator("[value=operator]").uncheck();
    await save();
    await p.locator(".rb-delete").click();
    await save();
    await p.locator(".rb-delete").waitFor({ state: "detached" });
    await p.evaluate(() => sessionStorage.setItem("demo-admin", "operator"));
    await p.goto(origin + "/");
    await p.locator(".workspace").waitFor();
    assert.equal(await p.locator("aside .jm-link").filter({ hasText: "نقش‌ها" }).count(), 0);
    await p.goto(origin + "/admin/roles");
    await p.getByText("اجازهٔ مشاهدهٔ این بخش را ندارید.", { exact: false }).waitFor();
    console.log("PASS roles, permission dependencies, membership, history and restricted manager");
    assert.deepEqual(errors, []);
    console.log("PASS isolated account workflow, history, filters, mobile and self-protection");
  } catch (e) {
    console.error(p.url(), (await p.locator("body").innerText()).slice(-350));
    throw e;
  } finally {
    await p.unrouteAll({ behavior: "wait" });
    await browser.close();
    api.kill();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
