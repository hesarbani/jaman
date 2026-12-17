// Run after packaging all three IIS portals. Only loopback endpoints are used.
const { chromium } = require("playwright-core");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const http = require("node:http");
const path = require("node:path");
const assert = require("node:assert/strict");

(async () => {
  let outage = false;
  const api = http.createServer((req, res) => {
    const blog = req.url === "/api/v1/blog";
    res.setHeader("Content-Type", "application/json");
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
          await page.getByText("هنوز مقاله‌ای منتشر نشده است.").waitFor();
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
