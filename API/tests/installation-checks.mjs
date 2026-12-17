import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {resolve} from "node:path";
import {once} from "node:events";

const cwd = resolve(process.argv[2] ?? "src/Jaman.Api/bin/Release/net10.0");
const env = {
  PATH: process.env.PATH, DOTNET_ROOT: process.env.DOTNET_ROOT,
  SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, HOME: process.env.HOME,
  ASPNETCORE_ENVIRONMENT: "Production", ASPNETCORE_URLS: "http://127.0.0.1:0",
  ConnectionStrings__Jaman: "Server=tcp:127.0.0.1,1;Database=Jaman;Integrated Security=True;Encrypt=True"
};
const noLocalSql = process.argv.includes("--no-local-sql");
const publicOnly = process.argv.includes("--public-only");
if (publicOnly) env.JamanLocalPublic = "true";
if (noLocalSql) delete env.ConnectionStrings__Jaman;
const child = spawn("dotnet", ["Jaman.Api.dll"], {cwd, env, windowsHide:true});
const exited = once(child, "exit");
const timeout = setTimeout(() => child.kill(), 25000);
try {
  child.stderr.pipe(process.stderr);
  let log = "";
  const url = await Promise.race([
    new Promise(resolve => child.stdout.on("data", data => {
      log += data;
      const match = log.match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) resolve(match[1]);
    })),
    exited.then(() => { throw new Error("Startup failed: " + log); })
  ]);
  const live = await fetch(url + "/api/v1/health/live");
  assert.equal(live.status, 200);
  assert.deepEqual(await live.json(), {status:"live", mode:publicOnly ? "public_only" : "setup_required"});
  if (publicOnly) {
    assert.equal((await (await fetch(url + "/")).json()).status, "public_only");
    assert.deepEqual(await (await fetch(url + "/api/v1/mode")).json(), {demo:false, publicOnly:true});
  } else {
    for (const path of ["/","/api/v1/mode"]) assert.equal((await fetch(url + path)).status, 503);
  }
  for (const path of ["/api/v1/health/ready", "/api/v1/workspace", "/api/v1/admin/blog", "/api/v1/content?slot=home"]) {
    assert.equal((await fetch(url + path)).status, 503);
  }
  assert.equal((await fetch(url + "/api/v1/bookings", {method:"POST"})).status, 503);
  const database = await fetch(url + "/api/v1/health/database");
  assert.equal(database.status, 503);
  assert.equal((await database.json()).status, "database_unavailable");
  const local = await fetch(url + "/api/v1/health/database-local");
  if (noLocalSql && process.platform === "win32") {
    assert.equal(local.status, 503);
    assert.equal((await local.json()).status, "database_unavailable");
  } else {
    // A TCP target must never enable the installation-only local probe.
    assert.equal(local.status, 404);
  }
  console.log("PASS: restricted mode, no readiness or business operations", {publicOnly});
} finally {
  clearTimeout(timeout);
  child.kill();
  await exited;
}
