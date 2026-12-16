const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const { join, resolve } = require("node:path");
const { mkdtempSync } = require("node:fs");
(async () => {
  const root = process.cwd();
  process.env.Backup__Directory = mkdtempSync(join(require("node:os").tmpdir(), "jaman-backup-ui-"));
  process.env.Backup__IntervalHours = "0";
  process.chdir(resolve("API"));
  process.argv.push("--localdb");
  const { isolated } = await import("../../API/tests/harness.mjs");
  await isolated(async ({ credentials, url }) => {
    const browser = await chromium.launch({
      executablePath:
        process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
      headless: true,
    });
    const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(30000);
    try {
      await p.addInitScript(() => sessionStorage.setItem("demo-admin", "admin"));
      await p.route("**/api/v1/**", async (route) => {
        const path = new URL(route.request().url());
        const headers = {
          "access-control-allow-origin": "http://localhost:3002",
          "access-control-allow-methods": "GET,PUT,POST",
          "access-control-allow-headers": "*",
        };
        if (path.pathname.endsWith("/mode")) return route.fulfill({ json: { demo: true }, headers });
        const response = await route.fetch({
          url: new URL(url).origin + path.pathname + path.search,
          headers: { ...route.request().headers(), Authorization: "Bearer " + credentials.get("admin") },
        });
        if (!response.ok())
          console.error("API", path.pathname, response.status(), (await response.text()).slice(0, 200));
        await route.fulfill({ response, headers: { ...response.headers(), ...headers } });
      });
      await p.goto("http://localhost:3002/admin/backup");
      const bk = p.locator(".bk");
      const button = (name) => bk.getByRole("button", { name, exact: true });
      async function submit(name) {
        await button(name).click();
        const form = bk.locator("dialog");
        await form.locator("textarea").fill("آزمون بازیابی اطلاعات جامان");
        await button("بررسی درخواست").click();
        const code = await form.locator("[data-code]").textContent({ timeout: 6000 });
        await form.locator("[name=code]").fill(code);
        await form.locator("[name=confirm]").check();
        await button("تأیید و اجرا").click();
        await form.waitFor({ state: "detached" });
        await bk.getByText("همه عملیات", { exact: false }).waitFor();
        await bk.locator(".rv-post").first().getByText("موفق", { exact: true }).waitFor();
        await button("نسخه‌های پشتیبان").click();
      }
      await submit("نسخه پشتیبان جدید");
      assert(await button("بازیابی مستقل").isDisabled());
      await submit("آزمون بازیابی");
      await button("بازیابی مستقل").waitFor();
      assert(await button("بازیابی مستقل").isEnabled());
      const shot = (name) => p.screenshot({ path: join(root, "artifacts", name + ".png"), fullPage: true });
      await shot("backup");
      await p.setViewportSize({ width: 375, height: 852 });
      await shot("backup-mobile");
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.setViewportSize({ width: 1440, height: 960 });
      await submit("بازیابی مستقل");
      await button("سوابق").click();
      await bk
        .getByText(/JamanRecovery_/)
        .first()
        .waitFor();
      await shot("backup-history");
      assert.deepEqual(errors, []);
      console.log("PASS backup, drill, restore, history and mobile");
    } catch (e) {
      console.error((await p.locator("body").innerText()).slice(-700));
      throw e;
    } finally {
      await browser.close();
    }
  });
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
