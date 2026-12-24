// Cutout: base64 helpers, cutout naming, alpha trimming, and the panel side of the WebView bridge.
const assert = require("assert");
const crypto = require("crypto");
const U = require("../src/util.js");
const C = require("../src/cutout.js");
const page = require("../cutout/cutout.js");
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("ok  " + name); };

(async () => {
  await ok("base64 round trip matches Node for 0 to 2000 bytes", () => {
    for (let len = 0; len < 2000; len += 7) {
      const b = crypto.randomBytes(len);
      const enc = U.toBase64(b.buffer.slice(b.byteOffset, b.byteOffset + len));
      assert.strictEqual(enc, b.toString("base64"), "encode " + len);
      assert.ok(Buffer.from(U.fromBase64(enc)).equals(b), "decode " + len);
    }
  });
  await ok("fromBase64 accepts data URLs, newlines and url-safe characters", () => {
    assert.strictEqual(Buffer.from(U.fromBase64("data:image/png;base64,aGVs\nbG8=")).toString(), "hello");
    assert.ok(Buffer.from(U.fromBase64("-_8")).equals(Buffer.from("+/8", "base64")));
    assert.strictEqual(U.fromBase64("").byteLength, 0);
  });
  await ok("cutoutName", () => {
    assert.strictEqual(U.cutoutName("power-book_commons_abc123.jpg", "x1"), "power-book_commons_abc123_cutout_x1.png");
    assert.strictEqual(U.cutoutName("scan.tiff", "x1"), "scan_cutout_x1.png");
    assert.ok(/^image_cutout_[a-z0-9]+\.png$/.test(U.cutoutName("")));
  });

  await ok("alphaBounds and padBounds", () => {
    const w = 6, h = 5, px = new Uint8Array(w * h * 4);
    const set = (x, y, a) => { px[(y * w + x) * 4 + 3] = a; };
    assert.strictEqual(page.alphaBounds(px, w, h), null);
    set(2, 1, 255); set(4, 3, 40); set(0, 4, 5);          // last one is below the threshold
    assert.deepStrictEqual(page.alphaBounds(px, w, h, 8), { x: 2, y: 1, width: 3, height: 3 });
    assert.deepStrictEqual(page.padBounds({ x: 2, y: 1, width: 3, height: 3 }, 4, w, h), { x: 0, y: 0, width: 6, height: 5 });
    assert.deepStrictEqual(page.padBounds({ x: 2, y: 2, width: 1, height: 1 }, 1, w, h), { x: 1, y: 1, width: 3, height: 3 });
  });
  await ok("panel and page agree on model keys", () => {
    C.MODELS.forEach(m => assert.ok(page.MODELS[m.key], m.key));
  });

  // Fake window and webview: the "page" answers like cutout/cutout.js does.
  function harness(behaviour) {
    const listeners = [];
    const win = { addEventListener: (t, f) => { if (t === "message") listeners.push(f); } };
    const emit = data => listeners.forEach(f => f({ data }));
    const sent = [];
    let created = 0;
    const createView = () => {
      created++;
      const view = {
        handlers: {},
        addEventListener(t, f) { this.handlers[t] = f; },
        postMessage(m) { sent.push(m); setTimeout(() => behaviour.onJob(m, emit), 1); }
      };
      setTimeout(() => behaviour.onCreate(view, emit), 1);
      return view;
    };
    const bridge = C.createBridge({ createView, win, encode: U.toBase64, decode: U.fromBase64, readyMs: 50, jobMs: 200,
      onProgress: t => sent.push("progress:" + t) });
    return { bridge, sent, created: () => created };
  }
  const png = Buffer.alloc(300, 7);

  await ok("bridge: ready handshake, progress, result decoded", async () => {
    const h = harness({
      onCreate: (v, emit) => { emit({ app: "other", type: "ready" }); emit(JSON.stringify({ app: C.TAG, type: "ready" })); },
      onJob: (m, emit) => {
        emit({ app: C.TAG, type: "progress", text: "Downloading 50%" });
        emit({ app: C.TAG, type: "result", id: "nope", png: "" });           // unknown id is ignored
        emit({ app: C.TAG, type: "result", id: m.id, png: png.toString("base64"), width: 10, height: 30, model: "BiRefNet lite", device: "wasm" });
      }
    });
    const src = Buffer.from("fake jpeg bytes");
    const out = await h.bridge.cutout(src.buffer.slice(src.byteOffset, src.byteOffset + src.length), "image/jpeg", { model: "birefnet", trim: false });
    assert.ok(Buffer.from(out.buffer).equals(png));
    assert.deepStrictEqual([out.width, out.height, out.device], [10, 30, "wasm"]);
    const job = h.sent.find(m => typeof m === "object");
    assert.deepStrictEqual([job.app, job.type, job.mime, job.model, job.trim], [C.TAG, "cutout", "image/jpeg", "birefnet", false]);
    assert.strictEqual(Buffer.from(job.data, "base64").toString(), "fake jpeg bytes");
    assert.ok(h.sent.includes("progress:Downloading 50%"));
    await h.bridge.cutout(new ArrayBuffer(4), "image/png");
    assert.strictEqual(h.created(), 1, "view is created once");
    assert.strictEqual(h.sent.filter(m => typeof m === "object")[1].model, "birefnet");
  });

  await ok("bridge: page error is reported", async () => {
    const h = harness({
      onCreate: (v, emit) => emit({ app: C.TAG, type: "ready" }),
      onJob: (m, emit) => emit({ app: C.TAG, type: "error", id: m.id, message: "No object found in this image" })
    });
    await assert.rejects(h.bridge.cutout(new ArrayBuffer(4), "image/jpeg"), /No object found/);
  });

  await ok("bridge: empty result is rejected", async () => {
    const h = harness({
      onCreate: (v, emit) => emit({ app: C.TAG, type: "ready" }),
      onJob: (m, emit) => emit({ app: C.TAG, type: "result", id: m.id, png: "" })
    });
    await assert.rejects(h.bridge.cutout(new ArrayBuffer(4), "image/jpeg"), /empty image/);
  });

  await ok("bridge: view that never loads times out, then retries with a new view", async () => {
    let answer = false;
    const h = harness({
      onCreate: (v, emit) => { if (answer) emit({ app: C.TAG, type: "ready" }); },
      onJob: (m, emit) => emit({ app: C.TAG, type: "result", id: m.id, png: png.toString("base64") })
    });
    await assert.rejects(h.bridge.cutout(new ArrayBuffer(4), "image/jpeg"), /did not load/);
    answer = true;
    await h.bridge.cutout(new ArrayBuffer(4), "image/jpeg");
    assert.strictEqual(h.created(), 2);
  });

  await ok("bridge: loaderror rejects with the message", async () => {
    const h = harness({ onCreate: v => v.handlers.loaderror({ message: "blocked" }), onJob: () => {} });
    await assert.rejects(h.bridge.cutout(new ArrayBuffer(4), "image/jpeg"), /failed to load: blocked/);
  });

  await ok("bridge: job with no answer times out", async () => {
    const h = harness({ onCreate: (v, emit) => emit({ app: C.TAG, type: "ready" }), onJob: () => {} });
    await assert.rejects(h.bridge.cutout(new ArrayBuffer(4), "image/jpeg"), /timed out/);
  });

  console.log("\n" + n + " cutout checks passed");
})().catch(e => { console.error("FAIL", e); process.exit(1); });
