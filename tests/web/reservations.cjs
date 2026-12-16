const { chromium } = require("playwright-core");
(async () => {
  const mode = await fetch("http://127.0.0.1:4000/api/v1/mode");
  if (!(await mode.json()).demo) throw Error("Start the Jaman.LocalDemo profile before testing");
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  let current;
  try {
    const page = async (p) => {
      const t = await browser.newPage({ viewport: { width: 1536, height: 1024 } });
      current = t;
      t.setDefaultTimeout(40000);
      t.on("pageerror", (e) => console.error(e.message));
      t.on("framenavigated", (f) => console.log(f.url().split("?")[0]));
      await t.goto("http://localhost:" + p);
      if (p === 3002) await t.locator("form button[type=submit]").click();
      await t.locator(".workspace,.catalog").first().waitFor();
      return t;
    };
    const click = (t, s) => t.getByText(s, { exact: true }).first().click();
    const title = "ویلای آزمون " + Date.now().toString().slice(-5);
    const host = await page(3001);
    await click(host, "ثبت اقامتگاه جدید");
    await host.waitForURL("**/properties/new");
    await host.reload();
    const wizard=require("./listing-steps.cjs");
    await wizard.basic(host,title,"چالوس","آزمون ثبت اقامتگاه");
    await wizard.next(host,3);
    await wizard.next(host,4);
    await wizard.finish(host);
    await host.getByText(title, { exact: true }).waitFor();
    console.log("HOST CREATED");
    const admin = await page(3002);
    await click(admin, "اقامتگاه‌ها");
    await admin.waitForURL("**/properties");
    await admin.goBack();
    await admin.waitForURL("http://localhost:3002/");
    await admin.goForward();
    await admin.waitForURL("**/properties");
    await admin.locator(".search input").fill(title);
    await admin.locator(".line").filter({ hasText: title }).click();
    await admin.waitForURL("**/review");
    await admin.reload();
    await admin.locator("textarea").fill("تأیید آزمایشی");
    await click(admin, "تأیید و انتشار");
    await admin.locator(".dialog").waitFor({ state: "hidden" });
    console.log("ADMIN APPROVED");
    const guest = await page(3000);

    for (let i = 0; i < 2; i++) {
      if (!i) {
        await guest
          .locator(".listing")
          .filter({ hasText: title })
          .getByRole("button", { name: "رزرو اقامتگاه" })
          .click();
        await guest.locator(".pd-hint").filter({hasText:"خط‌خورده"}).waitFor();
        await guest.locator(".pd-grid button:enabled").first().click();
        await guest.locator('.pd-grid button[aria-label^="خروج "]:enabled').first().click();
      } else
        await guest
          .locator(".listing")
          .filter({ hasNotText: title })
          .first()
          .getByRole("button", { name: "رزرو اقامتگاه" })
          .click();
      await click(guest, "ادامه رزرو");
      await guest.waitForURL(/\/checkout\//);
      await guest.reload();
      await click(guest, "ثبت درخواست رزرو");
      await guest.getByText("درخواست رزرو ثبت شد").waitFor();
      await guest.waitForURL(/\/booking\/success\//);
      await guest.reload();
      await guest.getByText("درخواست رزرو ثبت شد").waitFor();
      if (!i) {
        await click(guest, "رزرو جای دیگر در همین بازه");
        await guest.waitForURL(/\/search\?/);
        await guest.locator(".listing").first().waitFor();
      }
    }
    await click(guest, "مشاهده سفرهای من");
    await guest.getByText(title).first().waitFor();
    console.log("GUEST BOOKED TWO");
    current = host;
    await host.reload();
    const bookingsGroup = host.locator("aside").getByRole("button", { name: "رزرو و تقویم" });
    if (await bookingsGroup.getAttribute("aria-expanded") === "false") await bookingsGroup.click();
    await host.locator("aside").getByText("رزروها", { exact: true }).click();
    await host.locator('.lf input[type="search"]').fill(title);
    await click(host, title);
    await host.waitForURL(/\/reservations\//);
    await host.reload();
    await click(host, "تأیید درخواست");
    await host.locator(".dialog").waitFor({ state: "hidden" });
    console.log("HOST CONFIRMED");
  } catch (e) {
    console.error(e.message, (current ? await current.locator("body").innerText() : "").slice(-400));
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
