// Live test of the providers, with fetch shimmed onto curl (the sandbox reaches the web through a proxy).
const { execFileSync } = require("child_process");
const fs = require("fs");
global.fetch = async function (url, opts) {
  const args = ["-s", "-m", "30", "-L", "-g", "-o", require("os").tmpdir() + "/image-finder-body.bin", "-w", "%{http_code} %{content_type}",
    "-A", "ImageFinderPremierePanel/1.0 (personal editing tool; test run)"];
  const h = (opts && opts.headers) || {};
  Object.keys(h).forEach(k => args.push("-H", k + ": " + h[k]));
  args.push(url);
  const out = execFileSync("curl", args).toString();
  const status = parseInt(out, 10); const ct = out.slice(out.indexOf(" ") + 1);
  const body = fs.readFileSync(require("os").tmpdir() + "/image-finder-body.bin");
  return { ok: status >= 200 && status < 300, status, headers: { get: () => ct },
    json: async () => JSON.parse(body.toString()), text: async () => body.toString(),
    arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) };
};
const providers = require("../src/providers.js");
const util = require("../src/util.js");
(async () => {
  for (const p of providers.list) {
    try {
      const out = await p.search(process.argv[2] || "Macintosh PowerBook 170", null);
      console.log("\n== " + p.label + ": " + out.items.length + " items, next=" + out.next);
      for (const it of out.items.slice(0, 3)) console.log("  ", JSON.stringify({ t: it.title.slice(0, 40), a: (it.author||"").slice(0, 30), l: it.license, w: it.width, thumb: it.thumb.slice(0, 70) }));
      if (out.items.length) {
        const it = out.items[0];
        const url = await it.resolve(1920);
        const res = await fetch(url);
        const type = util.fileType(res.headers.get("content-type"), url);
        const buf = await res.arrayBuffer();
        console.log("   download:", res.status, res.headers.get("content-type"), buf.byteLength + " bytes", JSON.stringify(type), util.fileName(it.title, it.sourceKey, type ? type.ext : "", "abc123"));
        console.log("   url:", url.slice(0, 110));
      }
      if (out.next !== null) { const o2 = await p.search(process.argv[2] || "Macintosh PowerBook 170", out.next); console.log("   page 2:", o2.items.length, "items; first differs:", o2.items[0] && o2.items[0].id !== out.items[0].id); }
    } catch (e) { console.log("\n== " + p.label + " FAILED: " + e.message); }
  }
})();
