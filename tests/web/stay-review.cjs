const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  const origin = "http://localhost:3002";
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(20000);

  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const { spawn } = require("node:child_process");
  const { mkdtempSync } = require("node:fs");
  const { resolve, join } = require("node:path");
  const cwd = mkdtempSync(join(require("node:os").tmpdir(), "jaman-review-"));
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

    const title="ویلای آزمایشی بررسی انتشار";
    const created=await fetch(url+"/api/v1/stays",{
      method:"POST",headers:{Authorization:"Bearer host","Content-Type":"application/json"},
      body:JSON.stringify({title,city:"رامسر",kind:"ویلا",description:"اقامتگاه آزمایشی برای بررسی",capacity:3,picture:0,rateIrr:100000})
    });
    assert(created.ok,"create stay "+created.status);
    const id=await created.json();
    const workspace=async role=>(await (await fetch(url+"/api/v1/workspace",{headers:{Authorization:"Bearer "+role}})).json()).stays.find(x=>x.id===id);
    assert.equal((await workspace("admin")).status,"pending");
    await p.addInitScript(()=>sessionStorage.setItem("demo-admin","admin"));
    await p.goto(origin+"/properties");
    await p.locator(".lf input[type=search]").fill(title);
    await p.locator("button.line").filter({hasText:title}).click();
    await p.getByPlaceholder("دلیل تصمیم").fill("تأیید آزمایشی در پایگاه مستقل");
    const result=p.waitForResponse(r=>r.url().endsWith("/stays/"+id+"/review")&&r.request().method()==="POST");
    await p.getByRole("button",{name:"تأیید و انتشار"}).click();
    assert((await result).ok());
    await p.waitForURL(origin+"/properties?reviewed="+id);
    const notice=p.locator('[role="status"]').filter({hasText:title});
    await notice.waitFor();
    assert.match(await notice.innerText(),/فعال/);
    assert.equal((await workspace("guest")).status,"published");
    await p.reload();
    await notice.waitFor();
    assert.equal(await p.locator("nextjs-portal").getByText("Build Error").count(),0);
    await p.goto(origin+"/admin/finance/reports");
    await p.getByRole("heading",{name:"گزارش مالی جامان"}).waitFor();
    assert.deepEqual(errors,[]);
    console.log("PASS approval, redirect, published status, guest visibility, reload and independent finance route");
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
