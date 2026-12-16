const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  try {
    const p = await browser.newPage({ viewport: { width: 360, height: 740 } });
    const origin = "http://localhost:3002";
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(25000);
    const field = p.locator("#manager-name"),
      submit = p.locator("form button[type=submit]");
    await p.goto(origin + "/users");
    await p.waitForURL("**/admin/login?**");
    await p.locator("input:enabled").waitFor();
    assert.equal(await field.inputValue(), "admin");
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (const label of ["راهنمای ورود", "بازیابی دسترسی به حساب"]) {
      await p.getByText(label, { exact: true }).first().click();
      await p.getByRole("dialog").waitFor();
      await p.keyboard.press("Escape");
      await p.getByRole("dialog").waitFor({ state: "hidden" });
    }
    await field.fill("");
    await submit.click();
    await p.locator("form").getByRole("alert").waitFor();
    await field.fill("guest");
    await submit.click();
    await p.locator("form").getByRole("alert").waitFor();
    await field.fill("admin");
    await p.keyboard.press("Enter");
    await p.waitForURL(origin + "/users");
    await p.locator(".workspace").waitFor();
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.reload();
    await p.locator(".workspace").waitFor();
    await p.goto(origin + "/settings");
    await p.getByRole("button", { name: "خروج از حساب" }).click();
    await p.waitForURL(origin + "/admin/login");
    await p.goto(origin + "/");
    await p.waitForURL("**/admin/login?**");
    await p.route("**/api/v1/mode", (r) => r.abort());
    await p.goto(origin + "/admin/login?returnTo=%2F%2Fexample.invalid");
    await p.locator("form").getByRole("alert").waitFor();
    await p.unroute("**/api/v1/mode");
    await submit.click();
    await p.locator("input:enabled").waitFor();
    await submit.click();
    await p.waitForURL(origin + "/");
    await p.locator(".workspace").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "PASS admin login: redirect, dialogs, validation, keyboard, refresh, logout, offline retry, return URL",
    );
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
