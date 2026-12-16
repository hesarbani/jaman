// Metro 0.83 reads both file paths and buffers with the removed image-size v1 default export.
// Keep the replacement local to Metro's asset reader. Fail on unexpected source changes.
const fs = require("node:fs");
const path = require("node:path");
let manifest;
try {
  manifest = require.resolve("metro/package.json");
} catch (e) {
  if (e.code === "MODULE_NOT_FOUND") process.exit(0);
  throw e;
}
const target = path.join(path.dirname(manifest), "src", "Assets.js");
const source = fs.readFileSync(target, "utf8");
const original = 'var _imageSize = _interopRequireDefault(require("image-size"));';
const replacement =
  'var _imageSize = {default: input => require("image-size").imageSize(typeof input === "string" ? require("node:fs").readFileSync(input) : input)};';
if (source.includes(original)) fs.writeFileSync(target, source.replace(original, replacement));
else if (!source.includes(replacement))
  throw Error("Recheck Metro image-size compatibility before upgrading");
