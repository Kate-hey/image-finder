const assert = require("assert");
const P = require("../src/providers.js");
const U = require("../src/util.js");
const t = P._test;
let n = 0; const ok = (name, fn) => { fn(); n++; console.log("ok  " + name); };

ok("qs encodes", () => assert.strictEqual(t.qs({ q: "a b|c", x: null, n: 2 }), "q=a%20b%7Cc&n=2"));
ok("stripHtml", () => assert.strictEqual(t.stripHtml('<a href="//x">Dana &amp; Co</a>\n <span>x</span>'), "Dana & Co x"));

// Commons fixture in the documented action=query / generator=search / prop=imageinfo shape
const commons = { continue: { gsroffset: 30, continue: "gsroffset||" }, query: { pages: {
  "222": { pageid: 222, ns: 6, title: "File:Diagram.svg", index: 2, imageinfo: [{ size: 1000, width: 512, height: 512,
     thumburl: "https://upload.wikimedia.org/thumb/Diagram.svg/330px-Diagram.svg.png", url: "https://upload.wikimedia.org/Diagram.svg",
     descriptionurl: "https://commons.wikimedia.org/wiki/File:Diagram.svg", mime: "image/svg+xml", extmetadata: {} }] },
  "111": { pageid: 111, ns: 6, title: "File:Macintosh PowerBook 170.jpg", index: 1, imageinfo: [{ size: 5e6, width: 4000, height: 3000,
     thumburl: "https://upload.wikimedia.org/thumb/PB170.jpg/330px-PB170.jpg", url: "https://upload.wikimedia.org/PB170.jpg",
     descriptionurl: "https://commons.wikimedia.org/wiki/File:Macintosh_PowerBook_170.jpg", mime: "image/jpeg",
     extmetadata: { LicenseShortName: { value: "CC BY-SA 4.0" }, Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:X">Danamania</a>' }, LicenseUrl: { value: "https://creativecommons.org/licenses/by-sa/4.0" } } }] },
  "333": { pageid: 333, ns: 6, title: "File:NoInfo.jpg", index: 3 } } } };
let c;
ok("commons parse, order, skip missing imageinfo", () => {
  c = t.parseCommons(commons);
  assert.strictEqual(c.items.length, 2); assert.strictEqual(c.next, 30);
  assert.strictEqual(c.items[0].title, "Macintosh PowerBook 170");
  assert.strictEqual(c.items[0].author, "Danamania"); assert.strictEqual(c.items[0].license, "CC BY-SA 4.0");
  assert.strictEqual(c.items[1].license, "See source page");
});
ok("commons last page has next=null", () => assert.strictEqual(t.parseCommons({ query: { pages: {} } }).next, null));
ok("commons empty response", () => assert.deepStrictEqual(t.parseCommons({ batchcomplete: "" }), { items: [], next: null }));
ok("commonsStep", () => { assert.strictEqual(t.commonsStep(1920), 1920); assert.strictEqual(t.commonsStep(2000), 3840); assert.strictEqual(t.commonsStep(9999), 3840); });

// Tiny files written by Pillow: name, expected hasAlpha, base64 bytes
const alphaFixtures = [
  ["rgba.png", true, "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAEUlEQVR4nGP8z4AKmBhIFgAARBEBB/NCEXYAAAAASUVORK5CYII="],
  ["rgb.png", false, "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGP8z4AATAxEcQAz0QEHOoQ+uAAAAABJRU5ErkJggg=="],
  ["pal_trns.png", true, "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAEAQMAAACTPww9AAAAA1BMVEUAAACnej3aAAAAAXRSTlMAQObYZgAAAAtJREFUeJxjYIAAAAAIAAG3WHOVAAAAAElFTkSuQmCC"],
  ["la.png", true, "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAQAAAAD+Fb1AAAAC0lEQVR4nGNgIAwAACQAAbZm3wQAAAAASUVORK5CYII="],
  ["a.jpg", false, "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAEAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD5/ooooA//2Q=="],
  ["rgba_lossless.webp", true, "UklGRhoAAABXRUJQVlA4TA0AAAAvA8AAEAcQERGIiP4HAA=="],
  ["rgba_lossy.webp", true, "UklGRkgAAABXRUJQVlA4WAoAAAAQAAAAAwAAAwAAQUxQSAkAAAABBxAREYiI/gcAVlA4IBgAAAAwAQCdASoEAAQAAUAmJaQAA3AA/v02aAA="],
  ["rgb_lossy.webp", false, "UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoEAAQAAUAmJaQAA3AA/v02aAA="],
  ["t.gif", true, "R0lGODlhBAAEAIAAAAAAAAAAACH5BAEAAAAALAAAAAAEAAQAAAgJAAEIHEiwIICAADs="],
  ["o.gif", false, "R0lGODdhBAAEAIAAAAAAAAAAACwAAAAABAAEAAAICQABCBxIsCCAgAA7"],
  ["a.bmp", false, "Qk1mAAAAAAAAADYAAAAoAAAABAAAAAQAAAABABgAAAAAADAAAADEDgAAxA4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"],
  ["a.tif", null, "SUkqAAgAAAAKAAABBAABAAAABAAAAAEBBAABAAAABAAAAAIBAwADAAAAhgAAAAMBAwABAAAAAQAAAAYBAwABAAAAAgAAABEBBAABAAAAjAAAABUBAwABAAAAAwAAABYBBAABAAAABAAAABcBBAABAAAAMAAAABwBAwABAAAAAQAAAAAAAAAIAAgACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="],
];
ok("util: transparency check for png, gif, webp, jpeg, bmp, tiff", () => {
  alphaFixtures.forEach(function (f) {
    const buf = Buffer.from(f[2], "base64");
    assert.strictEqual(U.hasAlpha(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length)), f[1], f[0]);
  });
  assert.strictEqual(U.hasAlpha(new ArrayBuffer(4)), false);
});

(async () => {
  // resolve: original (maxWidth 0) is direct; 4000px jpeg at max 1920 asks the API for a 1920 render; svg always renders
  assert.strictEqual(await c.items[0].resolve(0), "https://upload.wikimedia.org/PB170.jpg");
  assert.strictEqual(await c.items[0].resolve(3840 + 500), "https://upload.wikimedia.org/PB170.jpg");
  let asked = null;
  global.fetch = async (url, o) => { asked = { url, o }; return { ok: true, json: async () => ({ query: { pages: { "111": { imageinfo: [{ thumburl: "https://upload.wikimedia.org/thumb/render.jpg" }] } } } }) }; };
  assert.strictEqual(await c.items[0].resolve(1920), "https://upload.wikimedia.org/thumb/render.jpg");
  assert.ok(/iiurlwidth=1920/.test(asked.url) && /titles=File%3AMacintosh%20PowerBook%20170\.jpg/.test(asked.url) && /origin=\*/.test(asked.url), asked.url);
  assert.ok(asked.o.headers["Api-User-Agent"]);
  asked = null;
  await c.items[1].resolve(0);
  assert.ok(/iiurlwidth=3840/.test(asked.url), "svg original renders at 3840");
  n++; console.log("ok  commons resolve paths");

  // search URL construction
  global.fetch = async (url) => { asked = url; return { ok: true, json: async () => commons }; };
  await P.list[1].search("PowerBook 170", 30);
  assert.ok(asked.includes("gsrsearch=PowerBook%20170%20filetype%3Abitmap%7Cdrawing") && asked.includes("gsroffset=30") && asked.includes("gsrnamespace=6"), asked);
  n++; console.log("ok  commons search url");

  const ov = t.parseOpenverse({ result_count: 50, page_count: 3, results: [
    { id: "u1", title: "PowerBook", creator: "blakespot", license: "by", license_version: "2.0", license_url: "https://creativecommons.org/licenses/by/2.0/", url: "https://live.staticflickr.com/a.jpg", thumbnail: "https://api.openverse.org/v1/images/u1/thumb/", foreign_landing_url: "https://flickr.com/x", width: 1024, height: 768, source: "flickr" },
    { id: "u2", title: null, license: "cc0", license_version: "1.0", url: "https://x/y.png" }] }, 1);
  assert.strictEqual(ov.next, 2); assert.strictEqual(ov.items[0].license, "CC BY 2.0"); assert.strictEqual(ov.items[1].license, "CC0");
  assert.strictEqual(ov.items[1].title, "Untitled"); assert.strictEqual(ov.items[1].thumb, "https://x/y.png");
  assert.strictEqual(t.parseOpenverse({ page_count: 3, results: [] }, 3).next, null);
  n++; console.log("ok  openverse parse and paging");

  const f = t.pickArchiveFile([{ name: "__ia_thumb.jpg", format: "Item Tile", source: "original", size: "9000" },
    { name: "scan_thumb.jpg", format: "JPEG Thumb", source: "derivative", size: "100" }, { name: "scan.jp2", format: "JPEG 2000", source: "original", size: "9999999" },
    { name: "small.jpg", format: "JPEG", source: "original", size: "500" }, { name: "big photo.jpeg", format: "JPEG", source: "original", size: "70000" },
    { name: "deriv.png", format: "PNG", source: "derivative", size: "999999" }, { name: "meta.xml", format: "Metadata", source: "original" }]);
  assert.strictEqual(f.name, "small.jpg", "the first image is the one the item picture shows, not the largest");
  assert.strictEqual(t.pickArchiveFile([{ name: "a.pdf", format: "PDF" }]), null);
  assert.strictEqual(t.archiveDownloadUrl("my-item", "dir/big photo (1).jpeg"), "https://archive.org/download/my-item/dir/big%20photo%20(1).jpeg");
  const ar = t.parseArchive({ response: { numFound: 61, docs: [{ identifier: "x1", title: ["T"], creator: ["A", "B"] }, { identifier: "x2" }] } }, 2, 30);
  assert.strictEqual(ar.next, 3); assert.strictEqual(ar.items[0].author, "A, B"); assert.strictEqual(ar.items[1].title, "x2");
  assert.strictEqual(t.parseArchive({ response: { numFound: 60, docs: [] } }, 2, 30).next, null);
  n++; console.log("ok  archive file pick, url, paging");

  // An upload and the copies made from it are one image; a JP2 upload is represented by its JPEG copy.
  const im = t.archiveImages([{ name: "a.jpg", format: "JPEG", source: "derivative", original: "a.tif" }, { name: "a.tif", format: "TIFF", source: "original" },
    { name: "a_thumb.jpg", format: "JPEG Thumb", source: "derivative", original: "a.tif" }, { name: "b.jp2", format: "JPEG 2000", source: "original" },
    { name: "b.jpg", format: "JPEG", source: "derivative", original: "b.jp2" }, { name: "b.png", format: "PNG", source: "derivative", original: "b.jp2" },
    { name: "history/files/a.tif.~1~", format: "TIFF", source: "original" }, { name: "v.thumbs/v_000001.jpg", format: "Thumbnail", source: "derivative", original: "v.mp4" },
    { name: "song.png", format: "PNG", source: "derivative", original: "song.mp3" }, { name: "song_spectrogram.png", format: "Spectrogram", source: "derivative", original: "song.mp3" }]);
  assert.deepStrictEqual(im.map(i => i.file.name + ">" + i.thumb.name), ["a.tif>a_thumb.jpg", "b.jpg>b.png"]);

  // An item with many images becomes one result per image; picture and download are the same file.
  const files = [];
  for (let i = 1; i <= 12; i++) {
    const nm = (i === 12 ? "crab nebula" : "sky " + i);
    files.push({ name: nm + ".jpg", format: "JPEG", source: "original", size: String(i) }, { name: nm + "_thumb.jpg", format: "JPEG Thumb", source: "derivative", original: nm + ".jpg" });
  }
  const realFetch = global.fetch;
  const urls = [];
  let metaOk = true;
  global.fetch = async function (url) {
    urls.push(url);
    if (url.includes("advancedsearch")) return { ok: true, json: async () => ({ response: { numFound: 3, docs: [{ identifier: "one", title: "One", files_count: 7 }, { identifier: "col", title: "Set", files_count: 30 }, { identifier: "vid", title: "Video", files_count: 14 }] } }) };
    if (!metaOk) return { ok: false, status: 503 };
    return { ok: true, json: async () => ({ files: url.endsWith("/col") ? files : [{ name: "v.mp4", format: "MPEG4", source: "original" }] }) };
  };
  try {
    const p1 = await t.archive.search("Crab", null);
    assert.ok(urls[0].includes("files_count"));
    assert.strictEqual(urls.length, 3, "small items need no extra request");
    assert.strictEqual(p1.items.length, 11);   // One, then 10 of 12; the video item is dropped
    assert.strictEqual(p1.items[1].title, "crab nebula (Set)", "file names matching the search come first");
    assert.strictEqual(p1.items[1].thumb, "https://archive.org/download/col/crab%20nebula_thumb.jpg");
    assert.strictEqual(await p1.items[1].resolve(), "https://archive.org/download/col/crab%20nebula.jpg");
    assert.strictEqual(p1.items[1].pageUrl, "https://archive.org/details/col/crab%20nebula.jpg");
    const p2 = await t.archive.search("Crab", p1.next);
    assert.deepStrictEqual(p2.items.map(i => i.title), ["sky 10 (Set)", "sky 11 (Set)"]);
    assert.strictEqual(p2.next, null);
    assert.strictEqual(urls.length, 3, "held images need no request");
    metaOk = false;
    assert.deepStrictEqual((await t.archive.search("Crab", null)).items.map(i => i.id), ["archive:one", "archive:col", "archive:vid"]);

    // Small items: one with no picture file is dropped, an unusual format name is checked, not guessed.
    const small = { empty: ["Metadata"], odd: ["Metadata", "pjpeg"], wave: ["VBR MP3", "PNG"], plain: ["JPEG", "JPEG Thumb"] };
    const has = { empty: [{ name: "empty_meta.xml", format: "Metadata", source: "original" }], odd: [{ name: "odd.jpg", format: "pjpeg", source: "original" }],
      wave: [{ name: "s.mp3", format: "VBR MP3", source: "original" }, { name: "s.png", format: "PNG", source: "derivative", original: "s.mp3" }] };
    const looked = [];
    global.fetch = async function (url) {
      if (url.includes("advancedsearch")) return { ok: true, json: async () => ({ response: { numFound: 4, docs: Object.keys(small).map(k => ({ identifier: k, files_count: 6, format: small[k] })) } }) };
      const id = url.split("/").pop(); looked.push(id);
      return { ok: true, json: async () => ({ files: has[id] }) };
    };
    assert.deepStrictEqual((await t.archive.search("Crab", null)).items.map(i => i.id), ["archive:odd", "archive:plain"]);
    assert.deepStrictEqual(looked, ["empty", "odd", "wave"], "an ordinary picture needs no extra request");
  } finally { global.fetch = realFetch; }
  n++; console.log("ok  archive items with many images");

  const br = t.parseBrave({ type: "images", results: [{ title: "PB", url: "https://a.com/p", source: "a.com", thumbnail: { src: "https://imgs.search.brave.com/t" }, properties: { url: "https://a.com/i.jpg", width: 1920, height: 1080 } }, { title: "nothumb" }] });
  assert.strictEqual(br.items.length, 1); assert.strictEqual(await br.items[0].resolve(), "https://a.com/i.jpg");
  const B = P.list[4]; B.setKey("");
  await assert.rejects(B.search("x"), /API key/);
  B.setKey(" abc "); global.fetch = async (url, o) => { asked = { url, o }; return { ok: true, status: 200, json: async () => ({ results: [] }) }; };
  await B.search("power book"); assert.strictEqual(asked.o.headers["X-Subscription-Token"], "abc"); assert.ok(asked.url.includes("q=power%20book"));
  assert.ok(asked.url.includes("count=200"));
  // One request, shown 50 at a time: later pages come from the cursor, on their own and through All.
  let sent = 0;
  const many = { results: Array.from({ length: 120 }, (_, i) => ({ title: "R" + i, url: "https://a.com/" + i, thumbnail: { src: "https://t/" + i }, properties: { url: "https://a.com/same.jpg" } })) };
  global.fetch = async () => { sent++; return { ok: true, status: 200, json: async () => many }; };
  for (const src of [B, t.makeAll([B])]) {
    sent = 0;
    const pages = [await src.search("x", null)];
    while (pages[pages.length - 1].next !== null) pages.push(await src.search("x", pages[pages.length - 1].next));
    assert.deepStrictEqual(pages.map(p => p.items.length), [50, 50, 20]);
    assert.strictEqual(new Set([].concat(...pages.map(p => p.items.map(it => it.id)))).size, 120, "ids stay unique across pages");
    assert.strictEqual(sent, 1, "loading more sends no request");
  }
  // Errors name the cause. Brave answers 422, not 401, for a wrong key.
  for (const [status, code, want] of [[422, "SUBSCRIPTION_TOKEN_INVALID", /rejected the API key/], [403, "API_KEY_NOT_GRANTED", /does not include image search/],
    [400, "OPTION_NOT_IN_PLAN", /does not include image search/], [402, "CREDIT_EXHAUSTED", /credit is used up/], [402, "USAGE_LIMIT_EXCEEDED", /monthly limit/],
    [429, "QUOTA_LIMITED", /monthly limit/], [429, "RATE_LIMITED", /at once/], [500, null, /^HTTP 500 from Brave Search$/]]) {
    global.fetch = async () => ({ ok: false, status, json: async () => { if (!code) throw new Error("not JSON"); return { error: { code } }; } });
    await assert.rejects(B.search("x"), e => want.test(e.message), status + " " + code);
  }
  n++; console.log("ok  brave parse, key handling, paging, errors");

  // util
  assert.deepStrictEqual(U.fileType("image/jpeg; charset=x", "u"), { ext: ".jpg", mime: "image/jpeg" });
  assert.deepStrictEqual(U.fileType("image/webp", "u.jpg"), { ext: ".webp", mime: "image/webp" });
  assert.strictEqual(U.fileType("image/svg+xml", "a.svg"), null);
  assert.strictEqual(U.fileType("image/avif", "a.jpg"), null);
  assert.strictEqual(U.fileType("text/html", "a.jpg"), null);
  assert.deepStrictEqual(U.fileType("application/octet-stream", "https://x/a.b/Photo.JPEG?x=1.png"), { ext: ".jpg", mime: "image/jpeg" });
  assert.deepStrictEqual(U.fileType("", "https://x/scan.tiff"), { ext: ".tif", mime: "image/tiff" });
  assert.strictEqual(U.fileType("", "https://x/noext"), null);
  assert.strictEqual(U.slug("  Macintosh PowerBook 170 (1991) / Apple!  "), "macintosh-powerbook-170-1991-apple");
  assert.strictEqual(U.slug("日本語"), "image");
  assert.ok(U.slug("a".repeat(49) + " bcd").length <= 50 && !/-$/.test(U.slug("a".repeat(49) + " bcd")));
  assert.strictEqual(U.fileName("Power Book", "commons", ".jpg", "abc123"), "power-book_commons_abc123.jpg");
  assert.strictEqual(U.fileUri("/Users/editor/My Media/B roll #2/a.jpg"), "file:///Users/editor/My%20Media/B%20roll%20%232/a.jpg");
  assert.strictEqual(U.fileUri("C:\\Users\\editor\\Média\\a.jpg"), "file:///C:/Users/editor/M%C3%A9dia/a.jpg");
  const payload = JSON.parse(U.dragPayload([{ name: "a.jpg", mime: "image/jpeg", path: "/tmp/a.jpg", status: "ready" }]));
  assert.deepStrictEqual(payload, { version: "1.0.0", items: [{ name: "a.jpg", content_type: "image/jpeg", uri: "file:///tmp/a.jpg" }] });
  const txt = U.creditsText([{ file: "a.jpg", title: "T", author: "A", license: "CC0", source: "S", pageUrl: "https://p" }, { file: "b.jpg", title: "U", author: "", license: "Unknown", source: "Web", pageUrl: "", imageUrl: "https://i" }]);
  assert.ok(txt.includes('a.jpg | "T" by A | CC0 | S | https://p') && txt.includes('b.jpg | "U" | Unknown | Web | https://i'));
  n++; console.log("ok  util: types, names, uris, payload, credits");
  assert.strictEqual(U.projectDir("/Users/editor/Edits/My Doc/My Doc.prproj"), "/Users/editor/Edits/My Doc");
  assert.strictEqual(U.projectDir("C:\\Edits\\Doc\\Doc.PRPROJ"), "C:\\Edits\\Doc");
  assert.strictEqual(U.projectDir("D:\\Doc.prproj"), "D:\\");
  assert.strictEqual(U.projectDir("/Doc.prproj"), "/");
  assert.strictEqual(U.projectDir(""), null);
  assert.strictEqual(U.projectDir(null), null);
  assert.strictEqual(U.projectDir("Untitled"), null);
  assert.strictEqual(U.folderUrl("/Users/editor/Edits/My Doc"), "file:/Users/editor/Edits/My Doc");
  assert.strictEqual(U.folderUrl("C:\\Edits\\Doc"), "file:/C:/Edits/Doc");
  n++; console.log("ok  util: project folder and folder url");

  // All sources: interleaving, per-source cursors, partial and total failure, key-gated sources
  assert.deepStrictEqual(t.interleave([[1, 2, 3], [], ["a"], ["x", "y"]]), [1, "a", "x", 2, "y", 3]);
  assert.deepStrictEqual(P.list.map(p => p.key), ["all", "commons", "openverse", "archive", "brave"]);
  const calls = [];
  const src = (key, pages, opts) => Object.assign({ key, label: key.toUpperCase(), search: async (q, c) => {
    calls.push(key + ":" + JSON.stringify(c));
    const pg = pages[c === null ? 0 : c];
    if (pg instanceof Error) throw pg;
    return { items: pg.map(id => ({ id: key + id })), next: (c === null ? 0 : c) + 1 < pages.length ? (c === null ? 0 : c) + 1 : null };
  } }, opts || {});
  let keyed = false;
  const A = t.makeAll([src("a", [[1, 2], [3]]), src("b", [[1]]), src("c", [new Error("HTTP 429")]),
    src("k", [[9]], { needsKey: true, hasKey: () => keyed })]);
  const p1 = await A.search("q", null);
  assert.deepStrictEqual(p1.items.map(i => i.id), ["a1", "b1", "a2"]);
  assert.deepStrictEqual(p1.next, { a: 1 });
  assert.deepStrictEqual(p1.failed, [{ label: "C", message: "HTTP 429" }]);
  assert.deepStrictEqual(calls, ["a:null", "b:null", "c:null"], "a source without a key is skipped");
  calls.length = 0;
  const p2 = await A.search("q", p1.next);
  assert.deepStrictEqual(p2.items.map(i => i.id), ["a3"]); assert.strictEqual(p2.next, null); assert.deepStrictEqual(p2.failed, []);
  assert.deepStrictEqual(calls, ["a:1"], "only sources with more pages are asked again");
  keyed = true;
  assert.deepStrictEqual((await A.search("q", null)).items.map(i => i.id), ["a1", "b1", "k9", "a2"]);
  await assert.rejects(t.makeAll([src("c", [new Error("HTTP 429")]), src("d", [new Error("refused")])]).search("q", null), /C: HTTP 429; D: refused/);
  const none = await t.makeAll([src("k", [[9]], { needsKey: true, hasKey: () => false })]).search("q", null);
  assert.deepStrictEqual([none.items, none.next], [[], null]);
  n++; console.log("ok  all sources: interleave, cursors, failures");

  // layout and history helpers
  assert.deepStrictEqual(U.tileLayout(344), { cols: 2, tile: 166 });
  assert.deepStrictEqual(U.tileLayout(250), { cols: 2, tile: 119 });
  assert.deepStrictEqual(U.tileLayout(700), { cols: 6, tile: 110 });
  assert.deepStrictEqual(U.tileLayout(100), { cols: 1, tile: 94 });
  assert.strictEqual(U.tileLayout(0), null); assert.strictEqual(U.tileLayout(undefined), null);
  [250, 344, 361, 700, 1203].forEach(w => { const l = U.tileLayout(w); assert.ok(l.cols * (l.tile + 6) <= w && l.tile >= 110, "row fits in " + w); });
  assert.deepStrictEqual(U.fitBox(4000, 3000, 130, 90), { width: 120, height: 90 });
  assert.deepStrictEqual(U.fitBox(3000, 1000, 130, 90), { width: 130, height: 43 });
  assert.deepStrictEqual(U.fitBox(50, 400, 130, 90), { width: 11, height: 90 });
  assert.strictEqual(U.fitBox(0, 0, 130, 90), null); assert.strictEqual(U.fitBox(10, undefined, 130, 90), null);
  assert.deepStrictEqual(U.pushRecent(["a", "B"], "  b   x "), ["b x", "a", "B"]);
  assert.deepStrictEqual(U.pushRecent(["a", "B"], "b"), ["b", "a"]);
  assert.deepStrictEqual(U.pushRecent(["a", 5, "", null, "c"], ""), ["a", "c"]);
  assert.deepStrictEqual(U.pushRecent("junk", "x"), ["x"]);
  assert.deepStrictEqual(U.pushRecent(["1", "2", "3"], "4", 3), ["4", "1", "2"]);
  assert.deepStrictEqual(U.parseStored('{"a":1}', {}), { a: 1 });
  assert.deepStrictEqual(U.parseStored("{broken", []), []); assert.deepStrictEqual(U.parseStored(null, 7), 7); assert.deepStrictEqual(U.parseStored("null", 7), 7);
  n++; console.log("ok  util: tile layout, image fit, recent searches, stored settings");

  // preview helpers
  assert.strictEqual(U.previewHeight(338, 900), 189);
  assert.strictEqual(U.previewHeight(338, 600), 168, "capped at 28% of the panel height");
  assert.strictEqual(U.previewHeight(338, 0), 189, "no cap when the panel height is unknown");
  assert.strictEqual(U.previewHeight(150, 300), 100, "never below 100 px");
  assert.strictEqual(U.previewHeight(0, 900), 0);
  assert.ok(U.previewable("https://upload.wikimedia.org/a/960px-B.jpg"));
  assert.ok(U.previewable("https://x.org/img?id=3"));
  assert.ok(!U.previewable("https://archive.org/download/x/scan.TIF"));
  assert.ok(!U.previewable("https://x.org/a.tiff?dl=1")); assert.ok(!U.previewable("https://x.org/a.bmp")); assert.ok(!U.previewable(""));
  n++; console.log("ok  util: preview size and previewable URLs");

  // thumbnail size steps
  assert.deepStrictEqual(U.THUMB_SIZES.map(t => t.key), ["XS", "S", "M", "L", "XL", "XXL"]);
  assert.strictEqual(U.THUMB_SIZES[U.THUMB_DEFAULT].min, 110, "M keeps the old tile size");
  assert.strictEqual(U.thumbIndex("XL"), 4); assert.strictEqual(U.thumbIndex("huge"), 2); assert.strictEqual(U.thumbIndex(undefined), 2);
  assert.strictEqual(U.thumbStep(2, 1), 3); assert.strictEqual(U.thumbStep(0, -1), 0); assert.strictEqual(U.thumbStep(5, 1), 5);
  // columns at a typical docked width (338 px): XS 4, S 3, M 2, L 2, XL 1, XXL 1
  assert.deepStrictEqual(U.THUMB_SIZES.map(t => U.tileLayout(338, t.min).cols), [4, 3, 2, 2, 1, 1]);
  assert.deepStrictEqual(U.THUMB_SIZES.map(t => U.tileLayout(798, t.min).cols), [11, 8, 6, 5, 3, 2], "all distinct when wide");
  assert.strictEqual(U.thumbStepVisible(2, 1, 338), 4, "L looks like M at 338, so it is skipped");
  assert.strictEqual(U.thumbStepVisible(4, 1, 338), 4, "XXL looks like XL: no step");
  assert.strictEqual(U.thumbStepVisible(2, -1, 338), 1);
  assert.strictEqual(U.thumbStepVisible(0, -1, 338), 0);
  assert.strictEqual(U.thumbStepVisible(2, 1, 0), 3, "width unknown: plain step");
  assert.strictEqual(U.thumbStepVisible(2, 1, 798), 3);
  n++; console.log("ok  util: thumbnail size steps");
  // file type from the bytes
  const bytes = (arr, len) => { const u = new Uint8Array(len || 64); u.set(arr); return u.buffer; };
  const chars = str => str.split("").map(c => c.charCodeAt(0));
  assert.deepStrictEqual(U.sniffType(bytes([0xFF, 0xD8, 0xFF, 0xE0])), { ext: ".jpg", mime: "image/jpeg" });
  assert.deepStrictEqual(U.sniffType(bytes([0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10])), { ext: ".png", mime: "image/png" });
  assert.deepStrictEqual(U.sniffType(bytes(chars("GIF89a"))), { ext: ".gif", mime: "image/gif" });
  assert.deepStrictEqual(U.sniffType(bytes(chars("RIFF\0\0\0\0WEBPVP8 "))), { ext: ".webp", mime: "image/webp" });
  assert.deepStrictEqual(U.sniffType(bytes([0x49, 0x49, 42, 0])), { ext: ".tif", mime: "image/tiff" });
  assert.deepStrictEqual(U.sniffType(bytes([0x4D, 0x4D, 0, 42])), { ext: ".tif", mime: "image/tiff" });
  assert.deepStrictEqual(U.sniffType(bytes(chars("BM\x36\x10\0\0\0\0\0\0"))), { ext: ".bmp", mime: "image/bmp" });
  assert.deepStrictEqual(U.sniffType(bytes(chars("\0\0\0\x20ftypavif"))), { unsupported: "AVIF" });
  assert.deepStrictEqual(U.sniffType(bytes(chars("\0\0\0\x18ftypheic"))), { unsupported: "HEIC" });
  assert.deepStrictEqual(U.sniffType(bytes(chars("<?xml version=\"1.0\"?><svg"))), { unsupported: "SVG or XML" });
  assert.deepStrictEqual(U.sniffType(bytes(chars("\n <!DOCTYPE html><html>"))), { unsupported: "a web page, not an image" });
  assert.strictEqual(U.sniffType(new ArrayBuffer(5000)), null, "unknown bytes: the header decides");
  assert.strictEqual(U.sniffType(bytes([0xFF, 0xD8, 0xFF], 4)), null, "too short to tell");
  n++; console.log("ok  util: file type from the bytes");

  // entities are decoded once
  assert.strictEqual(P._test.stripHtml("<b>Tom &amp; Jerry</b> &amp;lt;3 &quot;x&quot;"), "Tom & Jerry &lt;3 \"x\"");
  n++; console.log("ok  stripHtml decodes entities once");
  console.log("\n" + n + " test groups passed");
})().catch(e => { console.error("FAIL", e); process.exit(1); });
