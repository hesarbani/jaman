const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const wide = { width: 1440, height: 960 },
    mobile = { width: 390, height: 844 };
  const p = await browser.newPage({ viewport: wide });
  p.setDefaultTimeout(18000);
  const btn = (name, area = p) => area.getByRole("button", { name, exact: true });
  const current = (area) => area.locator('.jm-link[aria-current="page"]');
  const aside = p.locator("aside.jm-rail"),
    drawer = p.locator("dialog.jm-drawer");
  const snap = (name) => p.screenshot({ path: "artifacts/menu-" + name + ".png" });
  try {
    await p.addInitScript(() => {
      if (location.port === "3002" && !sessionStorage.getItem("demo-admin"))
        sessionStorage.setItem("demo-admin", "admin");
    });
    await p.goto("http://localhost:3002/reservations");
    await current(aside).waitFor();
    assert.ok((await aside.locator(".jm-link").count()) >= 35);
    await btn("مدیریت مالی", aside).click();
    assert.ok(await current(aside).isHidden());
    await btn("تغییر عرض منو").click();
    await btn("محتوا و وبلاگ", aside).click();
    await aside.locator('[href="/admin/blog/seo"]').click();
    await p.waitForURL("**/admin/blog/seo");
    await current(aside).waitFor();
    assert.equal(await current(aside).getAttribute("href"), "/admin/blog/seo");
    await snap("admin");
    await p.setViewportSize(mobile);
    await btn("فهرست").click();
    await current(drawer).waitFor();
    assert.equal(await current(drawer).getAttribute("href"), "/admin/blog/seo");
    await btn("بستن فهرست").click();
    await p.setViewportSize(wide);
    await p.evaluate(() => sessionStorage.setItem("demo-admin", "operator"));
    await p.goto("http://localhost:3002/");
    await aside.waitFor();
    assert.equal(await aside.locator('[href="/admin/roles"]').count(), 0);
    console.log("admin and operator OK");
    await p.goto("http://localhost:3001/reservations");
    await current(aside).waitFor();
    assert.equal(await aside.locator(".jm-link").count(), 25);
    await snap("host");
    await p.setViewportSize(mobile);
    await btn("فهرست").click();
    await current(drawer).waitFor();
    await btn("مدیریت اقامتگاه", drawer).click();
    await p.keyboard.press("Escape");
    assert.ok(await drawer.isVisible());
    await p.keyboard.press("Escape");
    await drawer.waitFor({ state: "hidden" });
    await btn("فهرست").click();
    await btn("امور مالی و گزارش‌ها", drawer).click();
    await drawer.locator('[href="/host/bank-accounts"]').click();
    await p.waitForURL("**/host/bank-accounts");
    console.log("host OK");
    await p.goto("http://localhost:3000/search?guests=3&arrival=2027-05-01&departure=2027-05-03");
    await btn("فهرست").click();
    await current(drawer).waitFor();
    const href = await drawer.locator('[href^="/compare"]').getAttribute("href");
    assert.match(href, /guests=3/);
    assert.match(href, /arrival=2027-05-01/);
    await btn("حساب کاربری", drawer).click();
    await snap("guest-mobile");
    await drawer.locator('[href="/account/settings"]').click();
    await p.waitForURL("**/account/settings");
    await p.setViewportSize(wide);
    await current(p.locator(".gp-navigation")).waitFor();
    await p.setViewportSize(mobile);
    await btn("فهرست").click();
    await current(drawer).waitFor();
    assert.equal(await current(drawer).getAttribute("href"), "/account/settings");
    await btn("بستن فهرست").click();
    await p.goto("http://localhost:3000/blog");
    await btn("فهرست").click();
    await current(drawer).waitFor();
    console.log("guest OK");
  } catch (e) {
    console.error(p.url(), (await p.locator("body").innerText()).slice(0, 320));
    await snap("failure");
    throw e;
  } finally {
    await browser.close();
  }
})();
