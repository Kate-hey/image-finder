// The JavaScript bridge (final-cut/js/bridge.js), run the way JavaScriptCore
// runs it: a bare context with no fetch, no require, and a native fetch stub.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..", "..");
const read = function (p) { return fs.readFileSync(path.join(root, p), "utf8"); };

function makeEngine(respond) {
  const calls = [];
  const ctx = vm.createContext({
    nativeFetch: function (url, headers, cb) {
      calls.push({ url: url, headers: JSON.parse(headers) });
      const r = respond(url);
      setImmediate(function () { cb(r.status || 200, r.body || "", r.error || null); });
    }
  });
  [["providersModule", "src/providers.js"], ["utilModule", "src/util.js"]].forEach(function (m) {
    vm.runInContext("globalThis." + m[0] + " = (function () { const module = { exports: {} };\n" + read(m[1]) +
      "\nreturn module.exports; })();", ctx);
  });
  vm.runInContext(read("final-cut/js/bridge.js"), ctx);
  return { api: vm.runInContext("ImageFinder", ctx), calls: calls };
}

function call(fn) {
  return new Promise(function (resolve, reject) {
    fn(function (err, text) { if (err) reject(new Error(err)); else resolve(text); });
  });
}

const openverse = JSON.stringify({
  page_count: 2,
  results: [{ id: "a1", title: "Lamp", url: "https://x.test/a.jpg", thumbnail: "https://x.test/t.jpg", license: "by", license_version: "4.0", creator: "Ann" }]
});

(async function () {
  let e = makeEngine(function () { return { body: openverse }; });
  assert.deepStrictEqual(JSON.parse(e.api.sources()).map(function (s) { return s.key; }), ["all", "commons", "openverse", "archive", "brave"]);
  assert.strictEqual(JSON.parse(e.api.sources()).filter(function (s) { return s.needsKey; })[0].key, "brave");
  // Every source carries the key texts as strings: the Swift side fails to decode the list otherwise.
  JSON.parse(e.api.sources()).forEach(function (s) {
    ["keyUrl", "keySteps", "keyUse"].forEach(function (k) {
      assert.strictEqual(typeof s[k], "string");
      assert.strictEqual(s[k] !== "", s.needsKey, s.key + " " + k);
    });
  });
  assert.deepStrictEqual(JSON.parse(e.api.thumbSizes()).map(function (s) { return s.key; }), ["XS", "S", "M", "L", "XL", "XXL"]);
  assert.strictEqual(e.api.thumbDefault(), 2);
  assert.strictEqual(e.api.tileWidth(606, 110, 6), 115);      // five columns of 115 + 6
  assert.strictEqual(e.api.tileWidth(0, 110, 6), 0);
  assert.strictEqual(e.api.previewable("https://x.test/a.tif"), false);
  assert.strictEqual(e.api.previewable("https://x.test/a.jpg?x=1"), true);
  assert.ok(/^lamp_commons_ab12_cutout_[a-z0-9]+\.png$/.test(e.api.cutoutName("lamp_commons_ab12.jpg")));

  const page = JSON.parse(await call(function (cb) { e.api.search("openverse", "lamp", cb); }));
  assert.strictEqual(page.items.length, 1);
  assert.strictEqual(page.items[0].license, "CC BY 4.0");
  assert.strictEqual(page.more, true);
  assert.strictEqual(await call(function (cb) { e.api.resolve(page.items[0].id, 3840, cb); }), "https://x.test/a.jpg");

  // The same item on page 2 is not listed twice.
  const second = JSON.parse(await call(function (cb) { e.api.more(cb); }));
  assert.strictEqual(second.items.length, 0);
  assert.strictEqual(second.more, false);
  await assert.rejects(call(function (cb) { e.api.more(cb); }), /No more results/);

  // Commons is told which app is calling, not the Premiere panel.
  e = makeEngine(function () { return { body: "{}" }; });
  await call(function (cb) { e.api.search("commons", "lamp", cb); });
  assert.ok(/^ImageFinderFinalCut\//.test(e.calls[0].headers["Api-User-Agent"]));

  // Errors come back as text: refused, offline, not JSON.
  e = makeEngine(function () { return { status: 429 }; });
  await assert.rejects(call(function (cb) { e.api.search("openverse", "lamp", cb); }), /HTTP 429/);
  e = makeEngine(function () { return { error: "offline" }; });
  await assert.rejects(call(function (cb) { e.api.search("openverse", "lamp", cb); }), /offline/);
  e = makeEngine(function () { return { body: "<html>" }; });
  await assert.rejects(call(function (cb) { e.api.search("openverse", "lamp", cb); }));

  // File type: bytes first, then Content-Type; types to convert give "".
  const jpg = [0xFF, 0xD8, 0xFF, 0xE0].concat(new Array(60).fill(0));
  const avif = [0, 0, 0, 32].concat(Array.from("ftypavif").map(function (c) { return c.charCodeAt(0); }), new Array(52).fill(0));
  assert.strictEqual(e.api.fileExt(jpg, "text/html", "https://x.test/a"), ".jpg");
  assert.strictEqual(e.api.fileExt(avif, "image/avif", "https://x.test/a.avif"), "");
  assert.ok(/^old-lamp_commons_[a-z0-9]+\.png$/.test(e.api.fileName("Old Lamp", "commons", ".png")));

  assert.strictEqual(
    e.api.creditLine(JSON.stringify({ file: "a.jpg", title: "Lamp", author: "Ann", license: "CC0", source: "Openverse", pageUrl: "https://x.test/p" })),
    "a.jpg | \"Lamp\" by Ann | CC0 | Openverse | https://x.test/p");

  // Brave: skipped by "All" and refused on its own until a key is set; the key goes out as a header.
  const brave = JSON.stringify({ results: [{ title: "Lamp", url: "https://x.test/p", source: "x.test",
    thumbnail: { src: "https://x.test/t.jpg" }, properties: { url: "https://x.test/full.jpg", width: 10, height: 5 } }] });
  e = makeEngine(function () { return { body: brave }; });
  await assert.rejects(call(function (cb) { e.api.search("brave", "lamp", cb); }), /Brave Search API key/);
  e.api.setKey(" k1 ");
  const found = JSON.parse(await call(function (cb) { e.api.search("brave", "lamp", cb); }));
  assert.strictEqual(found.items.length, 1);
  assert.strictEqual(e.calls[0].headers["X-Subscription-Token"], "k1");

  // A pinned (downloaded) result can still be resolved after the next search replaced the list.
  const id = found.items[0].id;
  e.api.pin(id);
  e.api.setKey("");
  await assert.rejects(call(function (cb) { e.api.search("brave", "other", cb); }));
  assert.strictEqual(await call(function (cb) { e.api.resolve(id, 0, cb); }), "https://x.test/full.jpg");
  await assert.rejects(call(function (cb) { e.api.resolve("nope", 0, cb); }), /no longer in the list/);

  console.log("final cut bridge tests passed");
})().catch(function (err) { console.error(err); process.exit(1); });
