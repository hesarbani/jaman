// Run node tools/map-centers.mjs cities1000.txt from the repository root.
// Iran subset of https://download.geonames.org/export/dump/cities1000.zip
// GeoNames, CC BY 4.0, https://creativecommons.org/licenses/by/4.0/
import { createReadStream, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
const provinces = {
  "01": "آذربایجان غربی",
  "03": "چهارمحال و بختیاری",
  "04": "سیستان و بلوچستان",
  "05": "کهگیلویه و بویراحمد",
  "07": "فارس",
  "08": "گیلان",
  "09": "همدان",
  10: "ایلام",
  11: "هرمزگان",
  13: "کرمانشاه",
  15: "خوزستان",
  16: "کردستان",
  22: "بوشهر",
  23: "لرستان",
  25: "سمنان",
  26: "تهران",
  28: "اصفهان",
  29: "کرمان",
  32: "اردبیل",
  33: "آذربایجان شرقی",
  34: "مرکزی",
  35: "مازندران",
  36: "زنجان",
  37: "گلستان",
  38: "قزوین",
  39: "قم",
  40: "یزد",
  41: "خراسان جنوبی",
  42: "خراسان رضوی",
  43: "خراسان شمالی",
  44: "البرز",
};
const rows = [];
for await (const line of createInterface({
  input: createReadStream(process.argv[2]),
  crlfDelay: Infinity,
})) {
  const cols = line.split("\t");
  if (cols[8] !== "IR" || cols[6] !== "P" || !provinces[cols[10]]) continue;
  const names = [
    ...new Set(
      cols[3]
        .split(",")
        .map((n) =>
          n
            .replace(/ي/g, "ی")
            .replace(/ك/g, "ک")
            .replace(/[\u064b-\u065f]/g, "")
            .trim(),
        )
        .filter((n) => /^[ء-ی‌ ]+$/.test(n) && n.length >= 2),
    ),
  ];
  if (names.length)
    rows.push({
      province: provinces[cols[10]],
      names,
      lat: +cols[4],
      lng: +cols[5],
      population: +cols[14],
    });
}
const centers = rows.sort((a, b) => b.population - a.population).map(({ population, ...row }) => row);
if (centers.length < 100) throw Error("Expected an Iran city extract");
writeFileSync(
  "jaman/host-web/app/properties/map/centers.json",
  "[\n" + centers.map((row) => JSON.stringify(row)).join(",\n") + "\n]\n",
);
console.log(centers.length, "city centers");
