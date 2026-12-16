// Run from API after building. The server and SQLite file are isolated from the working database.
import { randomUUID, createHash } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
export async function isolated(suite) {
  const cwd = mkdtempSync(join(tmpdir(), "jaman-stays-"));
  const sql = process.argv.includes("--localdb");
  const credentials = new Map();
  const accounts = {};
  const connection = sql
    ? "Server=(localdb)\\MSSQLLocalDB;Database=JamanCheck_" +
      randomUUID().replaceAll("-", "") +
      ";Integrated Security=True;TrustServerCertificate=True"
    : "unused";
  if (sql) {
    console.log("Using isolated database", connection.split(";")[1]);
    ["admin", "host", "host2", "guest", "guest2", "operator"].forEach((id, i) => {
      const secret = randomUUID();
      credentials.set(id, secret);
      const prefix = "Accounts__" + i + "__";
      accounts[prefix + "Id"] = id;
      accounts[prefix + "Name"] = id;
      accounts[prefix + "Role"] = id === "operator" ? "admin" : id.replace("2", "");
      accounts[prefix + "KeyHash"] = createHash("sha256").update(secret).digest("hex");
    });
    execFileSync(
      "dotnet",
      [
        "ef",
        "database",
        "update",
        "--no-build",
        "--project",
        "src/Jaman.Infrastructure",
        "--startup-project",
        "src/Jaman.Api",
        "--connection",
        connection,
        "--",
        "--environment",
        "Development",
      ],
      { stdio: "inherit", windowsHide: true },
    );
  }
  const server = spawn("dotnet", [resolve("src/Jaman.Api/bin/Debug/net10.0/Jaman.Api.dll")], {
    cwd,
    windowsHide: true,
    env: {
      ...process.env,
      ASPNETCORE_URLS: "http://127.0.0.1:0",
      ASPNETCORE_ENVIRONMENT: "Development",
      ...accounts,
      Management__SuperAdmins__0: "admin",
      Management__HostModerators__0: "admin",
      Management__AccountModerators__0: "admin",
      Management__AdminModerators__0: "admin",
      LocalDemo: sql ? "false" : "true",
      Logging__EventLog__LogLevel__Default: "None",
      Booking__ResponseMinutes: "1",
      ConnectionStrings__Jaman: connection,
    },
  });
  server.stderr.pipe(process.stderr);
  try {
    const url = await new Promise((ok, fail) => {
      const timer = setTimeout(() => fail(Error("Startup timeout")), 30000);
      server.once("exit", () => {
        clearTimeout(timer);
        fail(Error("Server closed"));
      });
      server.stdout.on("data", (chunk) => {
        const address = String(chunk).match(/Now listening on: (http:\/\/127.0.0.1:\d+)/);
        if (address) {
          clearTimeout(timer);
          ok(address[1] + "/api/v1/");
        }
      });
    });
    async function call(
      key,
      path,
      body,
      expected = 200,
      method = body ? "POST" : "GET",
      idempotencyKey = randomUUID(),
    ) {
      const r = await fetch(url + path, {
        method,
        headers: {
          "Idempotency-Key": idempotencyKey,
          Authorization: "Bearer " + (credentials.get(key) ?? key),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      const text = await r.text();
      if (expected === null && ![200, 409].includes(r.status))
        console.error(path, r.status, text.slice(0, 430));
      if (expected === null) return r.status;
      assert.equal(r.status, expected, path + " " + text.slice(0, 200));
      return text ? JSON.parse(text) : null;
    }
    await suite({ call, cwd, sql, url, credentials, connection });
  } finally {
    server.kill();
  }
}
