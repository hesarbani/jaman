const sharp = require("sharp");
const fs = require("node:fs");
(async () => {
  for (const [role, color, name] of [
    ["admin", "#063d3c", "JamanAdmin"],
    ["host", "#00644e", "JamanHost"],
    ["guest", "#008379", "JamanGuest"],
  ]) {
    const dir = "Mobile/" + role;
    const asset = dir + "/ios/" + name + "/Images.xcassets/AppIcon.appiconset/";
    const catalog = JSON.parse(fs.readFileSync(asset + "Contents.json", "utf8"));
    const icon = async (size, round, file) => {
      const svg =
        '<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg"><rect width="1024" height="1024" rx="' +
        (round ? 512 : 0) +
        '" fill="' +
        color +
        '"/><circle cx="693" cy="301" r="66" fill="#ffbf52"/><path d="M167 653L413 280L579 519L671 422L857 682H659L416 433L258 684H166Z" fill="#fff"/><path d="M320 734Q500 628 740 782Q497 725 320 795Z" fill="#83e3bc"/></svg>';
      const image = sharp(Buffer.from(svg)).resize(size, size);
      await (round ? image : image.removeAlpha()).png().toFile(file);
    };
    for (const v of catalog.images) {
      const n = parseInt(v.size) * parseInt(v.scale);
      v.filename = "Jaman-" + n + ".png";
      await icon(n, false, asset + v.filename);
    }
    fs.writeFileSync(asset + "Contents.json", JSON.stringify(catalog, null, 2) + "\n");
    for (const [density, n] of Object.entries({ mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 })) {
      const out = dir + "/android/app/src/main/res/mipmap-" + density + "/ic_launcher";
      await icon(n, false, out + ".png");
      await icon(n, true, out + "_round.png");
    }
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
