const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });

  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(35000);

  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const { spawn } = require("node:child_process");
  const { mkdtempSync } = require("node:fs");
  const { resolve, join } = require("node:path");
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-profile-"));
  const api = spawn("dotnet", [resolve("API/src/Jaman.Api/bin/Debug/net10.0/Jaman.Api.dll")], {
    cwd,
    windowsHide: true,
    env: {
      ...process.env,
      ASPNETCORE_URLS: "http://127.0.0.1:0",
      ASPNETCORE_ENVIRONMENT: "Development",
      LocalDemo: "true",
      Finance__PayoutDelayDays: "0",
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

    p.setDefaultTimeout(12000);
    const home = "http://localhost:3000";
    const shot = async (n) => {
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.screenshot({ path: "artifacts/" + n + ".png", fullPage: true });
    };
    await p.goto(home + "/auth/login?returnTo=%2Faccount%2Fprofile");
    await p.locator("#mobile").fill("09121112345");
    await p.locator(".gl-submit").click();
    await p.locator("#otp").fill(await p.locator(".gl-demo bdi").innerText());
    await p.locator(".gl-submit").click();
    const root = p.locator(".gp"),
      edit = root.getByText("ویرایش اطلاعات", { exact: true }),
      save = root.getByText("ذخیره تغییرات", { exact: true });
    await edit.click();
    const field = (n) => root.locator("[name=" + n + "]");
    await field("displayName").fill("سحر رحیمی");
    await field("firstName").fill("سحر");
    await field("lastName").fill("رحیمی");
    await field("birth").fill("۱۳۷۲۰۵۱۰");
    await field("gender").selectOption("female");
    await field("email").fill("travel@example.test");
    await field("preferences").fill("اقامتگاه جنگلی با چشم‌انداز کوهستان");
    if ((await root.locator("select[name=province] option").count()) > 1) {
      await field("province").selectOption({ index: 1 });
      await field("city").selectOption({ index: 1 });
    }
    const icon = await p.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 120;
      const g = canvas.getContext("2d");
      g.fillStyle = "#006954";
      g.fillRect(0, 0, 120, 120);
      g.fillStyle = "white";
      g.font = "bold 44px sans-serif";
      g.textAlign = "center";
      g.fillText("س ر", 60, 74);
      return canvas.toDataURL().split(",")[1];
    });
    await root
      .locator("input[type=file]")
      .setInputFiles({ name: "portrait.png", mimeType: "image/png", buffer: Buffer.from(icon, "base64") });
    await root.locator(".gp-photo canvas").waitFor();
    await shot("guest-profile-edit");
    await save.click();
    await root.locator(".gp-success").waitFor();
    await p.reload();
    await root.getByText("travel@example.test").waitFor();
    assert((await root.innerText()).includes("۱۳۷۲/۰۵/۱۰"));
    assert(!(await root.innerText()).includes("09121112345"));
    await shot("guest-profile");
    await p.setViewportSize({ width: 390, height: 844 });
    await shot("guest-profile-mobile");
    await edit.click();
    await root.getByText("حذف عکس").click();
    await field("birth").fill("۱۴۰۰۱۲۳۰");
    await save.click();
    await root.getByRole("alert").waitFor();
    await field("birth").fill("");
    await save.click();
    await root.locator(".gp-success").waitFor();
    assert.equal(await root.locator("canvas").count(), 0);
    assert.deepEqual(errors, []);
    console.log("PASS guest profile browser");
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
