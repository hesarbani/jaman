const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
const output = path.join(root, "artifacts", "iis-web");

// Copy installed runtime dependencies from the workspace. Keep nested npm versions
// at their original relative paths instead of flattening them into one version.
function copyRuntime(cwd, staging) {
  const seen = new Set();
  function include(name, from, optional = false) {
    const paths = require("node:module").createRequire(path.join(from, "package.json")).resolve.paths(name);
    const dir = paths.map(p => path.join(p, name)).find(p =>
      p.startsWith(root + path.sep) && fs.existsSync(path.join(p, "package.json")));
    if (!dir) {
      if (optional) return;
      throw Error("Run npm ci at the repository root. Missing " + name);
    }
    if (seen.has(dir)) return;
    seen.add(dir);
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    const relative = path.relative(dir.startsWith(cwd + path.sep) ? cwd : root, dir);
    const target = path.join(staging, relative);
    if (!relative.startsWith("node_modules" + path.sep) || fs.existsSync(path.join(target,"package.json")))
      throw Error("Unexpected dependency layout for " + name);
    fs.cpSync(dir, target, {
      recursive: true, dereference: true,
      filter: f => path.basename(f) !== "node_modules" && !/(\.map|\.d\.ts)$|^\.env($|\.)/i.test(path.basename(f))
    });
    for (const dep of Object.keys(manifest.dependencies || {})) include(dep, dir);
    for (const dep of Object.keys(manifest.optionalDependencies || {})) {
      // The native Next compiler is used only while building.
      if (!dep.startsWith("@next/swc-")) include(dep, dir, true);
    }
  }
  for (const name of ["next", "react", "react-dom"]) include(name, cwd);

  // Include any external files traced by the built pages (e.g. server packages).
  const next = path.join(cwd, ".next");
  const server = path.join(next, "server");
  const traces = fs.readdirSync(server, { recursive: true }).filter(f => f.endsWith(".nft.json"));
  for (const trace of traces) {
    const file = path.join(server, trace);
    for (const entry of JSON.parse(fs.readFileSync(file, "utf8")).files) {
      const source = path.resolve(path.dirname(file), entry);
      const relative = path.relative(source.startsWith(cwd + path.sep) ? cwd : root, source);
      if (!relative.startsWith("node_modules" + path.sep) || !fs.existsSync(source)) continue;
      const target = path.join(staging, relative);
      if (fs.existsSync(target) || !fs.statSync(source).isFile()) continue;
      fs.mkdirSync(path.dirname(target), {recursive:true});
      fs.copyFileSync(source, target);
    }
  }
}

function packagePortal(role, destination = output, { build = true, env = process.env } = {}) {
  if (!["admin", "host", "guest"].includes(role)) throw Error("Unknown portal");
  const name = role + "-web";
  const cwd = path.join(root, "jaman", name);
  const next = path.join(cwd, ".next");
  if (build) {
    execFileSync(process.execPath, [require.resolve("next/dist/bin/next", { paths: [cwd] }), "build", "--webpack"], {
      cwd, stdio: "inherit", windowsHide: true,
      env: { ...env, NEXT_PUBLIC_JAMAN_FIXTURES: "0", NODE_ENV: "production" },
    });
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(next, "required-server-files.json"), "utf8"));
  if (manifest.config.output === "standalone") throw Error("Rebuild " + name + " without standalone mode");
  fs.mkdirSync(destination, { recursive: true });
  const target = path.join(destination, name);
  const staging = fs.mkdtempSync(path.join(destination, "." + name + "-"));
  const app = path.join(staging, ".next");
  for (const entry of fs.readdirSync(next)) {
    if (["cache","dev","diagnostics","types","trace","trace-build","standalone"].includes(entry)) continue;
    fs.cpSync(path.join(next, entry), path.join(app, entry), {recursive:true});
  }
  if (fs.existsSync(path.join(cwd, "public")))
    fs.cpSync(path.join(cwd, "public"), path.join(staging, "public"), {recursive:true});
  copyRuntime(cwd, staging);
  for (const file of ["web.config", "server.js", "package.json"])
    fs.copyFileSync(path.join(cwd, file), path.join(staging, file));
  for (const file of ["node_modules/next/package.json", ".next/BUILD_ID", "node_modules/next/dist/server/next.js"])
    fs.accessSync(path.join(staging, file));
  if (fs.existsSync(target)) {
    if (destination !== output || fs.lstatSync(target).isSymbolicLink() ||
        !(fs.existsSync(path.join(target, "jaman", name, ".next", "BUILD_ID")) ||
          (fs.existsSync(path.join(target, "server.js")) && fs.existsSync(path.join(target, ".next", "BUILD_ID")))))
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
