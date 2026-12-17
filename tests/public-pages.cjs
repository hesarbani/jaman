const assert = require("node:assert/strict");
const path = require("node:path");
const {spawn}=require("node:child_process");
const {chromium}=require("playwright-core");
const {setTimeout:delay}=require("node:timers/promises");
const dir=path.resolve(process.argv[2]);
async function check(browser,role,port,routes){
  const origin="http://127.0.0.1:"+port;
  const name=role+"-web";
  const cwd=path.join(dir,name);
  const env={...process.env,NODE_ENV:"production",PORT:String(port),HOSTNAME:"127.0.0.1",JAMAN_API_ORIGIN:"https://127.0.0.1:1",JAMAN_PORTAL_ORIGIN:"https://"+role+".invalid",JAMAN_OIDC_AUTHORITY:"https://issuer.invalid",JAMAN_OIDC_CLIENT_ID:role+"-only"};
  const server=spawn(process.execPath,["server.js"],{cwd,env,windowsHide:true,stdio:"inherit"});
  try{
    for(let i=0;i<60;i++){
      if(server.exitCode!==null)throw Error("Server failed to start "+role);
      if(await fetch(origin+"/internal/identity",{headers:{"sec-fetch-site":"same-origin"}}).then(r=>r.ok).catch(()=>false))break;
      await delay(250);
    }
    const identity=await fetch(origin+"/internal/identity",{headers:{"sec-fetch-site":"same-origin"}});
    assert.equal((await identity.json()).client_id,role+"-only");
    const page=await browser.newPage();
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.addInitScript(()=>{sessionStorage.setItem("demo-admin","admin"); sessionStorage.setItem("demo-host","host");sessionStorage.setItem("demo-guest","guest")});
    for(const [route,selector] of routes){
      const res=await page.goto(origin+route,{waitUntil:"networkidle"});
      assert.equal(res.status(),200);
      await page.locator(selector).first().waitFor({timeout:8000});
      const body=await page.locator("body").innerText();
      if (role === "admin" && route === "/admin/login") {
        assert.match(body, /HTTPS/);
        assert.doesNotMatch(body, /اتصال اینترنت را بررسی کنید/);
      }
      assert.doesNotMatch(body,/آزمایشی|محیط نمایشی|کد نمونه|کلید ورود|operator|ورود سریع/);
      assert.equal(await page.locator('input[value="admin"], input[value="guest"], input[value="host"]').count(),0);
      assert.deepEqual(errors,[]);
      console.log("PASS",role,route);
    }
    await page.close();
  }finally{server.kill()}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.EDGE_PATH||"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",headless:true});
  try{
    await check(browser,"admin",39102,[["/admin/login","form button[type=submit]"]]);
    await check(browser,"host",39101,[["/",".login"],["/host/register",".host-signup"]]);
    await check(browser,"guest",39100,[["/",".login"],["/auth/login",".gl"]]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
