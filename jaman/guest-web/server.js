"use strict";

process.env.NODE_ENV = "production";
process.env.HOSTNAME = "127.0.0.1";
process.env.PORT = process.env.HTTP_PLATFORM_PORT ?? process.env.PORT ?? "3000";
if (!/^\d{1,5}$/.test(process.env.PORT) || +process.env.PORT < 1 || +process.env.PORT > 65535)
  throw new Error("Invalid PORT for guest-web");

const path = require("node:path");
const fs = require("node:fs");
const root = fs.existsSync(path.join(__dirname, "next.config.ts"))
  ? path.resolve(__dirname, "../../artifacts/iis-web/guest-web")
  : __dirname;
for (const file of ["next-standalone.cjs", ".next/BUILD_ID", "node_modules/next/package.json"]) {
  if (!fs.existsSync(path.join(root, file)))
    throw new Error("Missing " + file + ". Run npm run build --workspace=guest-web and copy all of artifacts/iis-web/guest-web to an empty site folder.");
}
require(path.join(root, "next-standalone.cjs"));
