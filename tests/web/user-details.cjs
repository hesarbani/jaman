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
    await p.goto(origin + "/users?status=guest");
    await p.locator("form button[type=submit]").click();
    await p.locator(".view-user[href^='/users/guest?']").click();
    await p.locator(".person-details").waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "artifacts/user-details.png", fullPage: true });
    assert.equal(await p.locator(".person-heading bdi").innerText(), "guest");
    await p.locator(".person-tabs a[href*='section=bookings']").click();
    await p.locator(".person-record").first().waitFor();
    await p.locator("select[aria-label]").last().selectOption("confirmed");
    assert.equal(await p.locator(".person-record .cancelled").count(), 0);
    await p.locator(".person-record").first().click();
    await p.locator(".dialog").waitFor();
    await p.goto(origin + "/users/host");
    await p.locator(".person-details").waitFor();
    await p.setViewportSize({ width: 375, height: 812 });
    await p.screenshot({ path: "artifacts/user-details-mobile.png", fullPage: true });
    for (const section of ["properties", "hosted", "reports", "support", "history"]) {
      await p.locator(".person-tabs a[href*='section=" + section + "']").click();
      await p.locator(".person-tabs a[aria-current][href*='section=" + section + "']").waitFor();
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), section);
    }
    await p.goto(origin + "/users/no-such-user");
    await p.locator(".workspace [role=alert]").waitFor();
    await p.goto(origin + "/users/admin");
    await p.locator(".person-details").waitFor();
    assert.equal(await p.locator(".person-heading bdi").innerText(), "admin");
    assert.deepEqual(errors, []);
    console.log("PASS guest, host, admin, filtering, reservation link, missing account, mobile layout");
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
