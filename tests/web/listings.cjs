const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const origin = "http://localhost:3002";
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(35000);

  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const { spawn } = require("node:child_process");
  const { mkdtempSync } = require("node:fs");
  const { resolve, join } = require("node:path");
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-listings-"));
  const api = spawn("dotnet", [resolve("API/src/Jaman.Api/bin/Debug/net10.0/Jaman.Api.dll")], {
    cwd,
    windowsHide: true,
    env: {
      ...process.env,
      ASPNETCORE_URLS: "http://127.0.0.1:0",
      ASPNETCORE_ENVIRONMENT: "Development",
      LocalDemo: "true",
      DisputeDemo: "true",
      ReviewDemo: "true",
      RefundDemo: "true",
      ReconciliationDemo: "true",
      CampaignDemo: "true",
      SqlDemo: "false",
      ConnectionStrings__Jaman: "unused",
      Logging__EventLog__LogLevel__Default: "None",
    },
  });
  try {
    const url = await new Promise((ok, fail) => {
      const timer = setTimeout(() => fail(Error("API startup")), 30000);
      api.stderr.pipe(process.stderr);
      api.once("exit", () => {
        clearTimeout(timer);
        fail(Error("Server closed"));
      });
      api.stdout.on("data", (chunk) => {
        const match = String(chunk).match(/Now listening on: (http:\/\/127.0.0.1:\d+)/);
        if (match) {
          clearTimeout(timer);
          ok(match[1]);
        }
      });
    });
    {
      const page = p;
      await page.route("**/api/v1/**", async (route) => {
        const path = new URL(route.request().url());
        const response = await route.fetch({ url: url + path.pathname + path.search });
        await route.fulfill({
          response,
          headers: {
            ...response.headers(),
            "access-control-allow-origin": new URL(page.url()).origin,
          },
        });
      });
    }

    const { basic, next, finish } = require("./listing-steps.cjs");
    const host = "http://localhost:3001/properties",
      title = "ویلای جنگلی نمونه رامسر";
    await p.goto(host);
    await p.locator(".lw-nav").getByText("ثبت اقامتگاه جدید",{exact:true}).click();
    await p.locator(".lw [name=title]").waitFor();
    await p.screenshot({ path: "artifacts/listing.png", fullPage: true });
    await p.setViewportSize({ width: 375, height: 852 });
    await p.screenshot({ path: "artifacts/listing-mobile.png", fullPage: true });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await basic(p, title, "رامسر", "ویلای خانوادگی در نزدیکی جنگل");
    await p.locator(".lw-save").click();
    await p.locator(".lw-list a").click();
    assert.equal(await p.locator("[name=address]").inputValue(), "نشانی خصوصی آزمایشی");
    await p.setViewportSize({ width: 1440, height: 960 });
    await next(p, 3);
    await p.locator("[name=capacity]").fill("6");
    await next(p, 4);
    await p.locator(".lw [name=amenityIds]").first().check();
    await finish(p, true);
    const card = p.locator("article.stay").filter({ hasText: title });
    await card.locator("canvas").waitFor();
    await card.getByText("ویرایش", { exact: true }).click();
    assert.equal(await p.locator("[name=title]").inputValue(), title);
    await p.locator(".lw-cover canvas").waitFor();
    await p.goto(origin + "/admin/login");
    await p.locator("form button[type=submit]").click();
    await p.waitForURL(origin + "/");
    await p.goto(origin + "/properties");
    await p.locator(".line").filter({ hasText: title }).click();
    await p.locator(".dialog .listing-gallery canvas").waitFor();
    assert((await p.locator(".dialog").innerText()).includes("نشانی خصوصی آزمایشی"));
    await p.locator(".dialog textarea").fill("تأیید آگهی آزمایشی");
    await p.getByText("تأیید و انتشار", { exact: true }).click();
    await p.locator(".dialog").waitFor({ state: "hidden" });
    await p.goto("http://localhost:3000/search");
    const cover=p.locator(".listing").filter({hasText:title}).locator(".gg-cover");
    await cover.scrollIntoViewIfNeeded();
    await cover.locator("canvas").waitFor();
    await p.route("**/listing-photo?*index=2",r=>r.abort(),{times:1});
    await cover.click();
    const gallery=p.locator(".pd .gg");
    await gallery.locator(".gg-all").click();
    const main=gallery.locator("dialog[open] .gg-stage");
    await main.locator("canvas").waitFor();
    const pixel=()=>main.locator("canvas").evaluate(c=>c.getContext("2d").getImageData(5,5,1,1).data[0]);
    const initial=await pixel();
    await main.locator(".gg-next").click();
    await gallery.getByText("اتاق رو به باغ",{exact:true}).waitFor();
    await main.locator("canvas").waitFor();
    assert((await pixel())>initial+50);
    await main.locator(".gg-next").click();
    await main.getByText("دریافت دوباره عکس").click();
    await main.locator("canvas").waitFor();
    const large=gallery.locator("dialog[open]");
    await large.getByLabel("بزرگ‌نمایی عکس").click();
    await large.locator(".gg-zoom").waitFor();
    await large.getByLabel("اندازه اصلی").click();
    await p.keyboard.press("ArrowRight");
    await large.getByText("اتاق رو به باغ",{exact:true}).waitFor();
    await p.keyboard.press("Escape");
    await large.waitFor({state:"hidden"});
    await gallery.locator(".gg-mosaic button").nth(1).click();
    await p.setViewportSize({width:375,height:852});
    await main.locator(".gg-image").evaluate(el=>{
      for(const [type,clientX] of [["touchstart",80],["touchend",230]]){
        const t=new Touch({identifier:1,target:el,clientX,clientY:120});
        el.dispatchEvent(new TouchEvent(type,{bubbles:true,touches:type==="touchstart"?[t]:[],changedTouches:[t]}));
      }
    });
    await gallery.locator('dialog[open] .gg-strip button[aria-pressed=true][aria-label="عکس ۳"]').waitFor();
    assert(await large.evaluate(el=>el.scrollWidth<=el.clientWidth));
    assert(!(await p.locator(".pd").innerText()).includes("نشانی خصوصی آزمایشی"));
    await p.getByText("پانوراما", { exact: true }).click();
    await p.locator("dialog[open] canvas.wide").waitFor();
    console.log("PASS guest cover, captions, retry, zoom, navigation, swipe, panorama");
    assert.deepEqual(errors, []);
    console.log("PASS listing wizard, mobile, resume, media, edit, admin review, guest privacy");
  } catch (e) {
    console.error(p.url(), (await p.locator("body").innerText()).slice(-650));
    throw e;
  } finally {
    await p.unrouteAll({ behavior: "wait" });
    api.kill();
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
