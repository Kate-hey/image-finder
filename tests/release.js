"use strict";
// Release build: manifest checks and the contents of the dist folder.

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const rel = require("../scripts/build-release.js");

const root = path.resolve(__dirname, "..");
let passed = 0;
const queue = [];
function test(name, fn) { queue.push({ name, fn }); }
async function run() {
  for (const t of queue) {
    try { await t.fn(); passed++; } catch (e) { console.error("FAIL " + t.name + "\n  " + e.message); process.exitCode = 1; }
  }
  console.log("release: " + passed + " passed");
}

const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

test("repo manifest passes the release checks", () => {
  assert.deepStrictEqual(rel.checkManifest(manifest, root), []);
});

test("placeholder id, host array and bad version are reported", () => {
  const bad = JSON.parse(JSON.stringify(manifest));
  bad.id = "local.imagefinder.panel";
  bad.host = [bad.host];
  bad.version = "1.0";
  const errors = rel.checkManifest(bad, root).join("\n");
  assert.ok(/placeholder/.test(errors), errors);
  assert.ok(/single object/.test(errors), errors);
  assert.ok(/major\.minor\.patch/.test(errors), errors);
});

test("missing icon files are reported", () => {
  const bad = JSON.parse(JSON.stringify(manifest));
  bad.icons[0].path = "icons/nope.png";
  const errors = rel.checkManifest(bad, root);
  assert.ok(errors.some((e) => /icons\/nope@2x\.png/.test(e)), errors.join("\n"));
});

test("iconFiles lists base and per-scale names", () => {
  assert.deepStrictEqual(rel.iconFiles({ path: "icons/a.png", scale: [1, 2] }), ["icons/a.png", "icons/a@1x.png", "icons/a@2x.png"]);
});

test("package.json and manifest versions match", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.strictEqual(pkg.version, manifest.version);
});

test("build copies runtime files only", () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "if-release-"));
  try {
    const result = rel.build(root, out);
    assert.ok(result.ok, result.errors.join("\n"));
    const top = fs.readdirSync(out).sort();
    assert.deepStrictEqual(top, rel.RUNTIME.slice().sort());
    ["index.js", "src/providers.js", "src/storage.js", "src/premiere.js", "src/util.js", "src/cutout.js", "cutout/index.html", "cutout/cutout.js", "icons/plugin-dark@2x.png"].forEach((f) => {
      assert.ok(fs.existsSync(path.join(out, f)), "missing " + f);
    });
    ["tests", "package.json", "CLAUDE.md", "README.md", "scripts"].forEach((f) => {
      assert.ok(!fs.existsSync(path.join(out, f)), "should not ship " + f);
    });
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8")), manifest);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

function buildEdition(name) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "if-" + name + "-"));
  const result = rel.build(root, out, name);
  assert.ok(result.ok, result.errors.join("\n"));
  const ed = require(path.join(out, "src", "edition.js"));
  const m = JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8"));
  fs.rmSync(out, { recursive: true, force: true });
  return { ed, m };
}

test("public edition offers every source and model", () => {
  const { ed, m } = buildEdition("public");
  assert.strictEqual(ed.name, "public");
  const providers = require("../src/providers.js");
  const keys = providers.select(ed.omitSources).map((p) => p.key);
  assert.deepStrictEqual(keys, ["all", "commons", "openverse", "archive", "brave"]);
  const models = require("../src/cutout.js").MODELS.filter((x) => ed.omitModels.indexOf(x.key) === -1).map((x) => x.key);
  assert.deepStrictEqual(models, ["birefnet"]);
  assert.strictEqual(m.id, manifest.id);
});

test("an omitted source is left out of the All search", async () => {
  const providers = require("../src/providers.js");
  const list = providers.select(["brave"]);
  const all = list[0];
  // makeAll only queries the sources it was built with; check by name on a stub search.
  const called = [];
  list.slice(1).forEach((p) => { p._origSearch = p.search; p.search = async () => { called.push(p.key); return { items: [], next: null }; }; });
  return all.search("x", null).then(() => {
    list.slice(1).forEach((p) => { p.search = p._origSearch; delete p._origSearch; });
    assert.ok(called.indexOf("brave") === -1 && called.indexOf("commons") !== -1, called.join(","));
  });
});

