// Image Finder panel: search, preview, download, drag or place.
// A click previews a result; nothing is saved until the user double-clicks or presses Download.

const providers = require("./src/providers.js");
const util = require("./src/util.js");
const storage = require("./src/storage.js");
const premiere = require("./src/premiere.js");
const cutoutMod = require("./src/cutout.js");
const edition = require("./src/edition.js");

// Sources and cutout models this edition offers (the public build leaves some out).
const sourceList = providers.select(edition.omitSources);
const MODELS = cutoutMod.MODELS.filter(function (m) { return (edition.omitModels || []).indexOf(m.key) === -1; });
const shell = require("uxp").shell;

storage.init({ projectPath: premiere.projectPath, projectDir: util.projectDir, folderUrl: util.folderUrl });

const $ = function (id) { return document.getElementById(id); };

const state = {
  provider: sourceList[0],
  view: "search",       // "search" shows results, "downloads" shows files downloaded this session
  query: "",
  cursor: null,
  items: [],
  busy: false,          // a search or page load is running
  selected: null,       // item
  files: {},            // item.id -> { status: "loading" | "ready" | "failed", path, name, mime, promise, error }
  tiles: {},            // item.id -> [{ el, stateEl, thumb, img, item, where }], one per list the item is shown in
  downloads: [],        // items downloaded this session, oldest first
  recent: [],           // recent queries, newest first
  layout: null,         // { cols, tile } from util.tileLayout, or null for the stylesheet default
  thumb: util.THUMB_DEFAULT,   // index into util.THUMB_SIZES, set with the Thumbnails stepper
  lastClick: { id: null, time: 0 },
  previewLarge: false,  // the preview <img> holds the larger image, not the thumbnail
  previewSeq: 0,        // bumps on each new preview so a late larger image does not replace a newer one
  searchSeq: 0,
  pageFailed: false,    // the last page load failed: scrolling does not retry it, Load more does
  acting: false         // Place, Add to bin or Cut out is running
};

function setStatus(text, isError) {
  const el = $("status");
  el.textContent = text;
  el.className = isError ? "error" : "";
}
function setError(text) { setStatus(text, true); }

function errText(e) { return (e && e.message) ? e.message : String(e); }

function clearChildren(el) { while (el.firstChild) el.removeChild(el.firstChild); }

// Clickable controls are divs with role="button" (native <button> renders as a Spectrum pill
// and ignores styling), so they are activated on click, Enter and Space.
function onActivate(el, fn) {
  el.addEventListener("click", fn);
  el.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (e.preventDefault) e.preventDefault();
    fn(e);
  });
}

// Checkbox rows: the box div carries the checked state in its `checked` property.
function setChecked(id, on) {
  const box = $(id);
  box.checked = !!on;
  box.className = on ? "box on" : "box";
  box.textContent = on ? "\u2713" : "";
}
function bindCheck(rowId, id, onChange) {
  onActivate($(rowId), function () {
    setChecked(id, !$(id).checked);
    onChange();
  });
}

// ---------------------------------------------------------------- remembered settings

const KEY_STORE = "imageFinder.braveKey";
const SETTINGS_STORE = "imageFinder.settings";
const RECENT_STORE = "imageFinder.recent";
const SELECT_IDS = ["size", "track", "mode", "cutmodel"];
const SELECT_VALUES = {
  size: ["1920", "3840", "0"], track: ["0", "1", "2", "3", "4"], mode: ["overwrite", "insert"],
  cutmodel: MODELS.map(function (m) { return m.key; })
};

function recall(key) {
  try { return window.localStorage.getItem(key); } catch (e) { return null; }
}
function remember(key, value) {
  try { window.localStorage.setItem(key, value); } catch (e) { /* storage unavailable */ }
}

function saveSettings() {
  const out = { provider: state.provider.key, trim: !!$("trim").checked, transparent: !!$("transparent").checked,
    thumb: util.THUMB_SIZES[state.thumb].key };
  SELECT_IDS.forEach(function (id) { out[id] = String($(id).value); });
  remember(SETTINGS_STORE, JSON.stringify(out));
}

// The filter only applies while its checkbox is on screen (the current source supports it).
// Otherwise a hidden, remembered tick would silently filter that source's part of "All".
function applyTransparentOnly() {
  const on = !!$("transparent").checked && !!state.provider.supportsTransparent;
  sourceList.forEach(function (p) { if (p.setTransparentOnly) p.setTransparentOnly(on); });
}

