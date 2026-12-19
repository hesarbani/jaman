const assert = require("node:assert/strict");
const { settings, forBundle } = require("../../Mobile/public-config.cjs");
const input = {
  JAMAN_API_ORIGIN: "https://api.bundle-check.example.edu",
  JAMAN_MOBILE_ISSUER: "https://signin.bundle-check.example.edu/tenant",
  JAMAN_MOBILE_ADMIN_CLIENT_ID: "admin-fixture",
  JAMAN_MOBILE_ADMIN_SCOPES: "openid profile",
  JAMAN_MOBILE_GUEST_CLIENT_ID: "should-not-appear",
  JAMAN_ANDROID_STORE_PASSWORD: "not-public",
};
assert.deepEqual(settings("admin", input), {
  api: input.JAMAN_API_ORIGIN,
  issuer: input.JAMAN_MOBILE_ISSUER,
  client: "admin-fixture",
  scopes: ["openid", "profile"],
});
assert.throws(() => settings("host", input));
for (const bad of [
  "",
  "http://api.example.edu",
  "https://127.0.0.1",
  "https://localhost",
  "https://demo.invalid",
  "https://a:b@domain.edu",
  "https://api.example.edu/path",
  "https://api.example.edu?token=x",
])
  assert.throws(() => settings("admin", { ...input, JAMAN_API_ORIGIN: bad }));
assert.throws(() => settings("admin", { ...input, JAMAN_MOBILE_ADMIN_SCOPES: "profile" }));
assert.throws(() => settings("admin", { ...input, JAMAN_MOBILE_ISSUER: "https://api.example.edu/#x" }));
for (const role of ["admin", "host", "guest"]) {
  assert.deepEqual(settings(role, {}), {
    api: "https://api.jaman.ir:1725",
    issuer: "",
    client: "",
    scopes: [],
  });
  assert.throws(() => settings(role, { JAMAN_MOBILE_ADMIN_CLIENT_ID: "partial" }));
}
delete process.env.JAMAN_API_ORIGIN;
for (const os of ["ios", "android"]) {
  const cmd = [
    "node",
    "cli",
    "bundle",
    "--platform",
    os,
    "--dev",
    "false",
    "--bundle-output",
    "native/main.jsbundle",
  ];
  assert.equal(require(forBundle("admin", cmd)).api, "https://api.jaman.ir:1725");
  process.env.JAMAN_API_ORIGIN = "http://192.168.100.100:1725";
  assert.throws(() => forBundle("admin", cmd), /JAMAN_API_ORIGIN/);
  process.env.JAMAN_BUNDLE_CHECK = "1";
  assert.throws(() => forBundle("admin", cmd), /JAMAN_API_ORIGIN/);
  delete process.env.JAMAN_API_ORIGIN;
}
console.log("PASS mobile deployment, per-role settings, invalid endpoints, native build checks");

const { portals } = require("../../tools/web-release.cjs");
assert.deepEqual(
  portals({}).map((x) => x.role),
  ["admin", "host", "guest"],
);
assert.throws(() => portals({ JAMAN_WEB_ADMIN_CLIENT_ID: "partial" }));
const portalsInput = {
  JAMAN_API_ORIGIN: input.JAMAN_API_ORIGIN,
  NEXT_PUBLIC_OIDC_AUTHORITY: input.JAMAN_MOBILE_ISSUER,
};
for (const role of ["ADMIN", "HOST", "GUEST"]) {
  const prefix = "JAMAN_WEB_" + role;
  portalsInput[prefix + "_ORIGIN"] = "https://" + role.toLowerCase() + ".bundle-check.example.edu";
  portalsInput[prefix + "_CLIENT_ID"] = role;
  portalsInput[prefix + "_SCOPES"] = "openid profile";
}
assert.equal(portals(portalsInput)[2].values.NEXT_PUBLIC_OIDC_CLIENT_ID, "GUEST");
assert.throws(() =>
  portals({ ...portalsInput, JAMAN_WEB_ADMIN_ORIGIN: portalsInput.JAMAN_WEB_GUEST_ORIGIN }),
);
assert.throws(() => portals({ ...portalsInput, JAMAN_WEB_GUEST_SCOPES: "" }));
console.log("PASS portal settings and separate origins");