test("personal edition keeps everything under its own id", () => {
  const { ed, m } = buildEdition("personal");
  assert.deepStrictEqual(ed.omitSources, []);
  assert.deepStrictEqual(ed.omitModels, []);
  assert.strictEqual(m.id, manifest.id + ".personal");
  assert.strictEqual(m.name, "Image Finder Personal");
  assert.strictEqual(m.entrypoints[0].label.default, "Image Finder Personal");
});

// Runs fn with the marketplace edition's id set to `id`, then restores it.
function withMarketplaceId(id, fn) {
  const ed = rel.EDITIONS.marketplace;
  const saved = ed.id;
  ed.id = id;
  try { return fn(); } finally { ed.id = saved; }
}

test("marketplace build refuses an unset id and writes nothing", () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "if-mkt-")), "dist");
  withMarketplaceId("", () => {
    const result = rel.build(root, out, "marketplace");
    assert.strictEqual(result.ok, false);
    assert.ok(/MARKETPLACE_PLUGIN_ID/.test(result.errors.join("\n")), result.errors.join("\n"));
    assert.ok(!fs.existsSync(out));
  });
});

test("marketplace id must not reuse the GitHub ids or contain spaces", () => {
  const ed = rel.EDITIONS.marketplace;
  [manifest.id, manifest.id + ".personal", "ab 12", "local.x", "   "].forEach((id) => {
    const errors = rel.checkEditionId(Object.assign({}, ed, { id: id }), manifest);
    assert.strictEqual(errors.length, 1, id + ": " + errors.join("; "));
  });
  assert.deepStrictEqual(rel.checkEditionId(Object.assign({}, ed, { id: "1a2b3c4d" }), manifest), []);
  assert.deepStrictEqual(rel.checkEditionId(rel.EDITIONS.public, manifest), []);
});

test("marketplace edition is the public feature set under the portal id", () => {
  withMarketplaceId("1a2b3c4d", () => {
    const { ed, m } = buildEdition("marketplace");
    const pub = buildEdition("public");
    assert.strictEqual(ed.name, "marketplace");
    assert.deepStrictEqual(ed.omitSources, pub.ed.omitSources);
    assert.deepStrictEqual(ed.omitModels, pub.ed.omitModels);
    assert.deepStrictEqual(ed.supportUrl, pub.ed.supportUrl);
    assert.strictEqual(m.id, "1a2b3c4d");
    assert.strictEqual(m.name, manifest.name);
    assert.strictEqual(m.entrypoints[0].label.default, manifest.entrypoints[0].label.default);
    assert.deepStrictEqual(Object.assign({}, m, { id: manifest.id }), manifest);
  });
});

test("marketplace manifest name is ASCII and short enough for the listing", () => {
  assert.ok(/^[\x20-\x7e]+$/.test(manifest.name), manifest.name);
  assert.ok(manifest.name.length <= 45, manifest.name);
});

test("repo edition file is the personal edition", () => {
  const ed = require("../src/edition.js");
  assert.strictEqual(ed.name, "personal");
  assert.deepStrictEqual(ed.omitSources, []);
});

test("build refuses a placeholder id and writes nothing", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "if-root-"));
  const out = path.join(tmpRoot, "dist");
  try {
    rel.RUNTIME.forEach((name) => fs.cpSync(path.join(root, name), path.join(tmpRoot, name), { recursive: true }));
    const m = JSON.parse(JSON.stringify(manifest));
    m.id = "local.test";
    fs.writeFileSync(path.join(tmpRoot, "manifest.json"), JSON.stringify(m));
    const result = rel.build(tmpRoot, out);
    assert.strictEqual(result.ok, false);
    assert.ok(!fs.existsSync(out));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

run();
