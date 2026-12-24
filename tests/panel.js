// End-to-end run of the panel logic in Node with stubbed DOM, UXP and Premiere modules.
const assert = require("assert");
const Module = require("module");
const log = [];
function El(id) { this.id = id; this.children = []; this.listeners = {}; this.attrs = {}; this.className = ""; this.textContent = ""; this.value = ""; this.style = {}; }
El.prototype = {
  appendChild(c) { this.children.push(c); this.firstChild = this.children[0]; return c; },
  insertBefore(c, ref) { this.children.splice(this.children.indexOf(ref), 0, c); this.firstChild = this.children[0]; return c; },
  removeChild(c) { this.children.splice(this.children.indexOf(c), 1); this.firstChild = this.children[0]; },
  addEventListener(t, f) { this.listeners[t] = f; }, setAttribute(k, v) { this.attrs[k] = v; },
  fire(t, e) { return this.listeners[t](e || {}); }
};
const els = {};
global.document = { getElementById: id => els[id] || (els[id] = new El(id)), createElement: tag => new El(tag) };
const store = {};
const winListeners = [];
const resizeListeners = [];
global.window = { localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
  addEventListener: (t, f) => { if (t === "message") winListeners.push(f); if (t === "resize") resizeListeners.push(f); } };
// The cutout webview: answers "ready" once created, then returns a fixed PNG for each job.
const cutoutJobs = [];
const CUT_PNG = Buffer.alloc(400, 9);
const pageSend = d => setTimeout(() => winListeners.forEach(f => f({ data: Object.assign({ app: "imageFinderCutout" }, d) })), 1);
El.prototype.postMessage = function (m) { cutoutJobs.push(m); pageSend({ type: "progress", text: "Cutting out" }); pageSend({ type: "result", id: m.id, png: CUT_PNG.toString("base64"), width: 320, height: 200, model: "BiRefNet lite", device: "webgpu" }); };
const origCreate = global.document.createElement;
global.document.createElement = tag => { const el = origCreate(tag); if (tag === "webview") pageSend({ type: "ready" }); return el; };

const disk = {};
function Folder(path) { this.nativePath = path; this.isFolder = true; }
Folder.prototype = {
  async getEntry(name) { const p = this.nativePath + "/" + name; if (!(p in disk)) throw new Error("no entry"); return disk[p].isFolder ? disk[p] : new FileE(p); },
  async createFolder(name) { const f = new Folder(this.nativePath + "/" + name); disk[f.nativePath] = f; return f; },
  async createFile(name) { const p = this.nativePath + "/" + name; disk[p] = disk[p] || ""; return new FileE(p); }
};
function FileE(p) { this.nativePath = p; }
FileE.prototype = { async write(d) { disk[this.nativePath] = d; }, async read() { return disk[this.nativePath]; } };
const uxp = { shell: { openExternal: async u => { log.push("open " + u); } }, storage: { formats: { binary: "bin" }, localFileSystem: {
  getDataFolder: async () => new Folder("/data"), getFolder: async () => new Folder("/Users/editor/B roll"),
  createPersistentToken: async f => "tok:" + f.nativePath, getEntryForPersistentToken: async t => new Folder(t.slice(4)),
  getEntryWithUrl: async u => { assert.ok(u.startsWith("file:/"), u); const p = u.slice(5); if (!(p in disk)) throw new Error("no such folder " + p); return disk[p]; } } } };
disk["/Users/editor/Edits/Doc"] = new Folder("/Users/editor/Edits/Doc");

// Premiere stub
const proj = { items: [], bins: {} };
const mk = (name, isBin) => ({ name, isBin, kids: [], async getItems() { return this.kids; }, createBinAction(n) { return { type: "bin", n, parent: this }; } });
const root = mk("root", true);
const sequence = { async getPlayerPosition() { return { seconds: 12.5 }; }, async getVideoTrackCount() { return 3; } };
const project = {
  path: "",
  async getRootItem() { return root; }, async getActiveSequence() { return sequence; }, async getInsertionBin() { return root; },
  lockedAccess(cb) { cb(); },
  executeTransaction(cb, label) { const acts = []; cb({ addAction: a => acts.push(a) }); acts.forEach(a => { if (a.type === "bin") a.parent.kids.push(mk(a.n, true)); log.push(label + " :: " + JSON.stringify(a, (k, v) => (k === "parent" || k === "item") ? (v && v.name) : v)); }); return acts.length > 0; },
  async importFiles(paths, suppress, target) { assert.strictEqual(suppress, true); paths.forEach(p => target.kids.push(mk(p.split("/").pop(), false))); log.push("import " + paths[0] + " -> " + target.name); return true; }
};
const ppro = { Project: { getActiveProject: async () => project }, FolderItem: { cast: i => (i.isBin ? i : null) }, ProjectItem: { cast: i => i },
  SequenceEditor: { getEditor: s => ({ createOverwriteItemAction: (item, time, v, a) => ({ type: "overwrite", item, time, v, a }), createInsertProjectItemAction: (item, time, v, a, l) => ({ type: "insert", item, time, v, a, l }) }) } };

