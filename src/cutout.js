// Background removal ("cut out object") through a WebView.
//
// UXP itself cannot decode pixels or run a segmentation model, so the panel loads
// cutout/index.html in a <webview>. That page runs a model with Transformers.js in
// the system browser engine and answers with a transparent PNG. This module is the
// panel side of that message bridge. Pure JS: the webview element, the window to
// listen on, and the base64 helpers are passed in, so it runs in Node tests too.

const TAG = "imageFinderCutout";

const MODELS = [
  { key: "birefnet", label: "BiRefNet lite (best edges, MIT)" }
];

function parse(data) {
  if (typeof data === "string") {
    try { return JSON.parse(data); } catch (e) { return null; }
  }
  return data;
}

// opts:
//   createView()   returns a <webview> element already in the DOM, src = plugin:/cutout/index.html
//   win            object with addEventListener("message", fn)
//   encode(ab)     ArrayBuffer -> base64
//   decode(b64)    base64 -> ArrayBuffer
//   onProgress(t)  optional, progress text from the page
//   readyMs, jobMs optional timeouts
function createBridge(opts) {
  const readyMs = opts.readyMs || 30000;
  const jobMs = opts.jobMs || 15 * 60 * 1000;   // first run downloads the model (100 to 225 MB)
  let view = null;
  let ready = null;
  let readyResolve = null;
  let seq = 0;
  const pending = {};

  opts.win.addEventListener("message", function (e) {
    const d = parse(e && e.data);
    if (!d || d.app !== TAG) return;
    if (d.type === "ready") {
      if (readyResolve) readyResolve();
      return;
    }
    if (d.type === "progress") {
      if (opts.onProgress && d.text) opts.onProgress(String(d.text));
      return;
    }
    const job = d.id && pending[d.id];
    if (!job) return;
    if (d.type === "result") job.done(null, d);
    else if (d.type === "error") job.done(new Error(d.message || "Cutout failed"));
  });

  function ensureView() {
    if (ready) return ready;
    ready = new Promise(function (resolve, reject) {
      const fail = function (err) {
        clearTimeout(timer);
        ready = null;
        readyResolve = null;
        reject(err);
      };
      const timer = setTimeout(function () {
        fail(new Error("Cutout view did not load. This Premiere version may not support WebView in plugins"));
      }, readyMs);
      readyResolve = function () {
        clearTimeout(timer);
        readyResolve = null;
        resolve();
      };
      try {
        view = opts.createView();
        if (view && view.addEventListener) {
          view.addEventListener("loaderror", function (ev) {
            if (readyResolve) fail(new Error("Cutout view failed to load: " + ((ev && ev.message) || "unknown error")));
          });
        }
      } catch (e) {
        fail(e);
      }
    });
    return ready;
  }

  // Remove the background from an image. Resolves to { buffer, width, height, model, device }.
  async function cutout(arrayBuffer, mime, options) {
    const o = options || {};
    await ensureView();
    const id = "c" + (++seq);
    return new Promise(function (resolve, reject) {
      const timer = setTimeout(function () {
        delete pending[id];
        reject(new Error("Cutout timed out"));
      }, jobMs);
      pending[id] = {
        done: function (err, d) {
          clearTimeout(timer);
          delete pending[id];
          if (err) { reject(err); return; }
          const buffer = opts.decode(d.png || "");
          if (!buffer || buffer.byteLength < 100) { reject(new Error("Cutout returned an empty image")); return; }
          resolve({ buffer: buffer, width: d.width, height: d.height, model: d.model, device: d.device });
        }
      };
      view.postMessage({
        app: TAG, type: "cutout", id: id, mime: mime, data: opts.encode(arrayBuffer),
        model: o.model || MODELS[0].key, trim: o.trim !== false
      });
    });
  }

  return { cutout: cutout };
}

module.exports = { createBridge: createBridge, MODELS: MODELS, TAG: TAG };