// Restore the last source, selects and checkboxes. Values that are no longer valid are ignored.
function loadSettings() {
  const saved = util.parseStored(recall(SETTINGS_STORE), {});
  sourceList.forEach(function (p) { if (p.key === saved.provider) state.provider = p; });
  SELECT_IDS.forEach(function (id) {
    if (SELECT_VALUES[id].indexOf(saved[id]) !== -1) $(id).value = saved[id];
  });
  if (typeof saved.trim === "boolean") setChecked("trim", saved.trim);
  state.thumb = util.thumbIndex(saved.thumb);
  if (typeof saved.transparent === "boolean") {
    setChecked("transparent", saved.transparent);
  }
  applyTransparentOnly();
  state.recent = util.pushRecent(util.parseStored(recall(RECENT_STORE), []), "", 8);
}

function loadKey() {
  const k = recall(KEY_STORE) || "";
  sourceList.forEach(function (p) { if (p.setKey) p.setKey(k); });
  if (k) $("key").value = k;
  renderKeyHelp();
}

// Under the key field: how to get a key while none is saved, what uses its credit once one is.
function renderKeyHelp() {
  const p = sourceList.filter(function (s) { return s.needsKey; })[0];
  if (!p) return;
  const box = $("keytext");
  clearChildren(box);
  (p.hasKey() ? [p.keyUse] : p.keySteps).forEach(function (text) {
    const line = document.createElement("div");
    line.className = "key-line";
    line.textContent = text;
    box.appendChild(line);
  });
  $("getkeyrow").className = p.hasKey() ? "row hidden" : "row";
}

function openKeyPage() {
  const p = sourceList.filter(function (s) { return s.needsKey; })[0];
  shell.openExternal(p.keyUrl).catch(function (e) { setError("Could not open " + p.keyUrl + ": " + errText(e)); });
}

function saveKey() {
  const k = $("key").value.trim();
  remember(KEY_STORE, k);
  sourceList.forEach(function (p) { if (p.setKey) p.setKey(k); });
  renderKeyHelp();
  setStatus(k ? "API key saved on this computer." : "API key cleared.");
}

function showSettings(open) {
  $("settings").className = open ? "" : "hidden";
  $("settingsbtn").className = open ? "btn toggle on" : "btn toggle";
}
function settingsOpen() { return $("settings").className !== "hidden"; }

// ---------------------------------------------------------------- tabs and views

function downloadsLabel() { return "Downloaded (" + state.downloads.length + ")"; }

// Fill the source list once.
function renderSources() {
  const sel = $("source");
  clearChildren(sel);
  sourceList.forEach(function (p) {
    const o = document.createElement("option");
    o.setAttribute("value", p.key);
    o.textContent = p.label;
    sel.appendChild(o);
  });
}

// Bring the source list, the Downloaded button and the notes in line with the current state.
function renderTabs() {
  $("source").value = state.provider.key;
  $("dlbtn").textContent = downloadsLabel();
  $("dlbtn").className = state.view === "downloads" ? "btn toggle on" : "btn toggle";

  const searching = state.view === "search";
  $("note").textContent = searching ? (state.provider.note || "") : "";
  $("transrow").className = searching && state.provider.supportsTransparent ? "" : "hidden";
  renderView();
}

function chooseProvider(p) {
  const changed = state.provider !== p;
  state.provider = p;
  state.view = "search";
  if (changed) {
    // The results and the page cursor belong to the old source, and so does a search in flight.
    state.searchSeq++;
    state.busy = false;
    state.cursor = null;
    state.pageFailed = false;
    clearResults();
    applyTransparentOnly();
  }
  renderTabs();
  if (!changed) return;
  saveSettings();
  if (p.needsKey && !p.hasKey()) {
    showSettings(true);
    setStatus("Enter your " + p.label + " API key in Settings, then search.");
    return;
  }
  if (state.query) runSearch(true, state.query);
}

function showView(view) {
  state.view = view;
  renderTabs();
  $("scroller").scrollTop = 0;
}

// Show the list for the current view, the Load more button and the empty text.
function renderView() {
  const searching = state.view === "search";
  $("results").className = searching ? "tiles" : "tiles hidden";
  $("downloads").className = searching ? "tiles hidden" : "tiles";
  $("more").className = searching && state.items.length && state.cursor !== null ? "btn" : "btn hidden";
  renderRecent();
  let empty = "";
  if (searching && !state.items.length && !state.busy) {
    empty = state.query ? "" : "Type a search above. Click a result to preview it, double-click to download it.";
  }
  if (!searching && !state.downloads.length) empty = "Nothing downloaded yet. Images you download stay listed here while the panel is open.";
  $("empty").textContent = empty;
  $("empty").className = empty ? "empty" : "empty hidden";
}

