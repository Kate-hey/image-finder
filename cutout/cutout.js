// Runs inside the panel's <webview> (system browser engine, not UXP).
// Receives an image from the panel, removes the background with Transformers.js,
// and posts back a transparent PNG as base64. Libraries and model weights come from
// public CDNs on first use; nothing is sent anywhere except those downloads.

var TAG = "imageFinderCutout";
var LIB_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.1.0";

// gpu/cpu are the weight precisions to request for WebGPU and for the WASM fallback.
var MODELS = {
  birefnet: { id: "onnx-community/BiRefNet_lite-ONNX", gpu: "fp16", cpu: "fp32", label: "BiRefNet lite" }
};

// Smallest box holding every pixel with alpha above the threshold.
// rgba is a flat RGBA byte array. Returns null when nothing is opaque enough.
function alphaBounds(rgba, width, height, threshold) {
  var t = threshold === undefined ? 8 : threshold;
  var minX = width, minY = height, maxX = -1, maxY = -1;
  for (var y = 0; y < height; y++) {
    var row = y * width * 4;
    for (var x = 0; x < width; x++) {
      if (rgba[row + x * 4 + 3] > t) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

// Grow a box by pad pixels on each side, clamped to the image.
function padBounds(b, pad, width, height) {
  var x = Math.max(0, b.x - pad), y = Math.max(0, b.y - pad);
  return { x: x, y: y, width: Math.min(width, b.x + b.width + pad) - x, height: Math.min(height, b.y + b.height + pad) - y };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { alphaBounds: alphaBounds, padBounds: padBounds, MODELS: MODELS };
}

if (typeof window !== "undefined" && window.uxpHost) (function () {
  var lib = null;
  var pipes = {};
  var queue = Promise.resolve();

  function show(text) { var el = document.getElementById("msg"); if (el) el.textContent = text; }

  function send(m) {
    m.app = TAG;
    window.uxpHost.postMessage(m);
  }

  function progress(text) { show(text); send({ type: "progress", text: text }); }

  async function loadLib() {
    if (lib) return lib;
    progress("Loading cutout engine\u2026");
    lib = await import(LIB_URL);
    lib.env.allowLocalModels = false;
    return lib;
  }

  async function hasGpu() {
    try { return !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch (e) { return false; }
  }

  async function getPipe(key, cpuOnly) {
    if (pipes[key]) return pipes[key];
    var t = await loadLib();
    var m = MODELS[key] || MODELS.birefnet;
    var last = -1;
    var onProgress = function (p) {
      if (!p || p.status !== "progress" || !/\.onnx/.test(p.file || "")) return;
      var pct = Math.floor(p.progress || 0);
      if (pct - last < 5 && pct < 100) return;
      last = pct;
      progress("Downloading " + m.label + " model, " + pct + "% (first use only)");
    };
    var pipe = null, device = "wasm";
    if (!cpuOnly && await hasGpu()) {
      try {
        pipe = await t.pipeline("background-removal", m.id, { device: "webgpu", dtype: m.gpu, progress_callback: onProgress });
        device = "webgpu";
      } catch (e) {
        console.warn("WebGPU failed, using WASM:", e);
        pipe = null;
      }
    }
    if (!pipe) pipe = await t.pipeline("background-removal", m.id, { device: "wasm", dtype: m.cpu, progress_callback: onProgress });
    pipes[key] = { run: pipe, device: device, label: m.label };
    return pipes[key];
  }

  function b64ToBytes(b64) {
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { var s = String(r.result); resolve(s.slice(s.indexOf(",") + 1)); };
      r.onerror = function () { reject(r.error || new Error("Could not encode the PNG")); };
      r.readAsDataURL(blob);
    });
  }

  function toPngBlob(canvas) {
    if (canvas.convertToBlob) return canvas.convertToBlob({ type: "image/png" });
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) { if (b) resolve(b); else reject(new Error("Could not encode the PNG")); }, "image/png");
    });
  }

  async function handle(msg) {
    var t = await loadLib();
    var key = MODELS[msg.model] ? msg.model : "birefnet";
    var p = await getPipe(key);
    progress("Cutting out with " + p.label + " (" + p.device + ")\u2026");
    var input = await t.RawImage.fromBlob(new Blob([b64ToBytes(msg.data)], { type: msg.mime || "image/jpeg" }));
    var out;
    try {
      out = await p.run(input);                     // RawImage, RGBA, original size
    } catch (e) {
      if (p.device !== "webgpu") throw e;
      console.warn("WebGPU run failed, retrying on WASM:", e);
      delete pipes[key];
      p = await getPipe(key, true);
      progress("Cutting out with " + p.label + " (" + p.device + ")\u2026");
      out = await p.run(input);
    }
    var rgba = out.rgba ? out.rgba() : out;
    var full = rgba.toCanvas();
    var canvas = full;
    if (msg.trim) {
      var b = alphaBounds(rgba.data, rgba.width, rgba.height, 8);
      if (!b) throw new Error("No object found in this image");
      b = padBounds(b, 4, rgba.width, rgba.height);
      canvas = document.createElement("canvas");
      canvas.width = b.width;
      canvas.height = b.height;
      canvas.getContext("2d").drawImage(full, b.x, b.y, b.width, b.height, 0, 0, b.width, b.height);
    }
    var png = await blobToBase64(await toPngBlob(canvas));
    show("Done: " + canvas.width + "x" + canvas.height);
    return { png: png, width: canvas.width, height: canvas.height, model: p.label, device: p.device };
  }

  window.addEventListener("message", function (e) {
    var msg = e.data;
    if (typeof msg === "string") { try { msg = JSON.parse(msg); } catch (err) { return; } }
    if (!msg || msg.app !== TAG || msg.type !== "cutout") return;
    queue = queue.then(function () {
      return handle(msg).then(function (r) {
        r.type = "result"; r.id = msg.id; send(r);
      }, function (err) {
        console.error(err);
        show("Failed: " + (err && err.message ? err.message : String(err)));
        send({ type: "error", id: msg.id, message: err && err.message ? err.message : String(err) });
      });
    });
  });

  send({ type: "ready" });
})();
