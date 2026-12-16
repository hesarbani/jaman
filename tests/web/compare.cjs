const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(10500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const base = "http://localhost:3000";
  const shots = async (name) => {
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.screenshot({ path: "artifacts/" + name + ".png" });
  };
  try {
    const workspace = p.waitForResponse((r) => r.url().includes("/api/v1/workspace"));
    await p.goto(base + "/search");
    const data = await (await workspace).json();
    const buttons = p.locator(".listing .cmp-toggle");
    for (let i = 0; i < 4; i++) await buttons.nth(i).click();
    assert(await buttons.nth(4).isDisabled());
    await buttons.nth(3).click();
    await p.locator(".cmp-bar a").click();
    const table = p.locator(".cmp-page table");
    await table.waitFor();
    const titles = table.locator(".cmp-title");
    assert.equal(await titles.count(), 3);
    assert.equal(new URL(p.url()).searchParams.getAll("item").length, 3);
    await p.reload();
    await table.waitFor();
    assert.equal(await titles.count(), 3);
    await shots("compare");
    const rows = table.locator("tbody tr");
    const before = await rows.count();
    await p.locator(".cmp-actions input").check();
    assert((await rows.count()) < before);
    await p.locator(".cmp-actions input").uncheck();
    await table.locator(".gg-cover").first().click();
    await p.locator(".pd .gg-mosaic, .pd .gg-empty").waitFor();
    await p.locator(".pd-extra a").click();
    await p.waitForURL(/\/compare\?/);
    await table.waitFor();
    assert.equal(await titles.count(), 3);
    const url = new URL(p.url());
    url.searchParams.set("arrival", new Date(Date.parse(data.today)+86400000*45).toISOString().slice(0,10));
    url.searchParams.set(
      "departure",
      new Date(Date.parse(data.today) + 86400000 * 47).toISOString().slice(0, 10),
    );
    const quotes = [];
    p.on("response", (r) => {
      if (r.url().includes("/bookings/quote") && r.ok()) quotes.push(r);
    });
    await p.goto(url.href);
    await table.waitFor();
    await p.getByText(/مبلغ اقامت برای/).waitFor();
    assert(quotes.length > 0);
    for (const q of quotes) {
      const bill = await q.json();
      assert((await table.innerText()).includes((bill.totalIrr / 10).toLocaleString("fa-IR")));
    }
    await p.setViewportSize({ width: 390, height: 844 });
    await shots("compare-mobile");
    const second=await titles.nth(1).boundingBox();
    assert(second.x>=0);
    await table.locator(".cmp-price details").first().locator("summary").click();
    assert.equal(await table.locator(".cmp-price details[open] small").count(),2);
    const guests = p.locator(".cmp-controls .field select");
    await guests.selectOption("100");
    await p.getByText("ظرفیت کافی نیست").first().waitFor();
    assert.equal(await table.locator(".cmp-price strong").count(), 0);
    await p.getByText("حذف تاریخ", { exact: true }).click();
    await guests.selectOption("2");
    await titles.nth(1).locator("button").last().click();
    assert.equal(await titles.count(), 2);
    await p.locator(".cmp-add select").selectOption({ index: 1 });
    assert.equal(await titles.count(), 3);
    await p.locator(".cmp-actions button").click();
    await p.locator(".cmp-empty").waitFor();
    await p.reload();
    await p.locator(".cmp-empty").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "PASS compare selection, limit, differences, details, persisted dates, quote totals, capacity, remove, clear and mobile",
    );
  } catch (e) {
    console.error(p.url(), (await p.locator("body").innerText()).slice(0, 460));
    throw e;
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