function renderRecent() {
  const row = $("recent");
  clearChildren(row);
  if (state.view !== "search" || !state.recent.length) { row.className = "recent hidden"; return; }
  row.className = "recent";
  const label = document.createElement("div");
  label.className = "chip-label";
  label.textContent = "Recent:";
  row.appendChild(label);
  state.recent.forEach(function (q) {
    const b = document.createElement("div");
    b.className = "chip";
    b.setAttribute("role", "button");
    b.setAttribute("tabindex", "0");
    b.textContent = q;
    onActivate(b, function () {
      $("query").value = q;
      runSearch(true);
    });
    row.appendChild(b);
  });
}

// Show where the next download goes. Returns the resolved folder info, or null.
async function renderFolder() {
  $("foldermode").value = storage.getMode();
  const warn = $("folderwarn");
  try {
    const f = await storage.resolveFolder();
    $("folder").textContent = f.fallback
      ? f.reason + ". Saving to plugin data folder: " + f.folder.nativePath
      : "Saving to: " + f.folder.nativePath;
    // The folder line lives in Settings, so a fallback is repeated under the status line.
    warn.textContent = f.fallback ? f.reason + ". Images go to the plugin data folder for now." : "";
    warn.className = f.fallback ? "" : "hidden";
    return f;
  } catch (e) {
    $("folder").textContent = "No download folder: " + errText(e);
    warn.textContent = "No download folder: " + errText(e);
    warn.className = "";
    return null;
  }
}

async function pickCustomFolder() {
  try {
    const folder = await storage.pickFolder();
    if (folder) setStatus("New downloads go to " + folder.nativePath);
  } catch (e) {
    setError("Could not set the folder: " + errText(e));
  }
  await renderFolder();
}

// ---------------------------------------------------------------- tiles

const DEFAULT_TILE = 148;   // matches .tile in styles.css
const TILE_CHROME = 10;     // tile padding and border, both sides
const THUMB_RATIO = 0.68;
const SCROLLER_PADDING = 22;   // #scroller padding (10 px each side) plus 2 px slack

function sourceLabel(item) {
  for (let i = 0; i < sourceList.length; i++) {
    if (sourceList[i].key === item.sourceKey) return sourceList[i].label;
  }
  return item.source;
}

function isSelected(item) { return !!state.selected && state.selected.id === item.id; }

function tileClass(item) {
  const f = state.files[item.id];
  let c = "tile";
  if (f && f.status === "loading") c += " loading";
  if (f && f.status === "ready") c += " ready";
  if (f && f.status === "failed") c += " failed";
  if (isSelected(item)) c += " selected";
  return c;
}

// Short note on whether the saved file has real transparency.
function alphaLabel(f) {
  if (f.alpha === true) return " (has transparency)";
  if (f.alpha === false) return " (no transparency)";
  return "";
}

function stateText(f) {
  if (!f) return "";
  if (f.status === "loading") return "Downloading\u2026";
  if (f.status === "failed") return "Failed, double-click to retry";
  if (f.alpha === true) return "Ready, has alpha";
  if (f.alpha === false) return "Ready, no alpha";
  return "Ready, drag me";
}

function refreshTile(item) {
  const f = state.files[item.id];
  (state.tiles[item.id] || []).forEach(function (t) {
    t.el.className = tileClass(item);
    t.stateEl.textContent = stateText(f);
    if (f && f.status === "ready") t.el.setAttribute("draggable", "true");
    t.el.setAttribute("title", f && f.status === "failed" ? f.error : item.title);
  });
  if (isSelected(item)) refreshDownloadButton(item);
}

// Size one tile for the current layout and fit its image inside the thumbnail box without cropping.
function sizeTile(t) {
  const tile = state.layout ? state.layout.tile : DEFAULT_TILE;
  const boxW = tile - TILE_CHROME;
  const boxH = Math.round(boxW * THUMB_RATIO);
  if (state.layout) {
    t.el.style.width = tile + "px";
    t.thumb.style.width = boxW + "px";
    t.thumb.style.height = boxH + "px";
  }
  const fit = util.fitBox(t.natW || t.item.width, t.natH || t.item.height, boxW, boxH);
  if (fit) {
    t.img.style.width = fit.width + "px";
    t.img.style.height = fit.height + "px";
  } else {
    t.img.style.width = boxW + "px";     // size unknown until the image loads: fill the width
  }
}

