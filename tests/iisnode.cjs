const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const http = require("node:http");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");

function request(socketPath, route) {
  return new Promise((resolve, reject) => {
    const req = http.get({socketPath, path: route, agent:false,
      headers: {host: "portal.invalid", "sec-fetch-site":"same-origin"}}, res => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", chunk => text += chunk);
      res.on("end", () => resolve({status:res.statusCode,text}));
      res.on("error", reject);
    });
    req.on("error",reject);
    req.setTimeout(8000, () => req.destroy(new Error("Pipe request timed out")));
  });
}

async function check(role) {
  const pipe = "\\\\.\\pipe\\jaman-test-" + randomUUID();
  const cwd = path.resolve(process.argv[2] || "artifacts/iis-web", role+"-web");
  const child = spawn(process.execPath, ["server.js"], {cwd, stdio:"inherit", windowsHide:true,
    env:{...process.env,PORT:pipe, NODE_PATH:"", JAMAN_PORTAL_ORIGIN:"https://portal.invalid",
      JAMAN_API_ORIGIN:"https://127.0.0.1:1", JAMAN_OIDC_AUTHORITY:"https://issuer.invalid",
      JAMAN_OIDC_CLIENT_ID:role+"-pipe"}});
  try {
    let identity;
    for(let i=0;i<100;i++){
      if (child.exitCode !== null) throw Error(role+" failed to start");
      try { identity = await request(pipe, "/internal/identity"); break; }
      catch (e) { if (!["ENOENT","EBUSY","ECONNREFUSED"].includes(e.code)) throw e; }
      await delay(200);
    }
    assert.equal(identity?.status,200,role);
    assert.equal(JSON.parse(identity.text).client_id,role+"-pipe");
    const page = await request(pipe, role==="admin"?"/admin/login":"/");
    assert.equal(page.status,200);
    const chunk = page.text.match(/src="(\/_next\/static\/[^"]+\.js)"/);
    assert(chunk);
    assert.equal((await request(pipe,chunk[1])).status,200);
    console.log("PASS iisnode pipe, identity, HTML and JS:",role);
  } finally { child.kill(); }
}

(async()=>{
  for (const role of ["guest","admin","host"]) await check(role);
})().catch(err=>{console.error(err);process.exitCode=1;});
