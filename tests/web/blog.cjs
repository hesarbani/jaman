const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const origin = "http://localhost:3002";
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(16000);

  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const { spawn } = require("node:child_process");
  const { mkdtempSync } = require("node:fs");
  const { resolve, join } = require("node:path");
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-content-"));
  const api = spawn("dotnet", [resolve("API/src/Jaman.Api/bin/Debug/net10.0/Jaman.Api.dll")], {
    cwd,
    windowsHide: true,
    env: {
      ...process.env,
      ASPNETCORE_URLS: "http://127.0.0.1:0",
      ASPNETCORE_ENVIRONMENT: "Development",
      LocalDemo: "true",
      SqlDemo: "false",
      ConnectionStrings__Jaman: "unused",
      Logging__EventLog__LogLevel__Default: "None",
    },
  });
  let web;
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

    const guest = "http://127.0.0.1:3197";
    web = spawn(
      process.execPath,
      [resolve("node_modules/next/dist/bin/next"), "start", "-p", "3197", "-H", "127.0.0.1"],
      {
        cwd: resolve("jaman/guest-web"),
        windowsHide: true,
        env: { ...process.env, NODE_ENV: "production", JAMAN_API_ORIGIN: url, JAMAN_PORTAL_ORIGIN: guest },
      },
    );
    web.stderr.pipe(process.stderr);
    await new Promise((ok, fail) => {
      const timer = setTimeout(() => fail(Error("Next startup")), 25000);
      web.once("exit", () => {
        clearTimeout(timer);
        fail(Error("Next closed"));
      });
      web.stdout.on("data", (b) => {
        if (/ready/i.test(String(b))) {
          clearTimeout(timer);
          ok();
        }
      });
    });
    p.on("dialog", (d) => d.accept());
    await p.addInitScript(() => sessionStorage.setItem("demo-admin", "admin"));
    const base = origin + "/admin/blog",
      box = p.locator(".bc");
    const btn = (name) => box.getByRole("button", { name, exact: true });
    const field = (n) => box.locator("[name=" + n + "]");
    const shot = async (name) => {
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: "artifacts/" + name + ".png", fullPage: true });
    };
    await p.goto("http://localhost:3000");
    await p.locator(".hero .pitch").waitFor();
    await p.evaluate(async () => {
      const css = getComputedStyle(document.querySelector(".hero"), "::before").backgroundImage;
      const img = new Image();
      img.src = css.match(/url\("?([^")]+)/)?.[1] || "";
      await img.decode();
    });
    const bytes = await p.screenshot({ type: "jpeg", clip: { x: 0, y: 78, width: 800, height: 245 } });
    await p.goto(base + "/categories");
    for (const title of ["راهنمای سفر", "شمال ایران"]) {
      await field("title").fill(title);
      if (title === "شمال ایران") await field("parent").selectOption({ label: "راهنمای سفر" });
      await field("reason").fill("ساخت دسته راهنما");
      await btn("ذخیره دسته").click();
      await box.locator(".bc-item").filter({ hasText: title }).first().waitFor();
    }
    await shot("blog-categories");
    await p.goto(base + "/editor");
    await field("title").fill("راهنمای سفر به رامسر");
    await field("slug").fill("ramsar");
    await field("author").fill("تحریریه جامان");
    await field("category").selectOption({ label: "راهنمای سفر / شمال ایران" });
    await field("tags").fill("رامسر، طبیعت");
    await field("body").fill(
      "سفر به رامسر را از دامنه جنگل شروع کنید.\n## کجا بمانیم؟\n[جست‌وجوی اقامتگاه](/search)\n## برای سفر چه ببریم؟\n- کفش مناسب\n- بارانی",
    );
    await field("excerpt").fill("از ساحل تا ارتفاعات، برای یک سفر آرام در شمال ایران برنامه‌ریزی کنید.");
    await field("seoTitle").fill("سفر به رامسر | راهنمای مجله جامان");
    await field("description").fill("راهنمای سفر به رامسر و انتخاب اقامتگاه");
    await field("focus").fill("سفر به رامسر");
    await btn("شبکه‌های اجتماعی").click();
    await field("socialTitle").fill("رامسر در یک نگاه");
    await btn("نتیجه جست‌وجو").click();

    await box
      .locator("[type=file]")
      .setInputFiles({ name: "sample.jpg", mimeType: "image/jpeg", buffer: bytes });
    await field("alt").fill("تصویر آزمایشی ویرایشگر");
    await field("reason").fill("انتشار راهنمای سفر");
    await shot("blog-editor");
    await p.setViewportSize({ width: 390, height: 844 });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot("blog-editor-mobile");
    await p.setViewportSize({ width: 1440, height: 960 });
    await btn("انتشار").click();
    await box.locator(".bc-version").first().waitFor();
    await p.goto(base + "/seo");
    await box.locator(".bc-item").first().waitFor();
    await shot("blog-seo");
    await p.setViewportSize({ width: 390, height: 844 });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot("blog-seo-mobile");
    await p.setViewportSize({ width: 1366, height: 900 });
    await p.goto(origin + "/admin/pages/editor");
    await field("title").fill("درباره جامان");
    await field("slug").fill("درباره");
    await field("body").fill("متن برگه درباره جامان");
    await btn("پیشرفته").click();
    await box.locator(".bc-check input").first().check();
    await field("reason").fill("انتشار برگه سایت");
    await btn("انتشار").click();
    await box.locator(".bc-version").first().waitFor();
    await p.goto(origin + "/admin/pages");
    await box.locator(".bc-item").first().waitFor();
    await shot("blog-pages");
    const html = async (path) => {
      const r = await fetch(guest + path, { headers: { "User-Agent": "Twitterbot" } });
      assert.equal(r.status, 200, path);
      return r.text();
    };
    const post = await html("/blog/ramsar");
    assert(post.includes("سفر به رامسر | راهنمای مجله جامان"));
    assert(post.includes('property="og:title" content="رامسر در یک نگاه"'));
    assert(post.includes('rel="canonical" href="' + guest + '/blog/ramsar"'));
    assert(
      post.includes("BlogPosting") &&
        post.includes("BreadcrumbList") &&
        post.includes('content="index, follow"'),
    );
    assert((await html("/pages/" + encodeURIComponent("درباره"))).includes("noindex"));
    const alternate = await fetch(url + "/api/v1/admin/blog", {
      method: "PUT",
      headers: { Authorization: "Bearer admin", "Content-Type": "application/json" },
      body: JSON.stringify({
        id: require("node:crypto").randomUUID(),
        action: "publish",
        kind: "page",
        revision: 0,
        slug: "alternative",
        title: "نسخه دوم",
        reason: "آزمون نشانی اصلی",
        content: { canonical: "https://example.org/main", body: "نمونه برگه دارای نشانی اصلی" },
      }),
    });
    assert(alternate.ok);
    assert((await html("/pages/alternative")).includes('rel="canonical" href="https://example.org/main"'));
    const sitemap = await html("/sitemap.xml");
    assert(sitemap.includes("/blog/ramsar") && !sitemap.includes("/pages/"));
    assert((await html("/robots.txt")).includes(guest + "/sitemap.xml"));
    await p.goto(guest + "/blog/ramsar");
    await p.locator(".story-body h2").first().waitFor();
    assert(
      await p.locator("article img").evaluate(async (el) => {
        await el.decode();
        return el.naturalWidth > 0;
      }),
    );
    await shot("blog-post");

    await p.goto(guest + "/blog/category/" + encodeURIComponent("راهنمای-سفر"));
    await p.locator(".jb-card").waitFor();
    await p.goto(guest + "/blog/tag/" + encodeURIComponent("رامسر"));
    await p.locator(".jb-card").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "PASS nested archives, article, cover, pages, SEO audit, SSR, canonical, robots, sitemap and schema",
    );
  } catch (e) {
    console.error(p.url(), (await p.locator("body").innerText()).slice(-650));
    throw e;
  } finally {
    await p.unrouteAll({ behavior: "wait" });
    web?.kill();
    api.kill();
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
