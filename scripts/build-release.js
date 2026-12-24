"use strict";
// Copies the files the plugin needs at runtime into one folder per edition under dist/
// and checks the manifest, so UXP Developer Tool can package each folder as a .ccx.
// Usage: node scripts/build-release.js [public|personal|marketplace|all] [distDir]

const fs = require("fs");
const path = require("path");

// Everything else in the repo (tests, docs, package.json, .git) stays out of the package.
const RUNTIME = ["manifest.json", "index.html", "index.js", "styles.css", "src", "cutout", "icons"];

// ---------------------------------------------------------------------------------------
// ADOBE MARKETPLACE PLUGIN ID: fill this in before building the marketplace edition.
// The Developer Distribution portal (https://developer.adobe.com/distribute) issues it
// when you create the listing ("Listing Overview" page, or the starter package's
// manifest). Paste it exactly as shown there. Until it is set, `npm run release` skips
// the marketplace edition and `npm run release -- marketplace` stops with an error.
const MARKETPLACE_PLUGIN_ID = "";
// ---------------------------------------------------------------------------------------

// public:   what gets shared. Uses the manifest id as is. omitSources and omitModels
//           list provider and cutout model keys to leave out of an edition.
// personal: everything on, with its own id and name so it can be installed next to the
//           public build.
// marketplace: the public edition under the portal-issued id from MARKETPLACE_PLUGIN_ID,
//           for submitting to the Adobe Creative Cloud Marketplace. Same features as public.
const EDITIONS = {
  public: { dir: "image-finder", idSuffix: "", nameSuffix: "", omitSources: [], omitModels: [] },
  personal: { dir: "image-finder-personal", idSuffix: ".personal", nameSuffix: " Personal", omitSources: [], omitModels: [] },
  marketplace: { dir: "image-finder-marketplace", id: MARKETPLACE_PLUGIN_ID, idSuffix: "", nameSuffix: "", omitSources: [], omitModels: [] }
};

// Problems with an edition's fixed id (only the marketplace edition has one).
function checkEditionId(ed, manifest) {
  if (!("id" in ed)) return [];
  const id = ed.id;
  const where = "MARKETPLACE_PLUGIN_ID in scripts/build-release.js";
  if (typeof id !== "string" || !id.trim()) return ["marketplace plugin id is not set: paste the id from developer.adobe.com/distribute into " + where];
  if (/\s/.test(id)) return ["marketplace plugin id \"" + id + "\" contains spaces: copy it exactly from the portal"];
  if (id === manifest.id || id === manifest.id + ".personal") return ["marketplace plugin id must be the portal-issued id, not the GitHub release id " + id];
  if (/^local\./.test(id)) return ["marketplace plugin id \"" + id + "\" is a development placeholder"];
  return [];
}

// Returns a list of problems; an empty list means the manifest is ready to package.
function checkManifest(manifest, root) {
  const errors = [];
  const id = manifest.id;
  if (typeof id !== "string" || !id) errors.push("manifest id is missing");
  else if (/^local\./.test(id)) errors.push("manifest id \"" + id + "\" is a development placeholder");
  if (!/^\d+\.\d+\.\d+$/.test(String(manifest.version || ""))) errors.push("manifest version must be major.minor.patch");
  if (manifest.manifestVersion !== 5) errors.push("manifestVersion must be 5");
  const host = manifest.host;
  if (!host || Array.isArray(host)) errors.push("host must be a single object for a release (an array is development only)");
  else {
    if (host.app !== "premierepro") errors.push("host.app must be premierepro");
    if (!/^\d+\.\d+\.\d+$/.test(String(host.minVersion || ""))) errors.push("host.minVersion must be x.y.z");
  }
  if (!manifest.main || !fs.existsSync(path.join(root, manifest.main))) errors.push("main file not found: " + manifest.main);

  const iconSets = [{ where: "icons", list: manifest.icons }];
  (manifest.entrypoints || []).forEach((e) => iconSets.push({ where: "entrypoint " + e.id + " icons", list: e.icons }));
  iconSets.forEach((set) => {
    if (!Array.isArray(set.list) || !set.list.length) { errors.push(set.where + " missing"); return; }
    set.list.forEach((icon) => {
      iconFiles(icon).forEach((f) => {
        if (!fs.existsSync(path.join(root, f))) errors.push(set.where + ": file not found: " + f);
      });
    });
  });
  return errors;
}

// UXP looks up "name.png" with scale [1, 2] as name.png / name@1x.png and name@2x.png,
// so ship all of them.
function iconFiles(icon) {
  const p = icon.path || "";
  const ext = path.extname(p);
  const base = p.slice(0, p.length - ext.length);
  const files = [p];
  (icon.scale || [1]).forEach((s) => files.push(base + "@" + s + "x" + ext));
  return files;
}

