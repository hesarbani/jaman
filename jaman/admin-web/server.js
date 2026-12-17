"use strict";

const http = require("node:http");
const path = require("node:path");
const fs = require("node:fs");
process.env.NODE_ENV = "production";
process.chdir(__dirname);

const endpoint = process.env.PORT || "3002";
const pipe = /^\\\\\.\\pipe\\.+$/i.test(endpoint);
if (!pipe && (!/^\d{1,5}$/.test(endpoint) || +endpoint < 1 || +endpoint > 65535))
  throw new Error("Expected an iisnode named pipe or a TCP port");
if (!fs.existsSync(path.join(__dirname, ".next", "BUILD_ID")))
  throw new Error("Missing .next/BUILD_ID. Copy the full IIS build directory.");

async function start() {
  const app = require("next")({ dev: false, dir: __dirname, hostname: "127.0.0.1",
    port: pipe ? 3002 : Number(endpoint) });
  await app.prepare();
  const server = http.createServer(app.getRequestHandler());
  // iisnode passes a Windows named pipe in PORT. Never open a public TCP listener.
  if (pipe) server.listen(endpoint);
  else server.listen(Number(endpoint), "127.0.0.1");
}
start().catch(error => {
  console.error(error);
  process.exit(1);
});
