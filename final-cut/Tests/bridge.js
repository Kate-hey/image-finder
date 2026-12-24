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
  assert.deepStrictEqual(JSON.parse(e.api.sources()).map(function (s) { return s.key; }), ["all", "commons", "openverse", "archive"]);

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

  console.log("final cut bridge tests passed");
})().catch(function (err) { console.error(err); process.exit(1); });
