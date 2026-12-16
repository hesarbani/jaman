const assert = require("node:assert/strict");
async function next(p, n) {
  await p.locator(".lw form button[type=submit]").click();
  await p.locator('.lw form[data-step="' + n + '"]').waitFor({ timeout: 20000 });
}
async function basic(p, title, city, description) {
  await p.locator("[name=title]").fill(title);
  await p.locator("[name=description]").fill(description);
  await next(p, 2);
  await p.locator("[name=city]").fill(city);
  await p.locator("[name=address]").fill("نشانی خصوصی آزمایشی");
}
async function finish(p, capture = false, checkBank) {
  await next(p, 5);
  const file = async (w, h, color='#063c32') => ({
    name: "sample.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      await p.evaluate(
        ([w, h,color]) => {
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          const ctx = c.getContext("2d");
          const g = ctx.createLinearGradient(0, 0, w, h);
          g.addColorStop(0, color);
          g.addColorStop(1, "#08bfa5");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = "white";
          ctx.font = "36px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("تصویر آزمایشی جامان", w / 2, h / 2);
          return c.toDataURL().split(",")[1];
        },
        [w,h,color],
      ),
      "base64",
    ),
  });
  await p.locator("[name=images]").setInputFiles(capture?[await file(600,400),await file(600,400,"#9f411b"),await file(600,400,"#123ca5")]:await file(600,400));
  await p.locator(".lw-cover canvas").waitFor();
  if (capture) {
    await p.locator('.ge-strip button').nth(1).click();
    await p.locator('[name=caption]').fill("اتاق رو به باغ");
    await p.locator("[name=panorama]").setInputFiles(await file(720, 360));
    await p.locator(".lw .wide").waitFor();
    await p.screenshot({ path: "artifacts/listing-images.png", fullPage: true });
  }
  await next(p, 6);
  await p.locator("[name=rules]").fill("رعایت سکوت پس از ساعت ۲۲");
  await next(p, 7);
  await p.locator("[name=rate]").fill("۴۵۰۰۰۰۰");
  await next(p, 8);
  if (checkBank) await checkBank();
  await next(p, 9);
  assert((await p.locator(".lw-summary").first().innerText()).length > 4);
  await p.locator("[name=confirm]").check();
  if (capture) await p.screenshot({ path: "artifacts/listing-preview.png", fullPage: true });
  await p.locator(".lw button[type=submit]").click();
  await p.locator(".lw-notice a").waitFor();
}
module.exports = { basic, next, finish };
