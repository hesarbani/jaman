const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(25000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  try {
    const origin = "http://localhost:3002";
    await p.goto(origin + "/admin/hosts");
    await p.locator("form button[type=submit]").click();
    const rows = p.locator(".hosts tbody tr");
    await rows.first().waitFor();
    const count = await rows.count();
    assert(count >= 2);
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: "artifacts/hosts.png", fullPage: true });
    const search = p.getByLabel("جست‌وجوی مالک");
    await search.fill("host2");
    assert.equal(await rows.count(), 1);
    await search.fill("no-results-found");
    assert.equal(await rows.count(), 0);
    await p.getByText("نمایش همه", { exact: true }).click();
    await p.getByLabel("مرتب‌سازی").selectOption("properties");
    const first = rows.first();
    await first.locator("button[title='تاریخچه میزبانی']").click();
    await p.getByRole("dialog").waitFor();
    await p.keyboard.press("Escape");
    await first.locator("button.pause").click();
    const confirm = p.getByRole("dialog").locator("button[type=submit]");
    assert(await confirm.isDisabled());
    await p.locator("dialog textarea").fill("آزمون بدون اعمال تغییر");
    assert(await confirm.isEnabled());
    await p.getByText("انصراف", { exact: true }).click();
    assert.equal(await p.getByRole("dialog").count(), 0);
    await p.setViewportSize({ width: 375, height: 812 });
    await p.screenshot({ path: "artifacts/hosts-mobile.png", fullPage: true });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await first.locator("a[href*='section=hosted']").click();
    await p.locator(".person-details").waitFor();
    await p.locator(".back-users").click();
    await rows.first().waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "PASS host list, search, reset, sort, history, decision validation and cancellation, mobile, booking link and return",
    );
  } catch (e) {
    console.error(p.url(), (await p.locator("body").innerText()).slice(-300));
    throw e;
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