// Recompute the tile width from the width of the results area and the thumbnail size.
// Runs on panel resize, on new results and when the size changes.
// Width available for tiles. clientWidth includes the 10 px side padding of #scroller, so take it off.
function resultsWidth() { return ($("scroller").clientWidth || 0) - SCROLLER_PADDING; }

function applyLayout() {
  const min = util.THUMB_SIZES[state.thumb].min;
  renderThumbSize();   // which steps change anything depends on the width
  let next = util.tileLayout(resultsWidth(), min);
  // Width not known yet: the stylesheet default for M, a proportional fixed size otherwise.
  if (!next && (state.thumb !== util.THUMB_DEFAULT || state.layout)) next = { cols: 0, tile: Math.round(min * DEFAULT_TILE / util.THUMB_SIZES[util.THUMB_DEFAULT].min) };
  if (!next && !state.layout) return;
  if (next && state.layout && next.tile === state.layout.tile) return;
  state.layout = next;
  Object.keys(state.tiles).forEach(function (id) { state.tiles[id].forEach(sizeTile); });
}

// Show the current thumbnail size and grey out the step that is not available.
function renderThumbSize() {
  const w = resultsWidth();
  $("tsize").textContent = util.THUMB_SIZES[state.thumb].key;
  $("tsmaller").className = util.thumbStepVisible(state.thumb, -1, w) === state.thumb ? "step-btn disabled" : "step-btn";
  $("tbigger").className = util.thumbStepVisible(state.thumb, 1, w) === state.thumb ? "step-btn disabled" : "step-btn";
}

function stepThumbSize(delta) {
  const next = util.thumbStepVisible(state.thumb, delta, resultsWidth());
  if (next === state.thumb) return;
  state.thumb = next;
  renderThumbSize();
  applyLayout();
  saveSettings();
}

function onTileClick(item) {
  const now = Date.now();
  const gap = now - state.lastClick.time;
  const again = state.lastClick.id === item.id && gap >= 0 && gap < 400;
  state.lastClick = again ? { id: null, time: 0 } : { id: item.id, time: now };
  if (again) { downloadItem(item); return; }   // double-click
  select(item);
}

function makeTile(item, where) {
  const el = document.createElement("div");
  const thumb = document.createElement("div");
  thumb.className = "thumb";
  const img = document.createElement("img");
  img.setAttribute("draggable", "false");
  thumb.appendChild(img);

  const title = document.createElement("div");
  title.className = "t-title";
  title.textContent = item.title;

  const meta = document.createElement("div");
  meta.className = "t-meta";
  const bits = [sourceLabel(item)];
  if (item.width && item.height) bits.push(item.width + "x" + item.height);
  bits.push(item.license);
  meta.textContent = bits.join("  ");

  const stateEl = document.createElement("div");
  stateEl.className = "t-state";

  el.appendChild(thumb);
  el.appendChild(title);
  el.appendChild(meta);
  el.appendChild(stateEl);

  const t = { el: el, stateEl: stateEl, thumb: thumb, img: img, item: item, where: where, natW: 0, natH: 0 };
  img.addEventListener("load", function () {
    if (!img.naturalWidth || !img.naturalHeight) return;
    t.natW = img.naturalWidth;
    t.natH = img.naturalHeight;
    sizeTile(t);
  });
  img.src = item.thumb;

  el.addEventListener("click", function () { onTileClick(item); });
  el.addEventListener("dragstart", function (e) {
    const f = state.files[item.id];
    if (!f || f.status !== "ready") {
      e.preventDefault();
      if (f && f.status === "loading") setStatus("Still downloading. Drag again once the tile says Ready.");
      else setStatus("Download it first: double-click the tile, then drag it.");
      return;
    }
    e.dataTransfer.setData("text/plain", util.dragPayload([f]));
    e.dataTransfer.effectAllowed = "copyMove";
    e.dataTransfer.dropEffect = "copy";
  });

  if (!state.tiles[item.id]) state.tiles[item.id] = [];
  state.tiles[item.id].push(t);
  sizeTile(t);
  refreshTile(item);
  return el;
}

// Keep a downloaded item listed in the Downloaded view after the search results change.
function addDownload(item) {
  for (let i = 0; i < state.downloads.length; i++) {
    if (state.downloads[i].id === item.id) return;
  }
  state.downloads.push(item);
  const list = $("downloads");
  const el = makeTile(item, "downloads");
  if (list.firstChild && list.insertBefore) list.insertBefore(el, list.firstChild);   // newest first
  else list.appendChild(el);
  $("dlbtn").textContent = downloadsLabel();
  if (state.view === "downloads") renderView();
}

