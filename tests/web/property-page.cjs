const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(15000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const shot = async (n) => {
    await p.screenshot({ path: "artifacts/prop-" + n + ".png" });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  try {
    const base = "http://localhost:3000";
    const data = await (
      await p.request.get("http://localhost:4000/api/v1/workspace", {
        headers: { Authorization: "Bearer guest" },
      })
    ).json();
    const stay = data.stays.find((s) => s.kind === "کلبه" && !s.details?.photoCount) || data.stays[0];
    const url = base + "/properties/" + stay.id;
    await p.goto(url);
    await p.locator(".pd .gg-all").waitFor();
    await p.locator(".pd-hint").filter({ hasText: "خط‌خورده" }).waitFor();
    assert.equal(await p.locator(".dialog").count(), 0);
    await shot("desktop");
    assert(
      await p.locator(".pd-card").evaluate((el) => el.offsetWidth > 295 && el.scrollWidth <= el.clientWidth),
    );
    const box = p.locator(".gg-dialog[open]");
    await p.locator(".gg-mosaic button").nth(2).click();
    await box.waitFor();
    assert.equal(await box.locator(".gg-strip [aria-pressed=true]").getAttribute("aria-label"), "عکس ۳");
    await p.keyboard.press("ArrowRight");
    await p.keyboard.press("ArrowRight");
    await shot("gallery");
    await p.keyboard.press("Escape");
    await box.waitFor({ state: "hidden" });
    await p.locator(".pd-side .pd-book").click();
    await shot("calendar");
    await p.locator("#rules").scrollIntoViewIfNeeded();
    await shot("rules");
    await p.locator(".pd-rail").first().evaluate(el=>el.scrollIntoView());
    await shot("related");
    const pair = await p
      .locator(".pd-grid button")
      .evaluateAll(
        (els) => els.find((el, i) => !el.disabled && els[i + 1] && !els[i + 1].disabled)?.dataset.date,
      );
    assert.ok(pair);
    await p.locator('[data-date="' + pair + '"]').click();
    const end = new Date(Date.parse(pair) + 86400000).toISOString().slice(0, 10);
    await p.locator('[data-date="' + end + '"]').click();
    await p.locator(".pd-side .cost-summary").waitFor();
    await shot("price");
    assert(await p.locator(".pd-card").evaluate((el) => el.scrollWidth <= el.clientWidth));
    await p.reload();
    await p.locator(".pd-side .cost-summary").waitFor();
    await p.locator(".pd-side .pd-book").click();
    await p.waitForURL("**/checkout/**");
    await p.locator(".dialog .cost-summary").waitFor();
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(url);
    await p.locator(".pd .gg-all").waitFor();
    await shot("mobile");
    await p.locator(".pd-bottom .pd-book").click();
    await shot("calendar-mobile");
    await p.locator(".gg-all").click();
    await box.waitFor();
    await shot("viewer-mobile");
    await p.keyboard.press("Escape");
    await p.route("**/api/v1/workspace", async (route) => {
      const response = await route.fetch(),
        json = await response.json();
      json.stays.find((x) => x.id === stay.id).details = {
        photoCount: 6,
        baseCapacity: 2,
        baths: 1,
        bedrooms: 2,
        beds: 2,
        captions: ["اول", "دوم", "سوم", "چهارم", "پنجم", "آخر"],
      };
      await route.fulfill({ response, json });
    });
    await p.route("**/api/v1/listing-photo?*", (route) =>
      route.fulfill({
        json: {
          pixels: Buffer.alloc(
            480 * 320 * 3,
            Number(new URL(route.request().url()).searchParams.get("index")) * 32,
          ).toString("base64"),
        },
      }),
    );
    await p.reload();
    await p.locator(".gg-mosaic canvas").nth(4).waitFor();
    await p.locator(".gg-mosaic button").nth(4).click();
    await box.locator(".gg-next").click();
    await box.getByText("آخر", { exact: true }).waitFor();
    await box.locator(".gg-stage canvas").waitFor();
    assert.equal(
      await box
        .locator(".gg-stage canvas")
        .evaluate((el) => el.getContext("2d").getImageData(1, 1, 1, 1).data[0]),
      160,
    );
    assert.deepEqual(errors, []);
    console.log("PASS", url);
  } catch (e) {
    console.error(errors, p.url(), (await p.locator("body").innerText()).slice(0, 260));
    await p.screenshot({ path: "artifacts/prop-fail.png" });
    throw e;
  } finally {
    await browser.close();
  }
})();