const origLoad = Module._load;
Module._load = function (req, parent) { if (req === "uxp") return uxp; if (req === "premierepro") return ppro; return origLoad.apply(this, arguments); };

// network stub: archive search, metadata, image bytes
global.fetch = async function (url) {
  if (url.includes("advancedsearch") && url.includes("Doc")) return { ok: true, json: async () => ({ response: { numFound: 1, docs: [{ identifier: "doc1", title: "Doc still", creator: "Apple" }] } }) };
  if (url.includes("advancedsearch")) return { ok: true, json: async () => ({ response: { numFound: 45, docs: [{ identifier: "pb170", title: "PowerBook 170 press photo", creator: "Apple" }, { identifier: "bad", title: "Broken item" }] } }) };
  if (url.includes("/metadata/pb170") || url.includes("/metadata/doc1")) return { ok: true, json: async () => ({ files: [{ name: "PB 170.jpeg", format: "JPEG", source: "original", size: "5000" }] }) };
  if (url.includes("/metadata/bad")) return { ok: true, json: async () => ({ files: [{ name: "x.pdf", format: "PDF" }] }) };
  if (url.includes("/download/pb170/") || url.includes("/download/doc1/")) return { ok: true, status: 200, headers: { get: () => "image/jpeg" }, arrayBuffer: async () => new ArrayBuffer(5000) };
  throw new Error("unexpected url " + url);
};
const tick = () => new Promise(r => setTimeout(r, 20));