// Relative files referenced from the shipped code that must exist in the package.
function referencedFiles(root) {
  const refs = [];
  const add = (from, rel) => refs.push(path.normalize(path.join(path.dirname(from), rel)));
  ["index.html", "cutout/index.html"].forEach((f) => {
    const text = fs.readFileSync(path.join(root, f), "utf8");
    const re = /(?:src|href)="([^"]+)"/g;
    let m;
    while ((m = re.exec(text))) if (!/^[a-z]+:/i.test(m[1]) && m[1][0] !== "#") add(f, m[1]);
  });
  const js = fs.readFileSync(path.join(root, "index.js"), "utf8");
  const re = /require\("(\.[^"]+)"\)/g;
  let m;
  while ((m = re.exec(js))) add("index.js", m[1]);
  return refs;
}

function copy(src, dest) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    fs.readdirSync(src).forEach((name) => {
      if (name === ".DS_Store") return;
      copy(path.join(src, name), path.join(dest, name));
    });
  } else {
    fs.copyFileSync(src, dest);
  }
}

// The manifest for an edition: id and names get the edition suffix.
function editionManifest(manifest, ed) {
  const m = JSON.parse(JSON.stringify(manifest));
  m.id = ("id" in ed) ? ed.id : manifest.id + ed.idSuffix;
  m.name = manifest.name + ed.nameSuffix;
  (m.entrypoints || []).forEach((e) => {
    if (e.label && typeof e.label.default === "string") e.label.default += ed.nameSuffix;
  });
  return m;
}

// src/edition.js for an edition. The support URL comes from the repo's copy.
function editionSource(ed, supportUrl, name) {
  return "\"use strict\";\n// Generated by scripts/build-release.js for the " + name + " edition.\n" +
    "module.exports = " + JSON.stringify({ name: name, omitSources: ed.omitSources, omitModels: ed.omitModels, supportUrl: supportUrl || "" }, null, 2) + ";\n";
}

function readEdition(root) {
  const file = path.join(root, "src", "edition.js");
  delete require.cache[require.resolve(file)];
  return require(file);
}

function build(root, outDir, editionName) {
  const name = editionName || "public";
  const ed = EDITIONS[name];
  if (!ed) return { ok: false, errors: ["unknown edition: " + name] };
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  const errors = checkManifest(manifest, root).concat(checkEditionId(ed, manifest));
  const pkgPath = path.join(root, "package.json");
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    if (pkg.version !== manifest.version) errors.push("package.json version " + pkg.version + " does not match manifest version " + manifest.version);
  }
  if (errors.length) return { ok: false, errors };

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  RUNTIME.forEach((f) => copy(path.join(root, f), path.join(outDir, f)));
  const out = editionManifest(manifest, ed);
  fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(out, null, 2) + "\n");
  const supportUrl = readEdition(root).supportUrl;
  fs.writeFileSync(path.join(outDir, "src", "edition.js"), editionSource(ed, supportUrl, name));

  const missing = referencedFiles(outDir).filter((f) => !fs.existsSync(path.join(outDir, f)));
  if (missing.length) return { ok: false, errors: missing.map((f) => "referenced file not in package: " + f) };
  const warnings = supportUrl ? [] : ["no Ko-fi link: supportUrl in src/edition.js is empty"];
  return { ok: true, errors: [], warnings: warnings, id: out.id, version: out.version, outDir };
}

module.exports = { RUNTIME, EDITIONS, checkManifest, checkEditionId, iconFiles, referencedFiles, editionManifest, build };

if (require.main === module) {
  const root = path.resolve(__dirname, "..");
  const which = process.argv[2] || "all";
  const names = which === "all" ? Object.keys(EDITIONS) : [which];
  const distDir = path.resolve(process.argv[3] || path.join(root, "dist"));
  let failed = false;
  names.forEach((name) => {
    const ed = EDITIONS[name];
    // "all" builds the marketplace edition only once its portal id is filled in.
    if (which === "all" && ed && "id" in ed && !String(ed.id || "").trim()) {
      console.warn("Skipped " + name + ": set MARKETPLACE_PLUGIN_ID in scripts/build-release.js (id from developer.adobe.com/distribute)");
      return;
    }
    const result = ed ? build(root, path.join(distDir, ed.dir), name) : { ok: false, errors: ["unknown edition: " + name + " (use public, personal, marketplace or all)"] };
    if (!result.ok) {
      failed = true;
      console.error("Release build failed (" + name + "):");
      result.errors.forEach((e) => console.error("  " + e));
      return;
    }
    result.warnings.forEach((w) => console.warn("Warning (" + name + "): " + w));
    console.log("Built " + name + ": " + result.id + " " + result.version + " in " + path.relative(process.cwd(), result.outDir));
  });
  if (failed) process.exit(1);
  console.log("Next: in UXP Developer Tool add each dist folder's manifest.json, then ••• > Package.");
}
