// Run after packaging all three IIS portals. Only loopback endpoints are used.
const { chromium } = require("playwright-core");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const http = require("node:http");
const path = require("node:path");
const assert = require("node:assert/strict");

(async () => {
  let outage = false;
  const stay = {id:"11111111-1111-4111-8111-111111111111",title:"ویلای ساحلی",city:"رامسر",
    status:"published",kind:"ویلا",description:"نزدیک دریا",capacity:4,rateIrr:12000000,version:"abc",amenityIds:[]};
  const api = http.createServer((req, res) => {
    const blog = req.url === "/api/v1/blog";
    res.setHeader("Content-Type", "application/json");
    if(req.url==="/api/v1/catalog")return res.end(JSON.stringify({today:"2027-01-01",stays:[stay],amenities:[],
      dailyRates:[{stayId:stay.id,night:"2027-01-03",rateIrr:15000000}],seasonRates:[]}));
    if(req.url.startsWith("/api/v1/catalog/stay-calendar?"))return res.end('["2027-01-02"]');
    if(req.url.startsWith("/api/v1/catalog/conditions?"))return res.end('{"state":"listing","policy":null}');
    if(req.url.startsWith("/api/v1/catalog/estimate?"))return res.end(JSON.stringify({
      grossIrr:15000000,totalIrr:15000000,discountIrr:0,guestFeeIrr:0,taxIrr:0,
      charges:[{night:"2027-01-03",rateIrr:15000000,source:"daily"}]}));
    if (blog && outage) res.statusCode = 503;
    res.end(JSON.stringify(blog ? {categories:[],rows:[]} : req.url === "/api/v1/mode"
      ? {demo:false,publicOnly:true} : []));
  });
  api.listen(0, "127.0.0.1");
  await once(api, "listening");
  let browser;
  try {
    browser = await chromium.launch({headless:true,
      executablePath:process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"});
    for (const role of ["guest", "host", "admin"]) {
      const socket = http.createServer().listen(0, "127.0.0.1");
      await once(socket, "listening");
      const port = socket.address().port;
      socket.close();
      const base = "http://127.0.0.1:" + port;
      const child = spawn(process.execPath, ["server.js"], {
        cwd:path.resolve(__dirname, "../../artifacts/iis-web", role+"-web"),
        env:{...process.env,PORT:String(port),JAMAN_API_ORIGIN:"http://127.0.0.1:"+api.address().port},
        stdio:"inherit", windowsHide:true
      });
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(9000);
        const errors = [];
        page.on("pageerror", e => errors.push(e.message));
        const mode = base + "/internal/api/v1/mode";
        for (let i=0;i<60;i++) {
          if (await fetch(mode).catch(()=>null)) break;
          await new Promise(resolve=>setTimeout(resolve,200));
        }
        assert.equal((await (await fetch(mode)).json()).publicOnly,true);
        assert.equal((await fetch(mode,{headers:{"sec-fetch-site":"cross-site"}})).status,403);
        assert.equal((await fetch(base+"/internal/api/v1/workspace")).status,403);
        await page.goto(base + (role==="admin" ? "/admin/login" : "/"));
        if (role==="guest") {
          await page.getByText(stay.title).first().waitFor();
          await page.getByText("مشاهده و رزرو").first().click();
          await page.locator('[data-date="2027-01-03"]:enabled').first().waitFor({state:"attached"});
          assert.ok(await page.locator('[data-date="2027-01-02"]').first().isDisabled());
          await page.locator('[data-date="2027-01-03"]').first().click();
          await page.locator('[data-date="2027-01-04"]').first().click();
          await page.locator("button.pd-book:visible:enabled").first().click();
          await page.waitForURL("**/auth/login?*");
          const back = new URL(new URL(page.url()).searchParams.get("returnTo"),base);
          assert.equal(back.pathname,"/checkout/"+stay.id);
          assert.equal(back.searchParams.get("arrival"),"2027-01-03");
          assert.equal(back.searchParams.get("departure"),"2027-01-04");
          assert.equal(back.searchParams.get("guests"),"1");
          await page.getByText(/ورود و ثبت رزرو هنوز فعال/).waitFor();
          await page.goto(base+"/blog");
          await page.getByText("هنوز مقاله‌ای منتشر نشده است.").waitFor();
          outage = true;
          await page.reload();
          await page.getByText("HTTP 503").waitFor();
          outage = false;
        } else {
          await page.getByText(role==="admin" ? /ورود مدیران هنوز فعال/ : /ورود و ثبت‌نام هنوز فعال/).waitFor();
        }
        assert.deepEqual(errors,[]);
        await page.close();
        console.log("PASS",role);
      } finally { child.kill(); }
    }
  } finally {
    if (browser) await browser.close();
    api.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
