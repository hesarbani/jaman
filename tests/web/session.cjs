// Exercise the real Next.js route handler with a fake upstream, without sending credentials.
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path"),
  ts = require("typescript");
const { NextRequest } = require("next/server");
const origin = "https://guest.example.test";
const api = "https://api.example.test";
const file = path.resolve(__dirname, "../../Web/server.ts");
const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const exportsObject = {};
const load = require("node:module").createRequire(file);
let localAddress = "192.168.100.100";
new Function("require", "exports", js)(name => name === "node:os"
  ? {networkInterfaces: () => ({ethernet:[{address:localAddress}]})}
  : load(name), exportsObject);
const handle = exportsObject.portalApi("guest");
const call = (path, method = "GET", extra = {}, body) =>
  handle(
    new NextRequest(origin + "/internal/" + path, {
      method,
      headers: { origin, "sec-fetch-site": "same-origin", ...extra },
      body,
    }),
  );
(async () => {
  process.env.NODE_ENV = "production";
  delete process.env.JAMAN_PORTAL_ORIGIN;
  delete process.env.JAMAN_API_ORIGIN;
  delete process.env.JAMAN_SECURE_API_ORIGIN;
  for (const [role, site] of Object.entries({admin:"admin.jaman.ir",host:"host.jaman.ir",guest:"jaman.ir"})) {
    let upstream;
    global.fetch = async (url,options) => {
      upstream = {url,headers:options.headers};
      return Response.json({me:{role}});
    };
    const response = await exportsObject.portalApi(role)(new NextRequest("https://"+site+"/internal/session", {
      method:"POST", headers:{origin:"https://"+site,"sec-fetch-site":"same-origin",authorization:"Bearer mock-token"}
    }));
    assert.equal(upstream.url, "http://192.168.100.100:1725/api/v1/workspace");
    assert.equal(upstream.headers.get("authorization"),"Bearer mock-token");
    assert.equal(response.status,204);
  }
  localAddress = "192.168.100.101";
  global.fetch = async () => { throw Error("Unexpected request"); };
  assert.equal((await call("session","POST",{origin:"https://jaman.ir",authorization:"Bearer mock-token"})).status,503);
  console.log("PASS three portal API defaults and same-machine restriction");
  process.env.JAMAN_API_ORIGIN = "http://api.jaman.ir:1725";
  process.env.JAMAN_PORTAL_ORIGIN = origin;
  for (const role of ["admin", "host", "guest"]) {
    const handler = exportsObject.portalApi(role);
    const headers = {origin,"sec-fetch-site":"same-origin",cookie:"__Host-jaman-"+role+"=mock-token","x-jaman-device":"device"};
    let seen;
    global.fetch = async (url, options) => {
      seen = {url, headers:options.headers};
      return Response.json({me:{role}});
    };
    for (const path of ["mode","content?slot=home"]) {
      assert.equal((await handler(new NextRequest(origin+"/internal/api/v1/"+path,{headers}))).status,200);
      assert.equal(seen.url,"http://api.jaman.ir:1725/api/v1/"+path);
      for (const key of ["authorization","cookie","x-jaman-device"]) assert.equal(seen.headers.has(key),false);
    }
    seen = null;
    const workspace = () => handler(new NextRequest(origin+"/internal/api/v1/workspace",{headers}));
    assert.equal((await workspace()).status,503);
    assert.equal(seen,null);
    process.env.JAMAN_SECURE_API_ORIGIN = "https://api.jaman.ir";
    assert.equal((await workspace()).status,200);
    assert.equal(seen.url,"https://api.jaman.ir/api/v1/workspace");
    assert.equal(seen.headers.get("authorization"),"Bearer mock-token");
    delete process.env.JAMAN_SECURE_API_ORIGIN;
  }
  console.log("PASS mixed HTTP public and HTTPS authenticated API for all portals");
  process.env.JAMAN_PORTAL_ORIGIN = origin;
  process.env.JAMAN_API_ORIGIN = api;
  delete process.env.JAMAN_OIDC_AUTHORITY;
  assert.equal((await call("identity")).status,503);
  process.env.JAMAN_OIDC_AUTHORITY="https://issuer.example.test";
  process.env.JAMAN_OIDC_CLIENT_ID="portal";
  process.env.JAMAN_OIDC_SCOPE="openid profile";
  assert.deepEqual(await (await call("identity")).json(),{authority:"https://issuer.example.test",client_id:"portal",scope:"openid profile"});
  for(const key of ["admin","operator","host","guest","host2","guest2","owner-demo-123"])
    assert.equal((await call("session","POST",{authorization:"Bearer "+key})).status,401);
  let upstreamRole = "host",
    hits = 0;
  let loggedOut = false;
  global.fetch = async (url, options) => {
    hits++;
    assert(url.startsWith(api + "/api/v1/"));
    assert.equal(options.headers.get("authorization"), url === api + "/api/v1/content" ? null : "Bearer mock-token");
    if (url.endsWith("/auth/logout") && options.method === "POST") {
      loggedOut = true;
      return new Response(null, { status: 204 });
    }
    if(url.endsWith("/auth/host-register")&&options.method==="POST")return Response.json({me:{role:"host"}});
    if (options.method === "POST") {
      assert.equal(options.headers.get("idempotency-key"), "test-booking");
      return Response.json("booking-id");
    }
    return Response.json({ me: { role: upstreamRole } });
  };
  assert.equal((await call("api/v1/workspace")).status, 401);
  const auth = { authorization: "Bearer mock-token" };
  assert.equal((await call("session", "POST", { ...auth, origin: api })).status, 403);
  assert.equal((await call("session", "POST", { ...auth, "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal(hits, 0);
  assert.equal((await call("session", "POST", auth)).status, 403);
  upstreamRole = "guest";
  const signIn = await call("session", "POST", auth);
  assert.equal(signIn.status, 204);
  const setCookie = signIn.headers.get("set-cookie");
  for (const part of [/__Host-jaman-guest=/, /Secure/, /HttpOnly/, /SameSite=strict/i, /Path=\//])
    assert.match(setCookie, part);
  const cookie = setCookie.split(";")[0];
  const read = await call("api/v1/workspace", "GET", { cookie });
  assert.equal(read.status, 200);
  assert.match(read.headers.get("cache-control"), /no-store/);
  assert.equal((await call("api/v1/dev/drafts", "GET", { cookie })).status, 404);
  assert.equal((await call("api/v1/admin/users/guest", "GET", { cookie })).status, 404);
  const ownerHandler = exportsObject.portalApi("host");
  const ownerSession = await ownerHandler(new NextRequest(origin+"/internal/session?register=host",{
    method:"POST",headers:{origin,"sec-fetch-site":"same-origin",...auth}
  }));
  assert.equal(ownerSession.status,204);
  const ownerCookie=ownerSession.headers.get("set-cookie").split(";")[0];
  const submitOwner = (length,route="verification")=>ownerHandler(new NextRequest(origin+"/internal/api/v1/host/"+route,{
    method:"PUT",headers:{origin,"sec-fetch-site":"same-origin",cookie:ownerCookie,"content-length":String(length)},body:"{}"
  }));
  const guestEvidence=(length)=>call("api/v1/guest/verification","PUT",{cookie,"content-length":String(length)},"{}");
  assert.equal((await guestEvidence(1600300)).status,200);
  assert.equal((await guestEvidence(1650001)).status,413);
  assert.equal((await call("api/v1/guest/verification","POST",{cookie,"content-length":"2"},"{}")).status,404);
  assert.equal((await submitOwner(1600300)).status,200);
  assert.equal((await submitOwner(1650001)).status,413);
  assert.equal((await submitOwner(1600300,"ownership")).status,200);
  assert.equal((await submitOwner(1650001,"ownership")).status,413);
  assert.equal((await submitOwner(3500000,"listings")).status,200);
  assert.equal((await submitOwner(3550001,"listings")).status,413);
  assert.equal((await submitOwner(2100,"house-rules")).status,200);
  assert.equal((await submitOwner(65537,"house-rules")).status,413);
  const adminHandler = exportsObject.portalApi("admin");
  const adminRead = await adminHandler(
    new NextRequest(origin + "/internal/api/v1/admin/users/guest?page=2", {
      headers: { "sec-fetch-site": "same-origin", cookie: "__Host-jaman-admin=mock-token" },
    }),
  );
  assert.equal(adminRead.status, 200);
  assert.equal((await call("api/v1/admin/hosts", "GET", { cookie })).status, 404);
  assert.equal((await call("api/v1/admin/accounts", "GET", { cookie })).status, 404);
  const adminStatus = (method, path = "hosts/host/status") =>
    adminHandler(
      new NextRequest(origin + "/internal/api/v1/" + (path === "host/payouts" ? path : "admin/" + path), {
        method,
        headers: {
          origin,
          "sec-fetch-site": "same-origin",
          cookie: "__Host-jaman-admin=mock-token",
          "content-length": "2",
        },
        body: method === "PUT" ? "{}" : undefined,
      }),
    );
  assert.equal((await adminStatus("GET", "host/payouts")).status, 404);
  assert.equal((await adminStatus("GET")).status, 404);
  assert.equal((await adminStatus("PUT")).status, 200);
  for (const route of ["users/guest/history", "accounts", "users/guest/status"]) {
    const status = route.endsWith("status");
    assert.equal((await adminStatus("GET", route)).status, status ? 404 : 200);
    assert.equal((await adminStatus("PUT", route)).status, status ? 200 : 404);
  }
  assert.equal((await adminStatus("GET", "roles")).status, 200);
  assert.equal((await adminStatus("PUT", "roles")).status, 200);
  assert.equal((await call("api/v1/admin/roles", "GET", { cookie })).status, 404);
  const write = await call(
    "api/v1/bookings",
    "POST",
    { cookie, "content-length": "2", "idempotency-key": "test-booking" },
    "{}",
  );
  assert.equal(await write.json(), "booking-id");
  for (const method of ["GET", "PUT", "POST"]) {
    for (const route of [
      "financial-reports",
      "commissions/preview",
      "payouts/00000000-0000-0000-0000-000000000000",
      "refunds/00000000-0000-0000-0000-000000000000",
      "reconciliation/00000000-0000-0000-0000-000000000000",
      "wallets",
      "wallets/requests",
      "wallets/00000000-0000-0000-0000-000000000000",
      "payments",
      "payments/00000000-0000-0000-0000-000000000000",
    ])
      assert.equal((await adminStatus(method, route)).status, method === "GET" ? 200 : 404);
    for (const route of [
      "financial-reports/export",
      "commissions/export",
      "payouts/export",
      "refunds/export",
      "reconciliation/export",
      "reconciliation/preview",
      "wallets/change",
      "wallets/export",
      "payments/review",
      "payments/export",
    ])
      assert.equal((await adminStatus(method, route)).status, method === "PUT" ? 200 : 404);
    assert.equal((await adminStatus(method, "reconciliation")).status, method === "POST" ? 404 : 200);
    assert.equal((await call("api/v1/host/campaigns",method,{cookie})).status,404);
    assert.equal((await call("api/v1/bookings/quote",method,{cookie,"content-length":"2"},method==="PUT"?"{}":undefined)).status,method==="PUT"?200:404);
    assert.equal((await adminStatus(method, "verification")).status,method==="POST"?404:200);
    assert.equal((await call("api/v1/admin/verification",method,{cookie})).status,404);
    assert.equal((await call("api/v1/host/verification",method,{cookie})).status,404);
    assert.equal((await call("api/v1/host/profile",method,{cookie})).status,404);
    assert.equal((await adminStatus(method, "ownership")).status,method==="POST"?404:200);
    assert.equal((await call("api/v1/admin/ownership",method,{cookie})).status,404);
    assert.equal((await call("api/v1/host/ownership",method,{cookie})).status,404);
    assert.equal((await call("api/v1/host/listings",method,{cookie})).status,404);
    assert.equal((await call("api/v1/listing-photo",method,{cookie})).status,method==="GET"?200:404);
    assert.equal((await call("api/v1/host/house-rules",method,{cookie})).status,404);
    assert.equal((await call("api/v1/guest/profile",method,{cookie,"content-length":"2"},method==="PUT"?"{}":undefined)).status,method==="POST"?404:200);
    assert.equal((await ownerHandler(new NextRequest(origin+"/internal/api/v1/guest/profile",{
      method,headers:{origin,"sec-fetch-site":"same-origin",cookie:ownerCookie}
    }))).status,404);
    const ownerProfile = await ownerHandler(new NextRequest(origin+"/internal/api/v1/host/profile",{
      method,headers:{origin,"sec-fetch-site":"same-origin",cookie:ownerCookie,"content-length":"2"},
      body:method==="PUT"?"{}":undefined
    }));
    assert.equal(ownerProfile.status,method==="POST"?404:200);
    assert.equal((await adminStatus(method, "ai")).status,method==="POST"?404:200);
    assert.equal((await call("api/v1/admin/ai",method,{cookie})).status,404);
    assert.equal((await adminStatus(method, "backup")).status,method==="POST"?404:200);
    assert.equal((await call("api/v1/admin/backup",method,{cookie})).status,404);
    assert.equal((await adminStatus(method, "monitoring")).status,method==="POST"?404:200);
    assert.equal((await call("api/v1/admin/monitoring",method,{cookie})).status,404);
    assert.equal((await adminStatus(method, "integrations")).status,method==="POST"?404:200);
    assert.equal((await call("api/v1/admin/integrations",method,{cookie})).status,404);
    assert.equal((await adminStatus(method, "notifications")).status,method==="POST"?404:200);
    assert.equal((await call("api/v1/admin/notifications",method,{cookie})).status,404);
    assert.equal((await call("api/v1/notifications",method,{cookie,"content-length":"2"},method==="PUT"?"{}":undefined)).status,method==="POST"?404:200);
    assert.equal((await adminStatus(method, "content")).status, method === "POST" ? 404 : 200);
    assert.equal((await call("api/v1/admin/content",method,{cookie})).status,404);
    assert.equal((await call("api/v1/content",method,{cookie})).status,method==="GET"?200:404);
    assert.equal((await adminStatus(method, "disputes")).status, method === "POST" ? 404 : 200);
    assert.equal((await call("api/v1/admin/disputes",method,{cookie})).status,404);
    assert.equal((await call("api/v1/disputes",method,{cookie,"content-length":"2"},method==="PUT"?"{}":undefined)).status,method==="POST"?404:200);
    assert.equal((await adminStatus(method, "campaigns")).status, method === "POST" ? 404 : 200);
    assert.equal((await adminStatus(method, "reviews")).status, method === "POST" ? 404 : 200);
    assert.equal((await adminStatus(method, "amenities")).status, method === "POST" ? 404 : 200);
    assert.equal((await adminStatus(method, "locations")).status, method === "POST" ? 404 : 200);
    assert.equal((await adminStatus(method, "refunds")).status, method === "POST" ? 404 : 200);
    assert.equal((await adminStatus(method, "payouts")).status, method === "POST" ? 404 : 200);
    assert.equal((await adminStatus(method, "commissions")).status, method === "POST" ? 404 : 200);
    assert.equal((await adminStatus(method, "activity")).status, method === "GET" ? 200 : 404);
    assert.equal((await adminStatus(method, "activity/export")).status, method === "PUT" ? 200 : 404);
  }
  assert.equal((await adminStatus("GET", "sessions")).status, 200);
  assert.equal((await adminStatus("PUT", "sessions/revoke")).status, 200);
  assert.equal((await adminStatus("GET", "sessions/revoke")).status, 404);
  assert.equal((await call("api/v1/admin/sessions", "GET", { cookie })).status, 404);
  for (const method of ["GET", "PUT"]) {
    assert.equal((await adminStatus(method, "fraud")).status, 200);
    assert.equal((await call("api/v1/admin/reviews", method, {cookie})).status,404);
    assert.equal((await call("api/v1/reviews", method, {cookie,"content-length":"2"},method==="PUT"?"{}":undefined)).status,200);
    assert.equal((await call("api/v1/admin/fraud", method, { cookie })).status, 404);
    assert.equal(
      (
        await call(
          "api/v1/appeals",
          method,
          { cookie, "content-length": "2" },
          method === "PUT" ? "{}" : undefined,
        )
      ).status,
      200,
    );
  }
  assert.equal((await adminStatus("PUT", "fraud/00000000-0000-0000-0000-000000000000")).status, 404);
  const signOut = await call("session", "DELETE", { cookie });
  assert(loggedOut);
  assert.match(signOut.headers.get("set-cookie"), /Max-Age=0/);
  const guestToken = "jguest_"+"B".repeat(64);
  global.fetch = async (url,options)=>{
    assert.equal(options.headers.get("authorization"),null);
    assert.equal(options.method,"POST");
    return Response.json(url.endsWith("/verify")?{token:guestToken,expiresUtc:new Date(Date.now()+86400000).toISOString()}:{challenge:"demo",expiresIn:120,retryAfter:60});
  };
  const otp = (action,headers={})=>call("api/v1/auth/otp/"+action,"POST",{"content-length":"2",cookie,...headers},"{}");
  assert.equal((await otp("request")).status,200);
  assert.equal((await otp("request",{origin:"https://other.example.test"})).status,403);
  const otpAuth = await otp("verify");
  assert.equal(otpAuth.status,204);
  assert.equal(await otpAuth.text(),"");
  for (const flag of ["HttpOnly","Secure","SameSite=strict","Max-Age=43200","__Host-jaman-guest="+guestToken])
    assert(otpAuth.headers.get("set-cookie").toLowerCase().includes(flag.toLowerCase()));
  global.fetch=async()=>Response.json({token:guestToken,expiresUtc:new Date(0).toISOString()});
  assert.equal((await otp("verify")).status,502);
  global.fetch=async()=>Response.json({demoCode:"000000"});
  assert.equal((await otp("request")).status,503);
  for (const role of ["host","admin"]) {
    const handler = exportsObject.portalApi(role);
    const verify = () => handler(new NextRequest(origin+"/internal/api/v1/auth/otp/verify", {
      method:"POST", headers:{origin,"sec-fetch-site":"same-origin","content-length":"2"}, body:"{}"
    }));
    let token = guestToken;
    global.fetch = async url => {
      assert(url.endsWith("/auth/otp/"+role+"/verify"));
      return Response.json({token,expiresUtc:new Date(Date.now()+3600000).toISOString()});
    };
    assert.equal((await verify()).status,502);
    token = "j"+role+"_account."+"C".repeat(64);
    const session = await verify();
    assert.equal(session.status,204);
    assert(session.headers.get("set-cookie").includes("__Host-jaman-"+role+"="+token));
    assert.equal(await session.text(),"");
  }
  for (const role of ["host","admin","guest"]) {
    const handler = exportsObject.portalApi(role);
    global.fetch = async url => {
      assert(url.endsWith("/auth/otp/host/signup/request"));
      return Response.json({challenge:"signup",expiresIn:120,retryAfter:60});
    };
    const result = await handler(new NextRequest(origin+"/internal/api/v1/auth/otp/signup/request", {
      method:"POST", headers:{origin,"sec-fetch-site":"same-origin","content-length":"2"}, body:"{}"
    }));
    assert.equal(result.status,role === "host" ? 200 : 404);
  }
  console.log("PASS portal session, cookie flags, origin, role, restricted paths, idempotency, logout");
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
