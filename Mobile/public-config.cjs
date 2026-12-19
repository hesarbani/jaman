const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

function endpoint(name, value, originOnly) {
  function invalid() {
    throw Error("Invalid public HTTPS setting: " + name);
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    invalid();
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !url.hostname.includes(".") ||
    /(^|\.)(localhost|invalid|test|local|example|example\.com|example\.org|example\.net)$/.test(
      url.hostname,
    ) ||
    /^[\d.]+$/.test(url.hostname) ||
    value !== (originOnly ? url.origin : url.href.replace(/\/$/, ""))
  )
    invalid();
  return value;
}
function settings(role, env = process.env) {
  if (!["admin", "host", "guest"].includes(role)) throw Error("Unknown mobile role");
  const api = endpoint("JAMAN_API_ORIGIN", env.JAMAN_API_ORIGIN ?? "https://api.jaman.ir:1725", true);
  // Jaman's shared OTP API does not require public OIDC clients.
  if (!Object.keys(env).some(k => /^JAMAN_MOBILE_(ISSUER|(ADMIN|HOST|GUEST)_(CLIENT_ID|SCOPES))$/.test(k)))
    return { api, issuer: "", client: "", scopes: [] };
  const issuer = endpoint("JAMAN_MOBILE_ISSUER", env.JAMAN_MOBILE_ISSUER, false);
  const prefix = "JAMAN_MOBILE_" + role.toUpperCase();
  const client = env[prefix + "_CLIENT_ID"];
  const scopes = (env[prefix + "_SCOPES"] || "").trim().split(/\s+/);
  if (!client || !/^[a-zA-Z0-9._:@-]{1,256}$/.test(client)) throw Error("Invalid " + prefix + "_CLIENT_ID");
  if (!scopes.includes("openid") || !scopes.every((s) => /^[\x21\x23-\x5b\x5d-\x7e]+$/.test(s)))
    throw Error("Invalid " + prefix + "_SCOPES");
  if (role === "host" && !scopes.includes("phone")) throw Error("Host registration requires phone scope");
  return { api, issuer, client, scopes };
}
function forBundle(projectRoot, args = process.argv) {
  const role = path.basename(projectRoot);
  if (
    !args.includes("bundle") ||
    args.includes("--dev=true") ||
    (args.includes("--dev") && args[args.indexOf("--dev") + 1] === "true")
  )
    return;
  const output = args[args.indexOf("--bundle-output") + 1];
  if (
    process.env.JAMAN_BUNDLE_CHECK === "1" &&
    ["android", "ios"].some(
      (os) => path.resolve(output) === path.resolve(__dirname, "../artifacts", role + "-" + os + ".bundle"),
    )
  )
    return;
  const json = JSON.stringify(settings(role));
  const hash = crypto.createHash("sha256").update(json).digest("hex");
  const file = path.join(__dirname, "common", ".generated", hash + ".json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== json) fs.writeFileSync(file, json);
  return file;
}
module.exports = { endpoint, settings, forBundle };
if (require.main === module) {
  const apps = ["admin", "host", "guest"].map((role) => settings(role));
  if (apps.some(app => app.client) && new Set(apps.map((app) => app.client)).size !== 3)
    throw Error("Use a separate public client ID for each app");
  console.log("Mobile public configuration validated for three apps");
}
