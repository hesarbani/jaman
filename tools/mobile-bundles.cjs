const { spawnSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const root = path.resolve(__dirname, "..");
const release = process.argv.includes("--release");
if (release)
  require("node:child_process").execFileSync(
    process.execPath,
    [path.join(root, "Mobile/public-config.cjs")],
    { stdio: "inherit" },
  );
const out = path.join(root, "artifacts", release ? "mobile-release" : "");
fs.mkdirSync(out, { recursive: true });
for (const role of ["admin", "host", "guest"]) {
  const cwd = path.join(root, "Mobile", role);
  for (const os of ["android", "ios"]) {
    console.log("Bundling", role, os);
    const result = spawnSync(
      process.execPath,
      [
        path.join(root, "node_modules/react-native/cli.js"),
        "bundle",
        "--entry-file",
        "index.ts",
        "--dev",
        "false",
        "--max-workers",
        "2",
        "--platform",
        os,
        "--bundle-output",
        path.join(out, role + "-" + os + ".bundle"),
        "--assets-dest",
        path.join(out, role + "-res-" + os),
      ],
      { cwd, stdio: "inherit", env: { ...process.env, JAMAN_BUNDLE_CHECK: release ? "0" : "1" } },
    );
    if (result.error) throw result.error;
    if (release && result.status === 0) {
      const file = fs.readFileSync(path.join(out, role + "-" + os + ".bundle"), "utf8");
      const config = require("../Mobile/public-config.cjs").settings(role);
      for (const field of ["api", "issuer", "client"])
        if (config[field] && !file.includes(config[field])) throw Error("Missing " + field + " in " + role + " " + os);
    }
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
}
