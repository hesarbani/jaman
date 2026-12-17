const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
const output = path.join(root, "artifacts", "iis-web");

function packagePortal(role, destination = output, { build = true, env = process.env } = {}) {
  if (!["admin", "host", "guest"].includes(role)) throw Error("Unknown portal");
  const name = role + "-web";
  const cwd = path.join(root, "jaman", name);
  const next = path.join(cwd, ".next");
  if (build) {
    execFileSync(process.execPath, [require.resolve("next/dist/bin/next", { paths: [cwd] }), "build", "--webpack"], {
      cwd, stdio: "inherit", windowsHide: true,
      env: { ...env, JAMAN_STANDALONE: "1", NEXT_PUBLIC_JAMAN_FIXTURES: "0", NODE_ENV: "production" },
    });
  }
  const standalone = path.join(next, "standalone");
  const buildId = dir => fs.readFileSync(path.join(dir, "BUILD_ID"), "utf8");
  if (buildId(next) !== buildId(path.join(standalone, "jaman", name, ".next")))
    throw Error("Stale standalone build: " + name);
  fs.mkdirSync(destination, { recursive: true });
  const target = path.join(destination, name);
  const staging = fs.mkdtempSync(path.join(destination, "." + name + "-"));
  const app = path.join(standalone, "jaman", name);
  const copy = (from, to) => fs.cpSync(from, to, {
    recursive: true, dereference: true, filter: f => !/^\.env(?:\.|$)/i.test(path.basename(f)),
  });
  // Keep the generated Next entry beside .next, with its own __dirname at the IIS root.
  for (const entry of fs.readdirSync(standalone)) {
    if (entry !== "jaman" && entry !== "package.json")
      copy(path.join(standalone, entry), path.join(staging, entry));
  }
  copy(app, staging);
  fs.renameSync(path.join(staging, "server.js"), path.join(staging, "next-standalone.cjs"));
  copy(path.join(next, "static"), path.join(staging, ".next", "static"));
  if (fs.existsSync(path.join(cwd, "public"))) copy(path.join(cwd, "public"), path.join(staging, "public"));
  for (const file of ["web.config", "server.js"])
    fs.copyFileSync(path.join(cwd, file), path.join(staging, file));
  for (const file of ["node_modules/next/package.json", ".next/BUILD_ID", "next-standalone.cjs"])
    fs.accessSync(path.join(staging, file));
  if (fs.existsSync(target)) {
    if (destination !== output || fs.lstatSync(target).isSymbolicLink() ||
        !(fs.existsSync(path.join(target, "jaman", name, ".next", "BUILD_ID")) ||
          (fs.existsSync(path.join(target, "next-standalone.cjs")) && fs.existsSync(path.join(target, ".next", "BUILD_ID")))))
      throw Error("Unexpected output directory: " + target);
    // Replace generated output as a whole so removed chunks never survive a rebuild.
    const previous = staging + "-previous";
    fs.renameSync(target, previous);
    try { fs.renameSync(staging, target); }
    catch (error) { fs.renameSync(previous, target); throw error; }
    fs.rmSync(previous, { recursive: true });
  } else fs.renameSync(staging, target);
  console.log("IIS portal ready:", target);
}

module.exports = { packagePortal };
if (require.main === module) packagePortal(process.argv[2]);
