// Search providers. Each one exposes:
//   search(query, cursor) -> Promise<{ items, next }>   (next is null when there are no more pages)
// Each item has a resolve(maxWidth) -> Promise<url> that returns the file to download.
// No Premiere or UXP specific code lives here, so this file can be tested in Node.

// Wikimedia asks API clients to identify the app and give a way to reach its maintainer
// (https://foundation.wikimedia.org/wiki/Policy:User-Agent_policy). Set APP_CONTACT to a
// project URL or support address before distributing a build; it is empty until one exists.
const APP_CONTACT = "";
const UA_HEADERS = { "Api-User-Agent": "ImageFinderPremierePanel/1.0 (Premiere Pro image search panel" + (APP_CONTACT ? "; " + APP_CONTACT : "") + ")" };

function qs(params) {
  const parts = [];
  Object.keys(params).forEach(function (k) {
    const v = params[k];
    if (v === undefined || v === null) return;
    parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(v)));
  });
  return parts.join("&");
}

function stripHtml(s) {
  if (!s) return "";
  return String(s)
    .replace(/<[^>]*>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")              // last, so "&amp;lt;" stays the text "&lt;"
    .replace(/\s+/g, " ")
    .trim();
}

async function getJson(url, headers) {
  const res = await fetch(url, headers ? { headers: headers } : undefined);
  if (!res.ok) throw new Error("HTTP " + res.status + " from " + url.split("?")[0]);
  return res.json();
}

// ---------------------------------------------------------------- Wikimedia Commons

// Wikimedia only serves thumbnails at a fixed set of widths.
const COMMONS_STEPS = [330, 500, 960, 1280, 1920, 3840];
const COMMONS_DIRECT = ["image/jpeg", "image/png", "image/gif", "image/webp", "image/tiff"];
const COMMONS_API = "https://commons.wikimedia.org/w/api.php";

function commonsStep(maxWidth) {
  for (let i = 0; i < COMMONS_STEPS.length; i++) {
    if (COMMONS_STEPS[i] >= maxWidth) return COMMONS_STEPS[i];
  }
  return COMMONS_STEPS[COMMONS_STEPS.length - 1];
}

function parseCommons(data) {
  const pages = (data && data.query && data.query.pages) || {};
  const list = Object.keys(pages).map(function (k) { return pages[k]; });
  list.sort(function (a, b) { return (a.index || 0) - (b.index || 0); });
  const items = [];
  list.forEach(function (p) {
    const ii = p.imageinfo && p.imageinfo[0];
    if (!ii || !ii.thumburl) return;
    const meta = ii.extmetadata || {};
    const val = function (k) { return meta[k] ? stripHtml(meta[k].value) : ""; };
    const title = String(p.title || "").replace(/^File:/, "").replace(/\.[A-Za-z0-9]+$/, "");
    const item = {
      id: "commons:" + p.pageid,
      source: "Wikimedia Commons",
      sourceKey: "commons",
      title: title,
      thumb: ii.thumburl,
      pageUrl: ii.descriptionurl || "",
      author: val("Artist") || val("Credit"),
      license: val("LicenseShortName") || "See source page",
      licenseUrl: val("LicenseUrl"),
      width: ii.width || 0,
      height: ii.height || 0
    };
    item.resolve = function (maxWidth) {
      const direct = COMMONS_DIRECT.indexOf(ii.mime) !== -1;
      if (direct && (!maxWidth || ii.width <= maxWidth)) return Promise.resolve(ii.url);
      // Ask Commons to render a scaled copy (also converts SVG and other formats to PNG or JPEG).
      const w = commonsStep(maxWidth || 3840);
      if (direct && ii.width <= w) return Promise.resolve(ii.url);
      const url = COMMONS_API + "?" + qs({
        action: "query", format: "json", origin: "*", titles: p.title,
        prop: "imageinfo", iiprop: "url", iiurlwidth: w
      });
      return getJson(url, UA_HEADERS).then(function (d) {
        const pg = d.query && d.query.pages;
        const first = pg && pg[Object.keys(pg)[0]];
        const info = first && first.imageinfo && first.imageinfo[0];
        if (!info || !info.thumburl) throw new Error("Commons did not return a scaled image");
        return info.thumburl;
      });
    };
    items.push(item);
  });
  const next = data && data.continue && data.continue.gsroffset !== undefined ? data.continue.gsroffset : null;
  return { items: items, next: next };
}

const commons = {
  key: "commons",
  label: "Commons",
  note: "",
  search: function (query, cursor) {
    const url = COMMONS_API + "?" + qs({
      action: "query", format: "json", origin: "*",
      generator: "search", gsrsearch: query + " filetype:bitmap|drawing",
      gsrnamespace: 6, gsrlimit: 30, gsroffset: cursor || 0,
      prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: 330,
      iiextmetadatafilter: "LicenseShortName|LicenseUrl|Artist|Credit"
    });
    return getJson(url, UA_HEADERS).then(parseCommons);
  }
};

// ---------------------------------------------------------------- Openverse

function parseOpenverse(data, page) {
  const items = ((data && data.results) || []).map(function (r) {
    let lic = r.license ? ("CC " + String(r.license).toUpperCase()) : "See source page";
    if (r.license === "cc0") lic = "CC0";
    if (r.license === "pdm") lic = "Public Domain Mark";
    if (r.license_version && r.license !== "cc0" && r.license !== "pdm") lic += " " + r.license_version;
    const item = {
      id: "openverse:" + r.id,
      source: "Openverse" + (r.source ? " (" + r.source + ")" : ""),
      sourceKey: "openverse",
      title: r.title || "Untitled",
      thumb: r.thumbnail || r.url,
      pageUrl: r.foreign_landing_url || "",
      author: r.creator || "",
      license: lic,
      licenseUrl: r.license_url || "",
      width: r.width || 0,
      height: r.height || 0
    };
    item.resolve = function () { return Promise.resolve(r.url); };
    return item;
  });
  const more = data && data.page_count && page < data.page_count;
  return { items: items, next: more ? page + 1 : null };
}

const openverse = {
  key: "openverse",
  label: "Openverse",
  note: "",
  search: function (query, cursor) {
    const page = cursor || 1;
    const url = "https://api.openverse.org/v1/images/?" + qs({ q: query, page: page, page_size: 20 });
    return getJson(url).then(function (d) { return parseOpenverse(d, page); });
  }
};

// ---------------------------------------------------------------- Internet Archive

const IA_OK = /^(jpeg|png|tiff|gif|jpg)$/i;
const IA_PICTURE = /\.(jpe?g|jp2|jpx|j2k|png|gif|tiff?|bmp|webp|heic|psd)$/i;
const IA_EXPAND_FILES = 10;  // items with at least this many files are listed image by image
const IA_PER_ITEM = 10;      // images shown per item and page; the rest follow on later pages

// The separate images in an item, in the item's own order: [{ file, thumb }].
// Copies the Archive made from an uploaded image (JPEG of a TIFF, thumbnails) count as that image.
function archiveImages(files) {
  const list = (files || []).filter(function (f) { return f && f.name && !/^history\//.test(f.name); });
  const usable = list.filter(function (f) {
    if (/thumb/i.test(f.name)) return false;
    if (/^jpeg 2000$/i.test(f.format || "")) return false; // Premiere does not read JP2 stills
    // Waveforms, spectrograms and frames made from sound or video files are not pictures of the item.
    if (f.source !== "original" && f.original && !IA_PICTURE.test(f.original)) return false;
    return IA_OK.test(f.format || "") || /\.(jpe?g|png|gif|tiff?)$/i.test(f.name);
  });
  const copies = {};           // "/" + upload name -> files made from it
  list.forEach(function (f) { if (f.original) (copies["/" + f.original] = copies["/" + f.original] || []).push(f); });
  const originals = {};
  usable.forEach(function (f) { if (f.source === "original") originals["/" + f.name] = true; });
  const seen = {};
  const images = [];
  usable.forEach(function (f) {
    if (f.source !== "original" && f.original) {
      // A copy of an upload that is itself usable, or a second copy of one that is not.
      if (originals["/" + f.original] || seen["/" + f.original]) return;
      seen["/" + f.original] = true;
    }
    const root = f.source !== "original" && f.original ? f.original : f.name;
    const made = (copies["/" + root] || []).filter(function (c) { return c.name !== f.name; });
    const small = made.filter(function (c) { return /^jpeg thumb$/i.test(c.format || ""); })[0] ||
      made.filter(function (c) { return /\.(jpe?g|png|gif)$/i.test(c.name); })[0];
    images.push({ file: f, thumb: small || f });
  });
  return images;
}

// The Archive's item picture is made from the first image, so that is the one to download.
// (Checked live on 22 items with several images on 2026-12-24.) Uploads come before stray copies.
function pickArchiveFile(files) {
  const images = archiveImages(files);
  const first = images.filter(function (i) { return i.file.source === "original"; })[0] || images[0];
  return first ? first.file : null;
}

function archiveDownloadUrl(identifier, name) {
  return "https://archive.org/download/" + encodeURIComponent(identifier) + "/" +
    name.split("/").map(encodeURIComponent).join("/");
}

function parseArchive(data, page, rows) {
  const resp = (data && data.response) || {};
  const items = (resp.docs || []).map(function (d) {
    const creator = Array.isArray(d.creator) ? d.creator.join(", ") : (d.creator || "");
    const item = {
      id: "archive:" + d.identifier,
      source: "Internet Archive",
      sourceKey: "archive",
      title: Array.isArray(d.title) ? d.title[0] : (d.title || d.identifier),
      thumb: "https://archive.org/services/img/" + encodeURIComponent(d.identifier),
      pageUrl: "https://archive.org/details/" + encodeURIComponent(d.identifier),
      author: creator,
      license: d.licenseurl ? "See license link" : "Not stated (check source)",
      licenseUrl: d.licenseurl || "",
      width: 0,
      height: 0
    };
    item.resolve = function () {
      return getJson("https://archive.org/metadata/" + encodeURIComponent(d.identifier)).then(function (m) {
        const f = pickArchiveFile(m.files);
        if (!f) throw new Error("This archive item has no JPEG, PNG, GIF or TIFF file");
        return archiveDownloadUrl(d.identifier, f.name);
      });
    };
    return item;
  });
  const more = (resp.numFound || 0) > page * rows;
  return { items: items, next: more ? page + 1 : null };
}

// One result per image of an item, so each picture shown is the file that downloads.
// Images whose file name has more of the search words come first.
function splitArchiveItem(item, identifier, files, query) {
  const words = String(query || "").toLowerCase().split(/[^a-z0-9\u00c0-\uffff]+/).filter(Boolean);
  const score = function (name) {
    const n = name.toLowerCase();
    return words.filter(function (w) { return n.indexOf(w) !== -1; }).length;
  };
  return archiveImages(files).map(function (image, i) {
    return { image: image, score: score(image.file.name), i: i };
  }).sort(function (a, b) { return b.score - a.score || a.i - b.i; }).map(function (e) {
    const name = e.image.file.name;
    const base = name.split("/").pop().replace(/\.[A-Za-z0-9]+$/, "");
    const url = archiveDownloadUrl(identifier, name);
    const out = {};
    Object.keys(item).forEach(function (k) { out[k] = item[k]; });
    out.id = item.id + "/" + name;
    out.title = base + " (" + item.title + ")";
    out.thumb = archiveDownloadUrl(identifier, e.image.thumb.name);
    out.pageUrl = item.pageUrl + "/" + name.split("/").map(encodeURIComponent).join("/");
    out.resolve = function () { return Promise.resolve(url); };
    return out;
  });
}

// True when the search result alone cannot tell that the item is one picture: it holds many files,
// lists no picture format (nothing to download), or lists sound or video (its PNGs may be waveforms).
function needsFileList(d) {
  if ((parseInt(d.files_count, 10) || 0) >= IA_EXPAND_FILES) return true;
  if (!d.format) return false;
  const formats = [].concat(d.format);
  return !formats.some(function (f) { return /^(jpeg|jpg|png|tiff|gif|animated gif)$/i.test(f); }) ||
    formats.some(function (f) { return /mp3|ogg|flac|wave|mpeg|h\.264/i.test(f); });
}

// Replace each item that holds many files with its images. An item with none (videos filed as
// images, empty uploads) is dropped. When the file list cannot be read the item stays as a single result.
// Resolves to one list of results per item.
function expandArchive(docs, items, query) {
  return Promise.all(items.map(function (item, i) {
    const d = docs[i];
    if (!needsFileList(d)) return [item];
    return getJson("https://archive.org/metadata/" + encodeURIComponent(d.identifier)).then(function (m) {
      if (!m || !Array.isArray(m.files)) return [item];
      const split = splitArchiveItem(item, d.identifier, m.files, query);
      return split.length === 1 ? [item] : split;
    }).catch(function () { return [item]; });
  }));
}

// Show up to IA_PER_ITEM results of each list and hold the rest for the next page.
// The cursor is a page number, or { page, held } while images are held (page null: no more pages).
function archivePage(lists, nextPage) {
  const items = [];
  const held = [];
  lists.forEach(function (l) {
    l.slice(0, IA_PER_ITEM).forEach(function (it) { items.push(it); });
    if (l.length > IA_PER_ITEM) held.push(l.slice(IA_PER_ITEM));
  });
  return { items: items, next: held.length ? { page: nextPage, held: held } : nextPage };
}

const archive = {
  key: "archive",
  label: "Internet Archive",
  note: "Searches items of type \"image\". Licensing is often not stated; check the source page.",
  search: function (query, cursor) {
    const held = (cursor && cursor.held) || [];
    const page = cursor && cursor.held ? cursor.page : (cursor || 1);
    if (page === null) return Promise.resolve(archivePage(held, null));
    const rows = 30;
    const url = "https://archive.org/advancedsearch.php?" + qs({
      q: "(" + query + ") AND mediatype:(image)", rows: rows, page: page, output: "json"
    }) + "&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&fl%5B%5D=licenseurl&fl%5B%5D=files_count&fl%5B%5D=format";
    return getJson(url).then(function (d) {
      const out = parseArchive(d, page, rows);
      const docs = (d && d.response && d.response.docs) || [];
      return expandArchive(docs, out.items, query).then(function (lists) {
        return archivePage(lists.concat(held), out.next);
      });
    });
  }
};

// ---------------------------------------------------------------- Brave Search (official API, needs your own key)

// One request returns up to 200 images and there is no paging, so ask for all of them once and
// hand them out a page at a time. Loading more then costs no extra request (Brave bills per request).
const BRAVE_COUNT = 200;
const BRAVE_PAGE = 50;

let braveKey = "";

// `rest` holds the results already received but not shown yet; it is the cursor for the next page.
function bravePage(rest) {
  return { items: rest.slice(0, BRAVE_PAGE), next: rest.length > BRAVE_PAGE ? rest.slice(BRAVE_PAGE) : null };
}

// Codes from Brave's authentication, rate limiting and image search docs. `code` may be "".
function braveError(status, code) {
  if (code === "OPTION_NOT_IN_PLAN" || code === "API_KEY_NOT_GRANTED") return "This Brave key does not include image search. Choose the Search plan in your Brave account";
  if (code === "SUBSCRIPTION_TOKEN_INVALID" || status === 401 || status === 403) return "Brave rejected the API key. Check it in Settings";
  if (code === "USAGE_LIMIT_EXCEEDED" || code === "QUOTA_LIMITED") return "Your Brave key has reached its monthly limit";
  if (status === 402) return "Your Brave credit is used up. Check your balance in your Brave account";
  if (status === 429) return "Too many Brave searches at once. Wait a moment and search again";
  return "HTTP " + status + " from Brave Search" + (code ? " (" + code + ")" : "");
}

function parseBrave(data) {
  const items = ((data && data.results) || []).map(function (r, i) {
    const props = r.properties || {};
    const item = {
      id: "brave:" + i + ":" + String(props.url || r.url || "").slice(-40),
      source: "Brave Search" + (r.source ? " (" + r.source + ")" : ""),
      sourceKey: "brave",
      title: r.title || "Untitled",
      thumb: (r.thumbnail && r.thumbnail.src) || props.url,
      pageUrl: r.url || "",
      author: r.source || "",
      license: "Unknown (check source)",
      licenseUrl: "",
      width: props.width || 0,
      height: props.height || 0
    };
    item.resolve = function () { return Promise.resolve(props.url); };
    return item;
  }).filter(function (it) { return !!it.thumb; });
  return bravePage(items);
}

const brave = {
  key: "brave",
  label: "Brave (web)",
  needsKey: true,
  note: "General web results through the official Brave Search API. Needs your own API key; results carry no license information.",
  // Signup help shown in Settings. Checked against Brave's quickstart and pricing pages 2026-12-24.
  keyUrl: "https://api-dashboard.search.brave.com/register",
  keySteps: [
    "1. Press \"Get a free key\", create a Brave account and confirm your email.",
    "2. On Brave's Plans page, choose Search. A card is required. The plan includes $5 of free credit a month, about 1,000 searches (December 2026).",
    "3. On Brave's API Keys page, press \"Add API Key\". Copy the key, paste it above and press \"Save key\"."
  ],
  keyUse: "Each new search with Brave or All uses your Brave credit. Loading more results does not.",
  setKey: function (k) { braveKey = String(k || "").trim(); },
  hasKey: function () { return !!braveKey; },
  search: async function (query, cursor) {
    if (cursor) return bravePage(cursor);
    if (!braveKey) throw new Error("Enter a Brave Search API key first");
    const url = "https://api.search.brave.com/res/v1/images/search?" + qs({ q: query, count: BRAVE_COUNT, safesearch: "strict" });
    const res = await fetch(url, { headers: { "Accept": "application/json", "X-Subscription-Token": braveKey } });
    if (!res.ok) {
      let code = "";
      try { code = String((await res.json()).error.code || ""); } catch (e) { /* no readable error body */ }
      throw new Error(braveError(res.status, code));
    }
    return parseBrave(await res.json());
  }
};

// ---------------------------------------------------------------- All sources at once

// Take one item from each list in turn, so every source shows up near the top.
function interleave(lists) {
  const out = [];
  let longest = 0;
  lists.forEach(function (l) { if (l.length > longest) longest = l.length; });
  for (let i = 0; i < longest; i++) {
    lists.forEach(function (l) { if (i < l.length) out.push(l[i]); });
  }
  return out;
}

// A provider that queries several others together. Its cursor is an object { providerKey: cursor }
// holding only the sources that still have pages. A source that fails is reported in `failed`
// ([{ label, message }]) and dropped from the following pages; the search only rejects when
// every source failed. Sources that need a key are skipped until one is set.
function makeAll(sources) {
  return {
    key: "all",
    label: "All",
    note: "",
    isAll: true,
    search: async function (query, cursor) {
      const first = cursor === null || cursor === undefined;
      const active = sources.filter(function (p) {
        if (p.needsKey && !p.hasKey()) return false;
        return first || Object.prototype.hasOwnProperty.call(cursor, p.key);
      });
      const settled = await Promise.all(active.map(function (p) {
        return Promise.resolve()
          .then(function () { return p.search(query, first ? null : cursor[p.key]); })
          .then(function (out) { return { p: p, out: out }; },
                function (e) { return { p: p, error: (e && e.message) ? e.message : String(e) }; });
      }));
      const lists = [];
      const failed = [];
      const next = {};
      let more = false;
      settled.forEach(function (r) {
        if (r.error !== undefined) { failed.push({ label: r.p.label, message: r.error }); return; }
        lists.push(r.out.items);
        if (r.out.next !== null && r.out.next !== undefined) { next[r.p.key] = r.out.next; more = true; }
      });
      if (active.length && failed.length === active.length) {
        throw new Error(failed.map(function (f) { return f.label + ": " + f.message; }).join("; "));
      }
      return { items: interleave(lists), next: more ? next : null, failed: failed };
    }
  };
}

const sources = [commons, openverse, archive, brave];
const all = makeAll(sources);

// The source list without the given provider keys, with an "All" entry that covers only those left.
function select(omit) {
  const kept = sources.filter(function (p) { return (omit || []).indexOf(p.key) === -1; });
  return [makeAll(kept)].concat(kept);
}

module.exports = {
  list: [all].concat(sources),
  select: select,
  _test: {
    archiveImages: archiveImages, archive: archive,
    interleave: interleave, makeAll: makeAll,
    qs: qs, stripHtml: stripHtml, parseCommons: parseCommons, parseOpenverse: parseOpenverse,
    parseArchive: parseArchive, pickArchiveFile: pickArchiveFile, archiveDownloadUrl: archiveDownloadUrl,
    parseBrave: parseBrave, braveError: braveError, commonsStep: commonsStep
  }
};
