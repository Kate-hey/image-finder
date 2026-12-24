// Runs inside JavaScriptCore, after the native side has defined:
//   providersModule, utilModule   exports of ../src/providers.js and ../src/util.js
//   nativeFetch(url, headersJson, callback(status, body, error))
// Exposes ImageFinder, which passes only strings and plain callbacks across to Swift.
(function (root) {
  "use strict";
  const AGENT = "ImageFinderFinalCut/1.1.0 (Final Cut Pro image search panel)";

  root.fetch = function (url, options) {
    const headers = {};
    const given = (options && options.headers) || {};
    Object.keys(given).forEach(function (k) {
      // providers.js names the Premiere panel here; identify this app instead.
      headers[k] = k.toLowerCase() === "api-user-agent" ? AGENT : given[k];
    });
    return new Promise(function (resolve, reject) {
      root.nativeFetch(String(url), JSON.stringify(headers), function (status, body, error) {
        if (error) { reject(new Error(error)); return; }
        resolve({
          ok: status >= 200 && status < 300,
          status: status,
          text: function () { return Promise.resolve(body); },
          json: function () { return Promise.resolve().then(function () { return JSON.parse(body); }); }
        });
      });
    });
  };

  const providers = root.providersModule.select([]);
  const util = root.utilModule;
  let items = {};
  const pinned = {};    // downloaded items, kept across searches so they can be fetched again
  let current = null;   // { provider, query, next, run }
  let run = 0;

  function message(e) { return (e && e.message) ? e.message : String(e); }

  function load(cursor, done) {
    const mine = current;
    mine.provider.search(mine.query, cursor).then(function (out) {
      if (mine !== current) return;                // a newer search replaced this one
      mine.next = out.next === undefined ? null : out.next;
      const fresh = out.items.filter(function (it) { return !items[it.id]; });
      fresh.forEach(function (it) { items[it.id] = it; });
      done(null, JSON.stringify({
        items: fresh.map(function (it) {
          return {
            id: it.id, title: it.title || "Untitled", source: it.source, sourceKey: it.sourceKey,
            thumb: it.thumb || "", pageUrl: it.pageUrl || "", author: it.author || "",
            license: it.license || "", width: it.width || 0, height: it.height || 0
          };
        }),
        more: mine.next !== null,
        failed: (out.failed || []).map(function (f) { return f.label + ": " + f.message; })
      }));
    }).catch(function (e) { if (mine === current) done(message(e), null); });
  }

  root.ImageFinder = {
    agent: AGENT,
    sources: function () {
      return JSON.stringify(providers.map(function (p) {
        return { key: p.key, label: p.label, note: p.note || "", needsKey: !!p.needsKey,
                 supportsTransparent: !!p.supportsTransparent, keyUrl: p.keyUrl || "",
                 keySteps: (p.keySteps || []).join("\n"), keyUse: p.keyUse || "" };
      }));
    },
    setKey: function (key) {
      providers.forEach(function (p) { if (p.setKey) p.setKey(key); });
    },
    // The filter applies only while the chosen source supports it, as in the Premiere panel.
    setTransparentOnly: function (on, sourceKey) {
      const chosen = providers.filter(function (p) { return p.key === sourceKey; })[0];
      const apply = !!on && !!chosen && !!chosen.supportsTransparent;
      providers.forEach(function (p) { if (p.setTransparentOnly) p.setTransparentOnly(apply); });
    },
    pin: function (id) { if (items[id]) pinned[id] = items[id]; },
    thumbSizes: function () { return JSON.stringify(util.THUMB_SIZES); },
    thumbDefault: function () { return util.THUMB_DEFAULT; },
    // Tile width in px for a results area of this width, or 0 when the width is not known.
    tileWidth: function (width, minTile, gap) {
      const l = util.tileLayout(width, minTile, gap);
      return l ? l.tile : 0;
    },
    previewable: function (url) { return util.previewable(url); },
    cutoutName: function (name) { return util.cutoutName(name); },
    search: function (key, query, done) {
      const provider = providers.filter(function (p) { return p.key === key; })[0] || providers[0];
      items = {};
      current = { provider: provider, query: query, next: null, run: ++run };
      load(null, done);
    },
    more: function (done) {
      if (!current || current.next === null) { done("No more results", null); return; }
      load(current.next, done);
    },
    resolve: function (id, maxWidth, done) {
      const item = items[id] || pinned[id];
      if (!item) { done("That result is no longer in the list", null); return; }
      item.resolve(maxWidth).then(function (url) {
        if (!url) throw new Error("The source gave no file address");
        done(null, url);
      }).catch(function (e) { done(message(e), null); });
    },
    // head: the first 64 bytes as an array of numbers. Returns ".jpg" and similar, or "" when the
    // file is not one the Premiere panel accepts (the native side then tries to convert it).
    fileExt: function (head, contentType, url) {
      const sniffed = util.sniffType(new Uint8Array(head).buffer);
      if (sniffed) return sniffed.ext || "";
      const t = util.fileType(contentType, url);
      return t ? t.ext : "";
    },
    creditLine: function (json) { return util.creditsText([JSON.parse(json)]).trim().split("\n").pop(); },
    fileName: function (title, sourceKey, ext) { return util.fileName(title, sourceKey, ext); }
  };
})(globalThis);