// ---------------------------------------------------------------- search

function isDownloaded(item) {
  const f = state.files[item.id];
  return !!f && f.status === "ready";
}

function clearResults() {
  clearChildren($("results"));
  state.items = [];
  Object.keys(state.tiles).forEach(function (id) {
    const keep = state.tiles[id].filter(function (t) { return t.where !== "results"; });
    if (keep.length) state.tiles[id] = keep;
    else delete state.tiles[id];
  });
  // A downloaded selection is still usable from the Downloaded view, so it stays selected.
  if (state.selected && !isDownloaded(state.selected)) {
    state.selected = null;
    closePreview();
  }
  $("more").className = "btn hidden";
  $("scroller").scrollTop = 0;
}

function failedText(failed) {
  if (!failed || !failed.length) return "";
  return " Not included: " + failed.map(function (f) { return f.label + " (" + f.message + ")"; }).join(", ") + ".";
}

// `again` repeats a submitted query (source change, filter toggle) whatever the box holds now.
async function runSearch(fresh, again) {
  if (fresh) {
    const q = again || $("query").value.trim();
    if (!q) return;
    state.pageFailed = false;
    state.query = q;
    state.cursor = null;
    state.view = "search";
    state.recent = util.pushRecent(state.recent, q, 8);
    remember(RECENT_STORE, JSON.stringify(state.recent));
    clearResults();
    renderFolder();   // the open project may have changed since the last search
  } else if (state.busy || state.cursor === null || !state.query) {
    return;           // a page is already loading, or there is nothing more to load
  }
  const seq = ++state.searchSeq;
  const provider = state.provider;
  state.busy = true;
  if (fresh) renderTabs();
  setStatus(fresh ? "Searching " + provider.label + "\u2026" : "Loading more from " + provider.label + "\u2026");
  try {
    const out = await provider.search(state.query, state.cursor);
    if (seq !== state.searchSeq) return; // a newer search replaced this one
    state.busy = false;
    applyLayout();
    const r = $("results");
    const seen = {};
    state.items.forEach(function (it) { seen[it.id] = true; });
    out.items.forEach(function (item) {
      if (seen[item.id]) return;   // some sources repeat an item on the next page
      seen[item.id] = true;
      state.items.push(item);
      r.appendChild(makeTile(item, "results"));
    });
    state.cursor = out.next;
    renderView();
    const failed = failedText(out.failed);
    if (state.items.length) setStatus(state.items.length + " results from " + provider.label + ". Click one to preview it, double-click to download." + failed, false);
    else setStatus("No results from " + provider.label + "." + failed, !!failed);
  } catch (e) {
    if (seq !== state.searchSeq) return;
    state.busy = false;
    if (!fresh) state.pageFailed = true;   // scrolling stops asking; the Load more button retries
    renderView();
    setError(provider.label + " search failed: " + errText(e));
  }
}

// Load the next page when the results are scrolled close to the bottom.
function maybeLoadMore() {
  if (state.view !== "search" || state.busy || state.pageFailed || state.cursor === null || !state.items.length) return;
  const s = $("scroller");
  if (s.scrollTop + s.clientHeight >= s.scrollHeight - 240) runSearch(false);
}

// ---------------------------------------------------------------- download

function maxWidth() { return parseInt($("size").value, 10) || 0; }

// Write a file to the current download folder. A folder handle that stopped working (deleted
// or unmounted while the panel is open) is dropped and resolved again, once.
async function saveToFolder(name, buf) {
  let target = await renderFolder();
  if (!target) throw new Error("No download folder");
  try {
    return { folder: target.folder, path: await storage.saveBinary(target.folder, name, buf) };
  } catch (e) {
    storage.forgetFolder();
    target = await renderFolder();
    if (!target) throw e;
    return { folder: target.folder, path: await storage.saveBinary(target.folder, name, buf) };
  }
}

