// Erzeugt js/fa-all.js: alle Icons aus Font Awesome Free (Solid) mit englischen und deutschen Suchbegriffen.
// Aufruf: npm pack @fortawesome/fontawesome-free@<Version>, entpacken, dann
//   node tools/build-icons.js <Pfad zum entpackten Ordner "package">
// Deutsche Begriffe stehen in tools/fa-de.json ({ "icon-name": "wort wort" }); neue Icons ohne Eintrag sind nur englisch findbar.
const fs = require("fs"), path = require("path");
const pkg = process.argv[2];
if (!pkg) { console.error("Pfad zum Font-Awesome-Paket fehlt"); process.exit(1); }
const meta = JSON.parse(fs.readFileSync(path.join(pkg, "metadata", "icon-families.json"), "utf8"));
const version = JSON.parse(fs.readFileSync(path.join(pkg, "package.json"), "utf8")).version;
const de = JSON.parse(fs.readFileSync(path.join(__dirname, "fa-de.json"), "utf8"));
const rows = [];
for (const [name, v] of Object.entries(meta)) {
  const s = v.svgs?.classic?.solid;
  if (!s || typeof s.path !== "string") continue;
  const en = [name.replace(/-/g, " "), v.label, ...(v.search?.terms || [])].join(" ").toLowerCase().replace(/[^a-z0-9 ]/g, " ");
  const words = [...new Set(`${de[name] || ""} ${en}`.toLowerCase().split(/\s+/).filter(Boolean))].join(" ");
  rows.push(`${JSON.stringify(name)}:[${s.width},${s.height},${JSON.stringify(s.path)},${JSON.stringify(words)}]`);
}
fs.writeFileSync(path.join(__dirname, "..", "js", "fa-all.js"),
`// Alle Icons aus Font Awesome Free ${version} (Solid), erzeugt von tools/build-icons.js: nicht von Hand ändern.
// Font Awesome Free von Fonticons, Inc. (https://fontawesome.com), Icons unter CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
// Je Icon: [Breite, Höhe, SVG-Pfad, Suchbegriffe deutsch und englisch]. Wird erst nach dem Start nachgeladen (icons.js).
export const FA_ALL = {
${rows.join(",\n")}
};
`);
console.log(rows.length + " Icons");
