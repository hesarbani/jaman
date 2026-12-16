const assert = require("node:assert/strict");
module.exports = async ({ p, home, url, cwd, id, rows, root, shot, ids }) => {
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(require("node:path").join(cwd, "jaman-demo-v3.db"));
  const sample = db
    .prepare("SELECT Id,Title FROM Stays WHERE Title LIKE 'ویلای دریایی %' ORDER BY RateIrr LIMIT 3")
    .all();
  assert.equal(sample.length, 3);
  for (const [i, s] of sample.entries()) {
    db.prepare(
      "INSERT INTO ListingPlans(Id,OwnerId,StayId,Revision,Step,Submitted,UpdatedUtc,Title,Content,Gallery,PhotoCount,Panorama) VALUES(?,'host2',?,1,9,1,datetime('now'),?,?,'[]',1,0)",
    ).run(
      id(),
      s.Id,
      s.Title,
      JSON.stringify({
        Latitude: 36.914321,
        Longitude: i === 2 ? 50.744321 : 50.414321,
        Address: "private-address",
      }),
    );
  }
  db.close();
  const response = await fetch(url + "/api/v1/workspace", { headers: { Authorization: "Bearer guest" } });
  const body = await response.text();
  assert.equal(response.status, 200);
  assert(!/private-address|36\.914321|50\.414321/.test(body));
  const stay = JSON.parse(body).stays.find((s) => s.title === sample[0].Title);
  assert.deepEqual(stay.details.mapPoint, { lat: 36.91, lng: 50.41 });
  await p.setViewportSize({ width: 1440, height: 950 });
  await p.goto(home + "&map=1");
  await root.locator(".as-pin").first().click();
  const focused=await root.locator(".as-preview strong").innerText();
  await root.getByText("بزرگ‌نمایی", { exact: true }).click();
  await root.locator(".as-apply:enabled").click();
  await p.waitForURL(/area=/);
  const count=sample.slice(0,2).some(s=>s.Title===focused)?2:12;
  assert.equal(await rows.count(),count);
  assert.equal(await root.locator('.as-toolbar h2').innerText(),count.toLocaleString("fa-IR")+" اقامتگاه پیدا شد");
  await p.goto(home + "&map=1&area=36.9,50.4,36.92,50.42&amenity=" + ids[0]);
  const pin = root.locator(".as-pin").filter({ hasText: "۲ اقامتگاه" }).first();
  await root.locator(".as-pin").first().waitFor();

  await pin.click();
  assert.equal(await rows.count(), 2);
  assert.equal(new URL(p.url()).searchParams.get("amenity"), ids[0].toLowerCase());
  const preview = root.locator(".as-preview");
  const first = await preview.locator("strong").innerText();
  await preview.getByLabel("اقامتگاه بعدی").click();
  assert.notEqual(await preview.locator("strong").innerText(), first);
  await root.locator(".as-map [role=status]").waitFor();
  await p.screenshot({ path: "artifacts/map-search.png" });
  await root.locator(".as-apply").click();
  await p.waitForURL((u) => u.searchParams.get("area") !== "36.9,50.4,36.92,50.42");
  await p.goto(home + "&map=1&area=36.90,50.40,36.92,50.42");
  await pin.click();
  assert.equal(await rows.count(), 2);
  await preview.getByText("مشاهده اقامتگاه").click();
  await p.locator(".pd .gg-mosaic, .pd .gg-empty").waitFor();
  await p.locator(".pd-extra a").click();
  await p.waitForURL(/\/search\?.*area=/);
  await rows.first().waitFor();
  assert.equal(await rows.count(), 2);
  await root.locator(".as-apply:enabled").click();
  await root.getByText("بستن نقشه", { exact: true }).click();
  await p.reload();
  await rows.first().waitFor();
  assert.equal(await rows.count(), 2);
  await root.getByText("حذف محدوده نقشه").click();
  assert.equal(await rows.count(), 12);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(home + "&map=1&area=35,51,35.1,51.1");
  await root.locator(".as-empty").waitFor();
  await root.locator(".as-reset").click();
  await root.locator(".as-pin").first().click();
  await preview.waitFor();
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await root.locator(".as-map").screenshot({ path: "artifacts/map-search-mobile.png" });
  await p.goto(home + "&area=-100,0,90,10");
  await rows.first().waitFor();
  assert.equal(await rows.count(), 12);
  console.log(
    "PASS approximate API, grouped pins, preview, area, details, filters, reset, invalid bounds and mobile",
  );
};