// Download the full image for an item (once). Resolves to { path, name, mime }.
function ensureFile(item) {
  const existing = state.files[item.id];
  if (existing && existing.status === "loading") return existing.promise;
  if (existing && existing.status === "ready") {
    // The file may have been deleted or moved since: download it again in that case.
    return storage.hasFile(existing.folder, existing.name).then(function (there) {
      if (there) return existing;
      if (state.files[item.id] === existing) delete state.files[item.id];
      return ensureFile(item);
    });
  }

  const entry = { status: "loading" };
  state.files[item.id] = entry;
  refreshTile(item);

  entry.promise = (async function () {
    const url = await item.resolve(maxWidth());
    if (!url) throw new Error("No downloadable file for this result");
    const res = await fetch(url);
    if (!res.ok) throw new Error("Download failed (HTTP " + res.status + ")");
    const declared = util.fileType(res.headers.get("content-type"), url);
    const buf = await res.arrayBuffer();
    if (!buf || buf.byteLength < 100) throw new Error("Downloaded file is empty");
    // The bytes decide when they are recognisable: servers mislabel images, and a file saved
    // with the wrong extension does not import.
    const sniffed = util.sniffType(buf);
    if (sniffed && sniffed.unsupported) throw new Error("Not a format Premiere imports (" + sniffed.unsupported + ")");
    const type = sniffed || declared;
    if (!type) throw new Error("Not a format Premiere imports (" + (res.headers.get("content-type") || "unknown type") + ")");
    entry.alpha = util.hasAlpha(buf);
    const name = util.fileName(item.title, item.sourceKey, type.ext);
    const target = await saveToFolder(name, buf);
    entry.status = "ready";
    entry.path = target.path;
    entry.folder = target.folder;
    entry.name = name;
    entry.mime = type.mime;
    entry.buf = buf;                     // kept for "Cut out object"
    storage.addCredit(target.folder, {
      file: name, title: item.title, author: item.author, license: item.license,
      licenseUrl: item.licenseUrl, source: item.source, pageUrl: item.pageUrl,
      imageUrl: url, query: state.query, downloadedAt: new Date().toISOString()
    }, util.creditsText);
    return entry;
  })().then(function (f) {
    refreshTile(item);
    addDownload(item);
    return f;
  }, function (e) {
    entry.status = "failed";
    entry.error = errText(e);
    refreshTile(item);
    throw e;
  });
  return entry.promise;
}

// ---------------------------------------------------------------- preview

const PREVIEW_WIDTH = 960;   // a Wikimedia fixed width; other sources ignore it or return the original
const CARD_CHROME = 42;      // detail card margins, padding and border, both sides

// Size the preview box to the card width and fit the image inside it without cropping.
function sizePreview() {
  const box = $("preview");
  const img = $("pv-img");
  let w = ($("detail").clientWidth || 0) - CARD_CHROME;
  if (!(w > 0)) w = 300;               // width not known: a usable default, not a zero-height box
  const h = util.previewHeight(w, window.innerHeight || 0);
  box.style.height = h + "px";
  const item = state.selected;
  const fit = util.fitBox(img.naturalWidth || (item && item.width), img.naturalHeight || (item && item.height), w, h);
  if (fit) {
    img.style.width = fit.width + "px";
    img.style.height = fit.height + "px";
  } else {
    img.style.width = "";
    img.style.height = h + "px";
  }
}

// Show the thumbnail at once, then swap in a larger image if the source has one. The larger
// image is only shown in the panel; nothing is written to disk.
function loadPreview(item) {
  const seq = ++state.previewSeq;
  const img = $("pv-img");
  state.previewLarge = false;
  img.src = item.thumb;
  sizePreview();
  Promise.resolve()
    .then(function () { return item.resolve(PREVIEW_WIDTH); })
    .then(function (url) {
      if (seq !== state.previewSeq || !util.previewable(url) || url === item.thumb) return;
      state.previewLarge = true;
      img.src = url;
    }, function () { /* no larger image: the thumbnail stays */ });
}

function onResize() {
  applyLayout();
  if (state.selected) sizePreview();
}

function closePreview() {
  const prev = state.selected;
  state.selected = null;
  state.previewSeq++;
  $("detail").className = "hidden";
  $("pv-img").src = "";
  if (prev) refreshTile(prev);
}

function refreshDownloadButton(item) {
  const f = state.files[item.id];
  const b = $("download");
  let text = "Download";
  let cls = "btn lit wide";
  if (f && f.status === "loading") { text = "Saving\u2026"; cls = "btn wide disabled"; }
  if (f && f.status === "ready") { text = "Saved"; cls = "btn wide disabled"; }
  if (f && f.status === "failed") text = "Retry";
  b.textContent = text;
  b.className = cls;
}

