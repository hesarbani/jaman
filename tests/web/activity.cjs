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
  try {
    await p.goto(origin + "/users/guest");
    await p.locator("form button[type=submit]").click();
    await p.locator(".person-details").waitFor();
    await p.goto(origin + "/admin/activity");
    const row = p.locator(".ac-line:not(.ac-head)").first();
    await row.waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "artifacts/activity.png" });
    await row.locator("button").click();
    await p.locator(".ac-dialog dl").waitFor();
    await p.keyboard.press("Escape");
    await p.locator(".ac-filters input[type=search]").fill("no-results-on-purpose");
    await p.locator(".ac-filters .ac-main").click();
    await p.locator(".ac-empty button").last().click();
    await row.waitFor();
    await p.locator(".ac-filters select").nth(1).selectOption("account");
    await p.locator(".ac-filters .ac-main").click();
    await p.locator(".ac-line:not(.ac-head)").filter({ hasText: "حساب کاربران" }).first().waitFor();
    await p.locator(".ac-row .ac-main").first().click();
    const downloadButton = p.locator(".ac-dialog .ac-main");
    assert(await downloadButton.isDisabled());
    await p.locator(".ac-dialog textarea").fill("آزمون گزارش محلی");
    const [download] = await Promise.all([p.waitForEvent("download"), downloadButton.click()]);
    const text = require("node:fs").readFileSync(await download.path(), "utf8");
    assert(text.includes("account.read") && !text.includes("audit.read"));
    await p.goto(origin + "/users/admin");
    await p.locator('.person-details a[href^="/admin/activity"]').first().click();
    await row.waitFor();
    assert.equal(await p.locator(".ac-filters select").first().inputValue(), "admin");
    await p.setViewportSize({ width: 375, height: 860 });
    await p.screenshot({ path: "artifacts/activity-mobile.png" });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await row.locator("button").click();
    assert(await p.locator(".ac-dialog").evaluate((d) => d.scrollWidth <= d.clientWidth));
    assert.deepEqual(errors, []);
    console.log("PASS activity, filters, CSV, profile, mobile");
  } catch (e) {
    console.error(p.url(), (await p.locator("body").innerText()).slice(-350));
    throw e;
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
