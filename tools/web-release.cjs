const { packagePortal } = require("./iis-web.cjs");
const { endpoint } = require("../Mobile/public-config.cjs");
const defaults = require("../Web/portal-origins.json");

function portals(env = process.env) {
  const api = env.JAMAN_API_ORIGIN ?? defaults.api;
  const secure = env.JAMAN_SECURE_API_ORIGIN ?? (api.startsWith("https://") ? api : undefined);
  if (api !== defaults.api && api.startsWith("http://")) {
    const url = new URL(api);
    if (url.origin !== api) throw Error("Invalid JAMAN_API_ORIGIN");
    url.protocol = "https:";
    endpoint("JAMAN_API_ORIGIN", url.origin, true);
  } else if (api !== defaults.api) endpoint("JAMAN_API_ORIGIN", api, true);
  if (secure !== undefined && secure !== defaults.api) endpoint("JAMAN_SECURE_API_ORIGIN", secure, true);
  const oidc = !!env.NEXT_PUBLIC_OIDC_AUTHORITY || Object.keys(env).some(k => /^JAMAN_WEB_(ADMIN|HOST|GUEST)_(CLIENT_ID|SCOPES)$/.test(k));
  const issuer = oidc ? endpoint("NEXT_PUBLIC_OIDC_AUTHORITY", env.NEXT_PUBLIC_OIDC_AUTHORITY, false) : undefined;
  const apps = ["admin", "host", "guest"].map((role) => {
    const prefix = "JAMAN_WEB_" + role.toUpperCase();
    const origin = endpoint(prefix + "_ORIGIN", env[prefix + "_ORIGIN"] ?? defaults[role], true);
    if (!oidc) return {role, values: {
      JAMAN_API_ORIGIN: api, ...(secure && {JAMAN_SECURE_API_ORIGIN: secure}),
      JAMAN_PORTAL_ORIGIN: origin,
    }};
    const client = env[prefix + "_CLIENT_ID"];
    const scope = env[prefix + "_SCOPES"]?.trim();
    if (!client || !/^[a-zA-Z0-9._:@-]{1,256}$/.test(client)) throw Error("Invalid " + prefix + "_CLIENT_ID");
    if (!scope?.split(/\s+/).includes("openid")) throw Error("Invalid " + prefix + "_SCOPES");
    return {
      role,
      values: {
        JAMAN_API_ORIGIN: api,
        ...(secure && {JAMAN_SECURE_API_ORIGIN: secure}),
        JAMAN_PORTAL_ORIGIN: origin,
        NEXT_PUBLIC_OIDC_AUTHORITY: issuer,
        NEXT_PUBLIC_OIDC_CLIENT_ID: client,
        NEXT_PUBLIC_OIDC_SCOPE: scope,
      },
    };
  });
  for (const key of oidc ? ["JAMAN_PORTAL_ORIGIN", "NEXT_PUBLIC_OIDC_CLIENT_ID"] : ["JAMAN_PORTAL_ORIGIN"])
    if (new Set(apps.map((app) => app.values[key])).size !== apps.length)
      throw Error("Expected distinct " + key);
  return apps;
}
module.exports = { portals };
if (require.main === module) {
  const apps = portals();
  console.log("Validated three portal configurations");
  if (process.argv.includes("--build")) {
    for (const { role, values } of apps) {
      packagePortal(role, undefined, {
        env: { ...process.env, ...values, NEXT_PUBLIC_JAMAN_API: "" },
      });
    }
  }
}