function select(item) {
  const prev = state.selected;
  state.selected = item;
  if (prev) refreshTile(prev);
  refreshTile(item);

  $("detail").className = "";
  $("d-title").textContent = item.title;
  const bits = [];
  if (item.author) bits.push(item.author);
  bits.push(item.license);
  bits.push(item.source);
  if (item.width && item.height) bits.push(item.width + "x" + item.height);
  $("d-meta").textContent = bits.join("  |  ");
  if (!prev || prev.id !== item.id) loadPreview(item);
  refreshDownloadButton(item);

  const f = state.files[item.id];
  if (f && f.status === "ready") setStatus("Saved as " + f.name + ". Drag the tile to the timeline, or use Place at playhead.");
  else if (f && f.status === "loading") setStatus("Downloading " + item.title + "\u2026");
  else setStatus("Previewing " + item.title + ". Double-click or press Download to save it.");
}

// Save the full image for an item. Only runs on a double-click or the Download button.
function downloadItem(item) {
  if (!isSelected(item)) select(item);
  const before = state.files[item.id];
  const wasReady = !!before && before.status === "ready";
  if (!wasReady) setStatus("Downloading " + item.title + "\u2026");
  return ensureFile(item).then(function (f) {
    const how = wasReady && f === before ? "Already saved as " + f.name : "Saved " + f.name + alphaLabel(f);
    if (isSelected(item)) setStatus(how + ". Drag the tile to the timeline, or use Place at playhead.");
    return f;
  }, function (e) {
    if (isSelected(item)) setError("Could not download: " + errText(e));
  });
}

// ---------------------------------------------------------------- cutout

let bridge = null;

// The cutout page runs in a <webview>, created on first use so the panel does not
// start a browser process unless the feature is used.
function createCutoutView() {
  const host = $("cutview");
  while (host.firstChild) host.removeChild(host.firstChild);
  const view = document.createElement("webview");
  view.setAttribute("id", "cutoutView");
  view.setAttribute("src", "plugin:/cutout/index.html");
  view.setAttribute("width", "100%");
  view.setAttribute("height", "14px");
  host.appendChild(view);
  host.className = "";
  return view;
}

function getBridge() {
  if (bridge) return bridge;
  bridge = cutoutMod.createBridge({
    createView: createCutoutView,
    win: window,
    encode: util.toBase64,
    decode: util.fromBase64,
    onProgress: setStatus
  });
  return bridge;
}

// The Ko-fi link sits under the Brave key help in Settings, only when this edition has a URL.
function renderSupport() {
  const on = /^https:\/\//.test(edition.supportUrl || "");
  $("supportrow").className = on ? "field last" : "field last hidden";
  $("keyhelp").className = on ? "keyhelp" : "keyhelp last";
}

function renderModels() {
  const sel = $("cutmodel");
  while (sel.firstChild) sel.removeChild(sel.firstChild);
  MODELS.forEach(function (m) {
    const o = document.createElement("option");
    o.setAttribute("value", m.key);
    o.textContent = m.label;
    sel.appendChild(o);
  });
  sel.value = MODELS[0].key;
}

async function makeCutout(item, f) {
  if (!f.buf) throw new Error("Original image is no longer in memory. Search and download it again");
  setStatus("Starting cutout\u2026");
  const out = await getBridge().cutout(f.buf, f.mime, { model: $("cutmodel").value, trim: !!$("trim").checked });
  const name = util.cutoutName(f.name);
  const target = await saveToFolder(name, out.buffer);
  const path = target.path;
  storage.addCredit(target.folder, {
    file: name, title: item.title + " (cutout of " + f.name + ", " + out.model + ")", author: item.author,
    license: item.license, licenseUrl: item.licenseUrl, source: item.source, pageUrl: item.pageUrl,
    query: state.query, downloadedAt: new Date().toISOString()
  }, util.creditsText);
  return { path: path, name: name, mime: "image/png", width: out.width, height: out.height, device: out.device };
}

// ---------------------------------------------------------------- actions

async function withSelected(label, fn) {
  const item = state.selected;
  if (!item) { setStatus("Select an image first."); return; }
  // A second press (or a held Enter) while one runs would import and place the image twice.
  if (state.acting) return;
  state.acting = true;
  try {
    setStatus(label + "\u2026");
    const f = await ensureFile(item);
    await fn(f);
  } catch (e) {
    setError(label + " failed: " + errText(e));
  } finally {
    state.acting = false;
  }
}

