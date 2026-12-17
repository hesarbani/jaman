"use strict";

process.env.NODE_ENV = "production";
process.env.HOSTNAME = "127.0.0.1";
process.env.PORT = process.env.HTTP_PLATFORM_PORT ?? process.env.PORT ?? "3002";
if (!/^\d{1,5}$/.test(process.env.PORT) || +process.env.PORT < 1 || +process.env.PORT > 65535)
  throw new Error("Invalid PORT for admin-web");

process.chdir(__dirname);
// The IIS release includes Next's generated server inside its monorepo tree.
if (require("node:fs").existsSync("jaman/admin-web/server.js")) {
  require("./jaman/admin-web/server.js");
} else {
  const cli = require.resolve("next/dist/bin/next");
  process.argv = [process.execPath, cli, "start", "-H", process.env.HOSTNAME, "-p", process.env.PORT];
  require(cli);
}