(async () => {
  process.chdir(require("path").join(__dirname, ".."));
  require("../index.js");
  await tick();
  const $ = id => document.getElementById(id);
  const pick = key => { $("source").value = key; $("source").fire("change"); };
  const dbl = el => { el.fire("click"); el.fire("click"); };   // two clicks well inside 400 ms
  const savedFiles = () => Object.keys(disk).filter(k => /\.(jpg|png)$/.test(k));
  assert.deepStrictEqual($("source").children.map(o => o.attrs.value + "=" + o.textContent), ["all=All", "commons=Commons", "openverse=Openverse", "archive=Internet Archive", "brave=Brave (web)"]);
  assert.strictEqual($("source").value, "all", "All is the default source");
  assert.strictEqual($("dlbtn").textContent, "Downloaded (0)");
  assert.strictEqual($("settings").className, "hidden");
  assert.ok(/Type a search/.test($("empty").textContent)); assert.strictEqual($("recent").className, "recent hidden");
  // Personal edition: no Ko-fi URL set in the repo, so the link stays hidden and the Brave key help closes the card.
  assert.strictEqual($("supportrow").className, "field last hidden"); assert.strictEqual($("keyhelp").className, "keyhelp last");
  assert.strictEqual($("folderwarn").textContent, "Save the project first. Images go to the plugin data folder for now.");
  assert.strictEqual($("foldermode").value, "project");
  assert.strictEqual($("folder").textContent, "Save the project first. Saving to plugin data folder: /data/downloads");

  // saved project: an imageFinder folder is created next to the .prproj
  project.path = "/Users/editor/Edits/Doc/Doc.prproj";
  pick("archive");
  $("query").value = "Doc still"; $("query").fire("keydown", { key: "Enter" }); await tick();
  assert.strictEqual($("folder").textContent, "Saving to: /Users/editor/Edits/Doc/imageFinder");
  assert.strictEqual($("folderwarn").className, "hidden");
  assert.ok(disk["/Users/editor/Edits/Doc/imageFinder"].isFolder);
  dbl($("results").children[0]); await tick(); await tick();
  assert.ok(Object.keys(disk).some(k => k.startsWith("/Users/editor/Edits/Doc/imageFinder/doc-still_archive_")), Object.keys(disk).join(","));
  assert.ok(disk["/Users/editor/Edits/Doc/imageFinder/CREDITS.txt"].includes("by Apple"));
  console.log("ok  project mode:", $("folder").textContent);

  // project folder that cannot be opened falls back with a reason
  project.path = "/Volumes/Gone/Doc.prproj";
  $("query").fire("keydown", { key: "Enter" }); await tick();
  assert.strictEqual($("folder").textContent, "Cannot open the project folder /Volumes/Gone. Saving to plugin data folder: /data/downloads");
  project.path = "/Users/editor/Edits/Doc/Doc.prproj";

  // choosing "Custom folder" with none picked opens the picker
  $("foldermode").value = "custom"; await $("foldermode").fire("change"); await tick();
  assert.strictEqual(store["imageFinder.folderMode"], "custom");
  assert.strictEqual($("folder").textContent, "Saving to: /Users/editor/B roll");
  // back to project mode, then the button picks again and switches to custom
  $("foldermode").value = "project"; await $("foldermode").fire("change"); await tick();
  assert.strictEqual($("folder").textContent, "Saving to: /Users/editor/Edits/Doc/imageFinder");
  console.log("ok  mode switching and fallback");
  pick("commons"); await tick();
  assert.strictEqual($("status").className, "error", "a failed search is shown as an error");

  // choose folder, switch to Internet Archive, search
  $("size").value = "3840"; $("track").value = "4"; $("mode").value = "overwrite";
  await $("pick").fire("click"); await tick();
  assert.strictEqual($("foldermode").value, "custom");
  assert.strictEqual($("folder").textContent, "Saving to: /Users/editor/B roll");
  pick("archive");
  $("query").value = "PowerBook 170";
  $("query").fire("keydown", { key: "Enter" }); await tick();
  assert.strictEqual($("results").children.length, 2, $("status").textContent);
  assert.strictEqual($("more").className, "btn");
  console.log("ok  search renders tiles:", $("status").textContent);

  // drag before download is refused
  const tile = $("results").children[0];
  let prevented = false;
  tile.fire("dragstart", { preventDefault() { prevented = true; }, dataTransfer: {} });
  assert.ok(prevented);
  assert.strictEqual($("status").textContent, "Download it first: double-click the tile, then drag it.");

  // a single click opens the preview and saves nothing
  const filesBefore = savedFiles().length;
  tile.fire("click"); await tick(); await tick();
  assert.strictEqual(savedFiles().length, filesBefore, "single click must not download");
  assert.ok(/ selected/.test(tile.className) && !/ ready| loading/.test(tile.className), tile.className);
  assert.strictEqual(tile.children[3].textContent, "");
  assert.strictEqual($("detail").className, "");
  assert.strictEqual($("d-title").textContent, "PowerBook 170 press photo");
  assert.ok(/^Previewing PowerBook 170 press photo\. Double-click or press Download/.test($("status").textContent), $("status").textContent);
  assert.strictEqual($("pv-img").src, "https://archive.org/download/pb170/PB%20170.jpeg", "larger image replaces the thumbnail");
  assert.deepStrictEqual([$("download").textContent, $("download").className], ["Download", "btn lit wide"]);
  // the larger image failing to load falls back to the thumbnail
  $("pv-img").fire("error"); assert.strictEqual($("pv-img").src, "https://archive.org/services/img/pb170");
  // loaded image is fitted inside the preview box (card 380 wide, panel 900 high)
  $("detail").clientWidth = 380; window.innerHeight = 900;
  const pv = $("pv-img"); pv.naturalWidth = 1000; pv.naturalHeight = 500; pv.fire("load");
  assert.deepStrictEqual([$("preview").style.height, pv.style.width, pv.style.height], ["189px", "338px", "169px"]);
  // Close hides the card and clears the selection; slow clicks never download
  $("close").fire("click");
  assert.strictEqual($("detail").className, "hidden"); assert.ok(!/ selected/.test(tile.className));
  const realNow0 = Date.now; let clock0 = 5000000; Date.now = () => clock0;
  tile.fire("click"); clock0 += 600; tile.fire("click"); await tick();
  Date.now = realNow0;
  assert.strictEqual(savedFiles().length, filesBefore, "two slow clicks only preview");
  console.log("ok  click previews without downloading:", $("status").textContent);

  // double-click downloads, writes file and credits
  dbl(tile); await tick(); await tick();
  assert.ok(/ ready/.test(tile.className), tile.className + " / " + $("status").textContent);
  assert.strictEqual(tile.children[3].textContent, "Ready, drag me");   // stub bytes are not a real image, so alpha is unknown
  assert.ok(/^Saved .*\.jpg\. Drag the tile to the timeline, or use Place at playhead\.$/.test($("status").textContent), $("status").textContent);
  assert.deepStrictEqual([$("download").textContent, $("download").className], ["Saved", "btn wide disabled"]);
  assert.strictEqual(tile.attrs.draggable, "true");
  const saved = Object.keys(disk).filter(k => /pb170|powerbook/.test(k) && k.endsWith(".jpg"));
  assert.strictEqual(saved.length, 1); assert.ok(saved[0].startsWith("/Users/editor/B roll/powerbook-170-press-photo_archive_"));
  assert.strictEqual(disk[saved[0]].byteLength, 5000);
  const credits = JSON.parse(disk["/Users/editor/B roll/image-finder-credits.json"]);
  assert.strictEqual(credits.length, 1); assert.strictEqual(credits[0].author, "Apple"); assert.strictEqual(credits[0].query, "PowerBook 170");
  assert.ok(disk["/Users/editor/B roll/CREDITS.txt"].includes("by Apple"));
  console.log("ok  download saved:", saved[0]);

  // drag payload
  let data = null;
  tile.fire("dragstart", { preventDefault() { throw new Error("should not prevent"); }, dataTransfer: { setData: (t, d) => { data = [t, d]; } } });
  assert.strictEqual(data[0], "text/plain");
  const pl = JSON.parse(data[1]);
  assert.strictEqual(pl.items[0].uri, "file://" + encodeURI(saved[0])); assert.strictEqual(pl.items[0].content_type, "image/jpeg");
  console.log("ok  drag payload:", data[1]);

  // place at playhead: creates bin, imports once, overwrites on clamped track
  await $("place").fire("click"); await tick();
  console.log("    " + $("status").textContent);
  assert.ok(/Placed .* on V3 at the playhead\. \(V5 does not exist/.test($("status").textContent));
  await $("place").fire("click"); await tick();
  assert.strictEqual(log.filter(l => l.startsWith("import")).length, 1, "second placement must reuse the project item");
  assert.strictEqual(log.filter(l => l.includes('"type":"bin"')).length, 1);
  assert.strictEqual(root.kids[0].name, "Image Finder"); assert.strictEqual(root.kids[0].kids.length, 1);
  $("mode").value = "insert"; await $("place").fire("click"); await tick();
  assert.ok(log[log.length - 1].includes('"type":"insert"') && log[log.length - 1].includes('"v":4'));
  console.log("ok  place: " + log.join("\n           "));

  // cutout: sends the downloaded bytes to the webview, saves the PNG next to the original, imports it, logs credits
  assert.deepStrictEqual($("cutmodel").children.map(o => o.attrs.value), ["birefnet"]);
  assert.strictEqual($("cutmodel").value, "birefnet");
  assert.strictEqual($("trim").checked, true, "Trim is on by default"); assert.strictEqual($("trim").className, "box on");
  await $("cutout").fire("click"); await tick(); await tick();
  console.log("    " + $("status").textContent);
  assert.ok(/^Cutout .*_cutout_[a-z0-9]+\.png \(320x200, webgpu\) added to the Image Finder bin\.$/.test($("status").textContent), $("status").textContent);
  assert.strictEqual($("cutview").children.length, 1); assert.strictEqual($("cutview").children[0].attrs.src, "plugin:/cutout/index.html");
  assert.strictEqual(cutoutJobs.length, 1);
  assert.deepStrictEqual([cutoutJobs[0].mime, cutoutJobs[0].model, cutoutJobs[0].trim], ["image/jpeg", "birefnet", true]);
  assert.strictEqual(Buffer.from(cutoutJobs[0].data, "base64").length, 5000);
  const cut = Object.keys(disk).filter(k => k.endsWith(".png"));
  assert.strictEqual(cut.length, 1); assert.ok(cut[0].startsWith(saved[0].replace(/\.jpg$/, "_cutout_")), cut[0]);
  assert.ok(Buffer.from(disk[cut[0]]).equals(CUT_PNG));
  assert.ok(log.some(l => l === "import " + cut[0] + " -> Image Finder"), log.join("\n"));
  const credits2 = JSON.parse(disk["/Users/editor/B roll/image-finder-credits.json"]);
  assert.strictEqual(credits2.length, 2); assert.ok(credits2[1].title.includes("(cutout of"), credits2[1].title);
  $("trimrow").fire("click");
  assert.strictEqual($("trim").checked, false); assert.strictEqual($("trim").className, "box");
  await $("cutout").fire("click"); await tick(); await tick();
  assert.strictEqual(cutoutJobs.length, 2); assert.deepStrictEqual([cutoutJobs[1].model, cutoutJobs[1].trim], ["birefnet", false]);
  assert.strictEqual($("cutview").children.length, 1, "webview is created once");
  console.log("ok  cutout saved and imported:", cut[0]);

  // failing item surfaces an error and marks the tile
  const bad = $("results").children[1];
  bad.fire("click"); await tick(); await tick();
  assert.ok(!/failed/.test(bad.className), "nothing is tried on a single click");
  $("download").fire("click"); await tick(); await tick();
  assert.ok(/failed/.test(bad.className)); assert.strictEqual(bad.children[3].textContent, "Failed, double-click to retry");
  assert.strictEqual($("download").textContent, "Retry"); assert.strictEqual($("status").className, "error");
  assert.ok(/no JPEG, PNG, GIF or TIFF/.test($("status").textContent), $("status").textContent);
  console.log("ok  failure path:", $("status").textContent);

  // source page + key row
  tile.fire("click"); await tick(); $("open").fire("click"); assert.ok(log[log.length - 1] === "open https://archive.org/details/pb170");
  assert.strictEqual($("transrow").className, "hidden");
  pick("brave"); await tick();
  assert.strictEqual($("transrow").className, "hidden");
  assert.strictEqual($("settings").className, "", "Settings opens when the Brave key is missing");
  assert.ok(/API key/.test($("status").textContent), $("status").textContent);
  assert.strictEqual($("keytext").children.length, 3, "signup steps show while no key is saved");
  assert.strictEqual($("getkeyrow").className, "row");
  $("getkey").fire("click"); await tick();
  assert.strictEqual(log[log.length - 1], "open https://api-dashboard.search.brave.com/register");
  $("key").value = "k123"; $("savekey").fire("click");
  assert.ok(/uses your Brave credit/.test($("keytext").children[0].textContent)); assert.strictEqual($("keytext").children.length, 1);
  assert.strictEqual($("getkeyrow").className, "row hidden"); assert.strictEqual(store["imageFinder.braveKey"], "k123");
  console.log("ok  source page, Brave key handling");

  // Settings button toggles the section
  $("settingsbtn").fire("click"); assert.strictEqual($("settings").className, "hidden"); assert.strictEqual($("settingsbtn").className, "btn toggle");
  $("settingsbtn").fire("keydown", { key: "Enter", preventDefault() {} }); assert.strictEqual($("settings").className, ""); assert.strictEqual($("settingsbtn").className, "btn toggle on");
  $("settingsbtn").fire("keydown", { key: "a" }); assert.strictEqual($("settings").className, "", "other keys do nothing");
  $("settingsbtn").fire("click");

  // recent searches: newest first, one click reruns the search
  assert.deepStrictEqual(JSON.parse(store["imageFinder.recent"]), ["PowerBook 170", "Doc still"]);
  pick("archive"); await tick();
  assert.strictEqual($("results").children.length, 2);
  assert.deepStrictEqual($("recent").children.map(c => c.textContent), ["Recent:", "PowerBook 170", "Doc still"]);
  $("recent").children[2].fire("click"); await tick();
  assert.strictEqual($("query").value, "Doc still"); assert.strictEqual($("results").children.length, 1);
  assert.deepStrictEqual(JSON.parse(store["imageFinder.recent"]), ["Doc still", "PowerBook 170"]);
  // the item downloaded earlier is recognised again and its tile shows Ready
  assert.ok(/ ready/.test($("results").children[0].className));
  console.log("ok  settings toggle, recent searches");

  // Downloaded view: both downloads listed newest first, still draggable after a new search
  const dlTab = () => $("dlbtn");
  assert.strictEqual(dlTab().textContent, "Downloaded (2)");
  dlTab().fire("click");
  assert.strictEqual(dlTab().className, "btn toggle on"); assert.strictEqual($("results").className, "tiles hidden"); assert.strictEqual($("downloads").className, "tiles");
  assert.strictEqual($("more").className, "btn hidden"); assert.strictEqual($("recent").className, "recent hidden");
  assert.deepStrictEqual($("downloads").children.map(c => c.children[1].textContent), ["PowerBook 170 press photo", "Doc still"]);
  const kept = $("downloads").children[0];
  assert.ok(/ ready/.test(kept.className)); assert.strictEqual(kept.attrs.draggable, "true");
  assert.strictEqual(kept.children[2].textContent, "Internet Archive  Not stated (check source)");
  data = null;
  kept.fire("dragstart", { preventDefault() { throw new Error("should not prevent"); }, dataTransfer: { setData: (t, d) => { data = [t, d]; } } });
  assert.strictEqual(JSON.parse(data[1]).items[0].uri, "file://" + encodeURI(saved[0]));
  console.log("ok  downloaded view keeps earlier files:", dlTab().textContent);

  // double-click on a downloaded tile does not save it again or place it
  const realNow = Date.now; let clock = 1000000; Date.now = () => clock;
  const places = () => log.filter(l => l.startsWith("Place image")).length;
  const before = places(); const filesNow = savedFiles().length;
  $("mode").value = "overwrite";
  kept.fire("click"); clock += 150; kept.fire("click"); await tick();
  assert.strictEqual(places(), before);
  assert.strictEqual(savedFiles().length, filesNow);
  assert.ok(/^Already saved as powerbook-170/.test($("status").textContent), $("status").textContent);
  // double-click on the preview image downloads too
  clock += 900; $("downloads").children[1].fire("click"); await tick();
  assert.strictEqual($("d-title").textContent, "Doc still");
  clock += 900; $("preview").fire("click"); clock += 150; $("preview").fire("click"); await tick();
  assert.ok(/^Already saved as doc-still/.test($("status").textContent), $("status").textContent);
  Date.now = realNow;
  console.log("ok  double-click on a saved tile:", $("status").textContent);

  // the Downloaded button toggles back to the results
  dlTab().fire("click");
  assert.strictEqual(dlTab().className, "btn toggle"); assert.strictEqual($("results").className, "tiles"); assert.strictEqual($("downloads").className, "tiles hidden");

  // scrolling near the bottom loads the next page once; repeated items are not added twice
  $("query").value = "PowerBook 170"; $("go").fire("click"); await tick();
  assert.strictEqual($("results").children.length, 2); assert.strictEqual($("more").className, "btn");
  let searches = 0; const realFetch = global.fetch;
  global.fetch = async function (url) { if (url.includes("advancedsearch")) { searches++; assert.ok(url.includes("page=2"), url); } return realFetch(url); };
  const sc = $("scroller"); sc.clientHeight = 300; sc.scrollHeight = 2000; sc.scrollTop = 100;
  sc.fire("scroll"); await tick();
  assert.strictEqual(searches, 0, "not near the bottom yet");
  sc.scrollTop = 1500; sc.fire("scroll"); sc.fire("scroll"); await tick();
  assert.strictEqual(searches, 1, "one page load for two scroll events");
  assert.strictEqual($("results").children.length, 2); assert.strictEqual($("more").className, "btn hidden");
  sc.fire("scroll"); await tick(); assert.strictEqual(searches, 1, "nothing more to load");
  global.fetch = realFetch;
  console.log("ok  scroll loads the next page:", $("status").textContent);

  // All: sources that fail are named, the rest still show
  pick("all"); await tick();
  assert.strictEqual($("results").children.length, 2, $("status").textContent);
  assert.ok(/^2 results from All\. Click one to preview it, double-click to download\. Not included: Commons \(.*\), Openverse \(.*\), Brave \(web\) \(.*\)\.$/.test($("status").textContent), $("status").textContent);
  assert.strictEqual($("status").className, "");
  console.log("ok  all sources:", $("status").textContent.slice(0, 60) + "...");

  // changing the source drops the old source's results and page cursor, even when no search follows
  $("key").value = ""; $("savekey").fire("click");
  pick("archive"); await tick();
  assert.strictEqual($("results").children.length, 2); assert.strictEqual($("more").className, "btn");
  pick("brave"); await tick();
  assert.ok(/API key/.test($("status").textContent), $("status").textContent);
  assert.strictEqual($("results").children.length, 0, "Internet Archive results are not left under Brave");
  assert.strictEqual($("more").className, "btn hidden");
  let braveCalls = 0; const fetchA = global.fetch;
  global.fetch = async function (url) { if (url.includes("brave")) braveCalls++; return fetchA(url); };
  $("scroller").fire("scroll"); $("more").fire("click"); await tick();
  assert.strictEqual(braveCalls, 0, "no page load with the other source's cursor");
  global.fetch = fetchA;
  $("key").value = "k123"; $("savekey").fire("click");
  console.log("ok  source change clears results and cursor");


  // preview: a larger image that fails falls back to the thumbnail once, with no retry loop
  pick("archive"); await tick();
  const pvTile = $("results").children[1];
  pvTile.fire("click"); await tick(); await tick();
  $("pv-img").src = "https://archive.org/download/bad/large.jpg";   // stands in for a larger image
  $("pv-img").fire("error"); assert.strictEqual($("pv-img").src, "https://archive.org/download/bad/large.jpg", "thumbnail showing: an error changes nothing");
  $("close").fire("click");
  const pvTile2 = $("results").children[0];
  pvTile2.fire("click"); await tick(); await tick();
  assert.ok($("pv-img").src.includes("/download/pb170/"), $("pv-img").src);
  $("pv-img").fire("error"); assert.strictEqual($("pv-img").src, "https://archive.org/services/img/pb170");
  $("pv-img").src = "normalised-by-host"; $("pv-img").fire("error");
  assert.strictEqual($("pv-img").src, "normalised-by-host", "a failing thumbnail is not reloaded");
  $("close").fire("click");
  assert.ok($("preview").style.height && $("preview").style.height !== "0px", "preview box has a height when the card width is unknown");
  pick("all"); await tick();
  console.log("ok  preview fallback happens once");

  // a PNG sent as image/jpeg is saved as .png, a web page sent as image/jpeg is refused; and a
  // project folder deleted while the panel is open is made again
  $("foldermode").value = "project"; await $("foldermode").fire("change"); await tick();
  Object.keys(disk).forEach(k => { if (k.startsWith("/Users/editor/Edits/Doc/imageFinder")) delete disk[k]; });
  const png = new Uint8Array(5000); png.set([0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10]); png[25] = 6;
  const html = new Uint8Array(5000); html.set("<!DOCTYPE html><html>".split("").map(c => c.charCodeAt(0)));
  let body = png.buffer;
  global.fetch = async function (url) {
    if (url.includes("advancedsearch")) return { ok: true, json: async () => ({ response: { numFound: 2, docs: [{ identifier: "mis1", title: "Mislabeled" }, { identifier: "mis2", title: "Page" }] } }) };
    if (url.includes("/metadata/mis")) return { ok: true, json: async () => ({ files: [{ name: "a.jpg", format: "JPEG", source: "original", size: "5000" }] }) };
    if (url.includes("/download/mis")) return { ok: true, status: 200, headers: { get: () => "image/jpeg" }, arrayBuffer: async () => body };
    return fetchA(url);
  };
  pick("archive"); await tick();
  $("query").value = "Doc still"; $("go").fire("click"); await tick();
  dbl($("results").children[0]); await tick(); await tick();
  assert.ok(Object.keys(disk).some(k => /^\/Users\/editor\/Edits\/Doc\/imageFinder\/mislabeled_archive_\w+\.png$/.test(k)), Object.keys(disk).join(","));
  assert.strictEqual($("results").children[0].children[3].textContent, "Ready, has alpha");
  body = html.buffer;
  dbl($("results").children[1]); await tick(); await tick();
  assert.strictEqual($("status").textContent, "Could not download: Not a format Premiere imports (a web page, not an image)");
  global.fetch = fetchA;
  await $("pick").fire("click"); await tick();
  pick("all"); await tick();
  $("query").value = "PowerBook 170"; $("go").fire("click"); await tick();
  console.log("ok  file type from the bytes, project folder made again");

  // a second press while an action runs does nothing: one import, one bin, one edit
  pick("archive"); await tick();
  $("results").children[0].fire("click"); await tick();
  const logBefore = log.length; $("mode").value = "overwrite";
  $("place").fire("click"); $("place").fire("keydown", { key: "Enter" }); $("tobin").fire("click");
  await tick(); await tick();
  assert.strictEqual(log.slice(logBefore).filter(l => l.includes('"type":"overwrite"')).length, 1, log.slice(logBefore).join("\n"));
  await $("place").fire("click"); await tick();
  assert.strictEqual(log.slice(logBefore).filter(l => l.includes('"type":"overwrite"')).length, 2, "free again afterwards");

  // a saved file deleted from disk is downloaded again instead of reported as saved
  const pbTile = $("results").children[0];
  assert.ok(/ready/.test(pbTile.className));
  const goneBefore = savedFiles();
  goneBefore.forEach(k => { if (k.includes("powerbook-170")) delete disk[k]; });
  dbl(pbTile); await tick(); await tick();
  assert.ok(/^Saved powerbook-170-press-photo_archive_/.test($("status").textContent), $("status").textContent);
  assert.ok(savedFiles().some(k => k.includes("powerbook-170")), "file is back on disk");
  dbl(pbTile); await tick(); await tick();
  assert.ok(/^Already saved as /.test($("status").textContent), $("status").textContent);

  // a page load that fails is not retried by scrolling, only by Load more; a source change
  // repeats the submitted query, not text typed since
  let pageCalls = 0;
  global.fetch = async function (url) { if (url.includes("advancedsearch") && url.includes("page=2")) { pageCalls++; return { ok: false, status: 429 }; } return fetchA(url); };
  $("go").fire("click"); await tick();
  sc.scrollTop = 1500; sc.fire("scroll"); await tick(); sc.fire("scroll"); sc.fire("scroll"); await tick();
  assert.strictEqual(pageCalls, 1, "scrolling does not repeat a failed page load");
  assert.strictEqual($("status").className, "error");
  $("more").fire("click"); await tick(); assert.strictEqual(pageCalls, 2, "Load more retries");
  global.fetch = fetchA;
  $("query").value = "";
  pick("all"); await tick();
  assert.strictEqual($("results").children.length, 2, "source change searched the submitted query");
  $("query").value = "PowerBook 170";
  console.log("ok  one action at a time, deleted file downloaded again, failed page not retried on scroll");

  // tiles are resized to fill the panel width
  sc.clientWidth = 366; resizeListeners.forEach(f => f());
  const anyTile = $("results").children[0];
  assert.strictEqual(anyTile.style.width, "166px"); assert.strictEqual(anyTile.children[0].style.width, "156px"); assert.strictEqual(anyTile.children[0].style.height, "106px");
  assert.strictEqual($("downloads").children[0].style.width, "166px");
  const im = anyTile.children[0].children[0]; im.naturalWidth = 400; im.naturalHeight = 800; im.fire("load");
  assert.deepStrictEqual([im.style.width, im.style.height], ["53px", "106px"], "tall image is fitted, not cropped");
  console.log("ok  tile layout follows the panel width");

  // Thumbnails stepper: steps that look the same at this width are skipped, ends disable, size is remembered
  assert.deepStrictEqual([$("tsize").textContent, $("tsmaller").className, $("tbigger").className], ["M", "step-btn", "step-btn"]);
  $("tbigger").fire("click");
  assert.strictEqual($("tsize").textContent, "XL", "L gives the same two columns as M at 344 px, so it is skipped");
  assert.strictEqual(anyTile.style.width, "338px"); assert.strictEqual(anyTile.children[0].style.width, "328px");
  assert.strictEqual($("downloads").children[0].style.width, "338px", "the Downloaded list follows too");
  assert.strictEqual($("tbigger").className, "step-btn disabled", "XXL would look the same as XL here");
  $("tbigger").fire("click"); assert.strictEqual($("tsize").textContent, "XL");
  assert.strictEqual(JSON.parse(store["imageFinder.settings"]).thumb, "XL");
  $("tsmaller").fire("keydown", { key: "Enter", preventDefault() {} });
  assert.strictEqual($("tsize").textContent, "L"); assert.strictEqual(anyTile.style.width, "166px");
  $("tsmaller").fire("click");
  assert.strictEqual($("tsize").textContent, "S"); assert.strictEqual(anyTile.style.width, "108px", "three columns");
  $("tsmaller").fire("click");
  assert.deepStrictEqual([$("tsize").textContent, $("tsmaller").className], ["XS", "step-btn disabled"]);
  assert.strictEqual(anyTile.style.width, "80px", "four columns");
  // a wider panel makes every step distinct again
  sc.clientWidth = 820; resizeListeners.forEach(f => f());
  assert.strictEqual($("tbigger").className, "step-btn");
  [1, 2, 3].forEach(() => $("tbigger").fire("click"));
  assert.strictEqual($("tsize").textContent, "L");
  sc.clientWidth = 366; resizeListeners.forEach(f => f());
  console.log("ok  thumbnail size stepper");

  // settings survive a reload of the panel
  $("track").value = "3"; $("track").fire("change"); $("trimrow").fire("click"); $("trimrow").fire("keydown", { key: " " });
  assert.deepStrictEqual(JSON.parse(store["imageFinder.settings"]), { provider: "all", trim: false, transparent: false, thumb: "L", size: "3840", track: "3", mode: "overwrite", cutmodel: "birefnet" });
  pick("archive"); await tick();
  store["imageFinder.settings"] = store["imageFinder.settings"].replace('"size":"3840"', '"size":"bogus"');
  Object.keys(els).forEach(k => delete els[k]);
  Object.keys(require.cache).forEach(k => { if (!/tests/.test(k)) delete require.cache[k]; });
  require("../index.js"); await tick();
  assert.strictEqual($("source").value, "archive", "last source is restored");
  assert.strictEqual($("tsize").textContent, "L", "thumbnail size is restored");
  assert.deepStrictEqual([$("track").value, $("trim").checked, $("cutmodel").value, $("size").value], ["3", false, "birefnet", ""], "invalid stored values are ignored");
  assert.deepStrictEqual($("recent").children.map(c => c.textContent), ["Recent:", "PowerBook 170", "Doc still"]);
  assert.strictEqual($("results").children.length, 0, "no search runs on load");
  console.log("ok  settings and recent searches restored after reload");

  // an edition that leaves a source out, with the Ko-fi link shown and opened
  const publicEdition = { name: "public", omitSources: ["brave"], omitModels: [], supportUrl: "https://ko-fi.com/example" };
  Module._load = function (req) {
    if (req === "./src/edition.js") return publicEdition;
    if (req === "uxp") return uxp; if (req === "premierepro") return ppro; return origLoad.apply(this, arguments);
  };
  Object.keys(els).forEach(k => delete els[k]);
  Object.keys(require.cache).forEach(k => { if (!/tests/.test(k)) delete require.cache[k]; });
  require("../index.js"); await tick();
  assert.deepStrictEqual($("source").children.map(o => o.attrs.value), ["all", "commons", "openverse", "archive"]);
  assert.deepStrictEqual($("cutmodel").children.map(o => o.attrs.value), ["birefnet"]);
  assert.deepStrictEqual([$("supportrow").className, $("keyhelp").className], ["field last", "keyhelp"]);
  $("support").fire("click"); await tick();
  assert.strictEqual(log[log.length - 1], "open https://ko-fi.com/example");
  console.log("ok  public edition");
  console.log("\nALL PANEL CHECKS PASSED");
})().catch(e => { console.error("FAIL", e); process.exit(1); });