function placeSelected() {
  return withSelected("Placing at playhead", async function (f) {
    const track = parseInt($("track").value, 10) || 0;
    const out = await premiere.placeAtPlayhead(f.path, f.name, track, $("mode").value);
    let msg = "Placed " + f.name + " on V" + (out.track + 1) + " at the playhead.";
    if (out.track !== out.requestedTrack) msg += " (V" + (out.requestedTrack + 1) + " does not exist in this sequence.)";
    setStatus(msg);
  });
}

function bind() {
  onActivate($("go"), function () { runSearch(true); });
  $("query").addEventListener("keydown", function (e) {
    if (e.key === "Enter") runSearch(true);
  });
  onActivate($("more"), function () { state.pageFailed = false; runSearch(false); });
  $("scroller").addEventListener("scroll", maybeLoadMore);
  onActivate($("savekey"), saveKey);
  onActivate($("getkey"), openKeyPage);
  onActivate($("support"), function () {
    shell.openExternal(edition.supportUrl).catch(function (e) { setError("Could not open Ko-fi: " + errText(e)); });
  });
  onActivate($("settingsbtn"), function () { showSettings(!settingsOpen()); });
  $("source").addEventListener("change", function () {
    const key = $("source").value;
    sourceList.forEach(function (p) { if (p.key === key) chooseProvider(p); });
  });
  onActivate($("dlbtn"), function () {
    showView(state.view === "downloads" ? "search" : "downloads");
  });
  bindCheck("transcheck", "transparent", function () {
    applyTransparentOnly();
    saveSettings();
    if (state.query && state.view === "search" && state.provider.supportsTransparent) runSearch(true, state.query);
  });
  SELECT_IDS.forEach(function (id) { $(id).addEventListener("change", saveSettings); });
  bindCheck("trimrow", "trim", saveSettings);

  // Keep the tiles filling the width when the panel is resized.
  if (typeof ResizeObserver !== "undefined") {
    try { new ResizeObserver(onResize).observe($("scroller")); } catch (e) { /* fall back to window resize */ }
  }
  if (window.addEventListener) window.addEventListener("resize", onResize);

  onActivate($("place"), placeSelected);
  onActivate($("tsmaller"), function () { stepThumbSize(-1); });
  onActivate($("tbigger"), function () { stepThumbSize(1); });

  onActivate($("download"), function () {
    if (state.selected) downloadItem(state.selected);
  });
  onActivate($("close"), closePreview);
  // Double-click on the preview downloads too, timed like the tiles.
  $("preview").addEventListener("click", function () {
    if (state.selected) onTileClick(state.selected);
  });
  $("pv-img").addEventListener("load", function () { if (state.selected) sizePreview(); });
  $("pv-img").addEventListener("error", function () {
    // Larger image failed: back to the thumbnail, once. The flag (not a comparison of src, which
    // the host may normalise) stops a thumbnail that also fails from retrying forever.
    const item = state.selected;
    if (!item || !state.previewLarge) return;
    state.previewLarge = false;
    $("pv-img").src = item.thumb;
  });

  onActivate($("tobin"), function () {
    withSelected("Adding to bin", async function (f) {
      await premiere.importFile(f.path, f.name);
      setStatus("Added " + f.name + " to the project.");
    });
  });

  onActivate($("cutout"), function () {
    const item = state.selected;
    withSelected("Cutout", async function (f) {
      const c = await makeCutout(item, f);
      await premiere.importFile(c.path, c.name);
      setStatus("Cutout " + c.name + " (" + c.width + "x" + c.height + ", " + c.device + ") added to the Image Finder bin.");
    });
  });

  onActivate($("open"), function () {
    const item = state.selected;
    if (!item || !/^https?:\/\//i.test(item.pageUrl || "")) { setStatus("This result has no source page."); return; }
    shell.openExternal(item.pageUrl).catch(function (e) { setError("Could not open the page: " + errText(e)); });
  });

  onActivate($("pick"), pickCustomFolder);

  $("foldermode").addEventListener("change", async function () {
    const mode = $("foldermode").value;
    if (mode === "custom" && !storage.hasCustomFolder()) {
      await pickCustomFolder();   // stays in project mode if the picker is cancelled
      return;
    }
    storage.setMode(mode);
    const f = await renderFolder();
    if (f && !f.fallback) setStatus("New downloads go to " + f.folder.nativePath);
  });
}

renderModels();
renderSupport();
renderSources();
setChecked("trim", true);
setChecked("transparent", false);
loadKey();
loadSettings();
showSettings(false);
renderTabs();
renderThumbSize();
bind();
applyLayout();
renderFolder();
