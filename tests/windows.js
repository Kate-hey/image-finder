// Windows path behaviour of the pure helpers, checked in Node on any OS.
// Node's own Windows file URL rules (url.pathToFileURL / fileURLToPath with { windows: true })
// are the reference. What Premiere itself accepts still has to be confirmed on a Windows machine.
const assert = require("assert");
const url = require("url");
const path = require("path");
const U = require("../src/util.js");
let n = 0; const ok = (name, fn) => { fn(); n++; console.log("ok  " + name); };

// { windows: true } arrived in Node 22.1 / 20.13. Older Node ignores it and applies the host's rules.
const nodeHasWindowsOption = url.fileURLToPath("file:///C:/a", { windows: true }) === "C:\\a";

const winFiles = [
  "C:\\Users\\Editor\\Videos\\Edit\\imageFinder\\cat_commons_abc123.jpg",
  "C:\\Users\\Zoë Müller\\My Edit #2\\imageFinder\\a.jpg",
  "D:\\Proj 100%\\imageFinder\\a[1].png",
  "E:\\a&b;c,d=e'f(g)!\\x.jpg",
  "C:\\日本語\\x.jpg",
  "Z:\\x.jpg",
  "\\\\nas\\media\\Edit\\imageFinder\\a.jpg",
  "\\\\nas.local\\share with space\\Edit #1\\a.jpg"
];

ok("fileUri round-trips Windows drive and network paths", () => {
  if (!nodeHasWindowsOption) { console.log("    (skipped: this Node has no { windows: true } option)"); return; }
  winFiles.forEach((p) => {
    const uri = U.fileUri(p);
    assert.strictEqual(url.fileURLToPath(uri, { windows: true }), p, uri);
  });
});

ok("fileUri matches Node's Windows URL for ordinary paths", () => {
  if (!nodeHasWindowsOption) return;
  // Node also encodes "~"; encodeURI does not. Both decode to the same path, so "~" is left out here.
  winFiles.forEach((p) => assert.strictEqual(U.fileUri(p), url.pathToFileURL(p, { windows: true }).href, p));
});

ok("fileUri forms", () => {
  assert.strictEqual(U.fileUri("C:\\Users\\Editor\\a b.jpg"), "file:///C:/Users/Editor/a%20b.jpg");
  assert.strictEqual(U.fileUri("\\\\nas\\media\\a.jpg"), "file://nas/media/a.jpg");
  assert.strictEqual(U.fileUri("/Users/editor/a.jpg"), "file:///Users/editor/a.jpg");
});

ok("drag payload for a Windows file has the documented shape", () => {
  const json = JSON.parse(U.dragPayload([{ name: "a.jpg", mime: "image/jpeg", path: "C:\\Edit\\imageFinder\\a.jpg" }]));
  assert.strictEqual(json.version, "1.0.0");
  assert.deepStrictEqual(json.items, [{ name: "a.jpg", content_type: "image/jpeg", uri: "file:///C:/Edit/imageFinder/a.jpg" }]);
});

ok("projectDir on Windows drive, root and network paths", () => {
  assert.strictEqual(U.projectDir("C:\\Edit\\Doc.prproj"), "C:\\Edit");
  assert.strictEqual(U.projectDir("C:\\Doc.prproj"), "C:\\");
  assert.strictEqual(U.projectDir("\\\\nas\\media\\Edit\\Doc.prproj"), "\\\\nas\\media\\Edit");
  assert.strictEqual(U.projectDir("\\\\nas\\media\\Doc.prproj"), "\\\\nas\\media");
  assert.strictEqual(U.projectDir("C:/Edit/Doc.PRPROJ"), "C:/Edit");
  // Same answer as Node's Windows path rules
  ["C:\\Edit\\Doc.prproj", "\\\\nas\\media\\Edit\\Doc.prproj", "D:\\a b\\c #1\\Doc.prproj"].forEach((p) =>
    assert.strictEqual(U.projectDir(p), path.win32.dirname(p), p));
});

ok("folderUrl forms (getEntryWithUrl); not yet confirmed inside Premiere on Windows", () => {
  assert.strictEqual(U.folderUrl("C:\\Users\\Editor\\Edit"), "file:/C:/Users/Editor/Edit");   // Adobe's documented Windows form
  assert.strictEqual(U.folderUrl("C:\\"), "file:/C:/");
  assert.strictEqual(U.folderUrl("\\\\nas\\media\\Edit"), "file://nas/media/Edit");       // host form; untested in UXP
});

// Characters Windows forbids in a file name, and names it reserves for devices.
const BAD = /[<>:"/\\|?*\x00-\x1f]/;
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;
const titles = [
  "CON", "nul", "aux.txt", "COM1", "Lpt9", "a<b>c:d\"e/f\\g|h?i*j", "   dots...   ", "....",
  "Ünïcødé Ñame", "日本語のタイトル", "x".repeat(400), "", null, "trailing space ", "emoji 🎬 clip"
];

ok("download file names are valid on Windows", () => {
  titles.forEach((t) => {
    [".jpg", ".png"].forEach((ext) => {
      const name = U.fileName(t, "commons", ext);
      assert.ok(!BAD.test(name), "forbidden character: " + name);
      assert.ok(!RESERVED.test(name), "reserved device name: " + name);
      assert.ok(!/[. ]$/.test(name), "trailing dot or space: " + name);
      assert.ok(name.length <= 100, "long name: " + name.length);
      const cut = U.cutoutName(name);
      assert.ok(!BAD.test(cut) && !RESERVED.test(cut), "cutout name: " + cut);
    });
  });
});

ok("typical full Windows path stays under the 260 character limit", () => {
  const dir = "C:\\Users\\firstname.lastname\\Documents\\Adobe\\Premiere Pro\\27.0\\Client Projects\\2026\\Spring Campaign\\imageFinder";
  const name = U.fileName("x".repeat(400), "openverse", ".jpg");
  const full = dir + "\\" + U.cutoutName(name);
  assert.ok(full.length < 260, full.length + " characters");
});

console.log("\n" + n + " Windows checks passed" + (nodeHasWindowsOption ? "" : " (some skipped)"));
