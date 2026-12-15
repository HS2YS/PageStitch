import test from "node:test";
import assert from "node:assert/strict";
import { copyPngToClipboard, downloadBlob, shareFiles } from "../shared/export-io.js";
import { saveCaptureToNativeApp } from "../shared/native-bridge.js";
import { maximumPartHeight } from "../shared/image-renderer.js";
import { MAX_IOS_SINGLE_CANVAS_AREA } from "../shared/constants.js";

test("downloadBlob uses chrome.downloads when supported", async (context) => {
  let received = null;
  context.after(() => {
    delete globalThis.chrome;
  });
  globalThis.chrome = {
    downloads: {
      async download(options) {
        received = options;
      }
    }
  };

  const result = await downloadBlob(new Blob(["abc"], { type: "image/png" }), "PageStitch/shot.png", {
    saveAs: true
  });
  assert.equal(result.method, "downloads");
  assert.equal(received.filename, "PageStitch/shot.png");
  assert.equal(received.saveAs, true);
  assert.equal(received.conflictAction, "uniquify");
});

test("downloadBlob falls back to anchor download when chrome.downloads is unavailable", async (context) => {
  let clicked = false;
  let assignedDownload = "";
  const originalDocument = globalThis.document;
  context.after(() => {
    delete globalThis.chrome;
    globalThis.document = originalDocument;
  });
  globalThis.chrome = {};
  globalThis.document = {
    body: {
      append() {}
    },
    createElement(tag) {
      assert.equal(tag, "a");
      return {
        style: {},
        set download(value) {
          assignedDownload = value;
        },
        click() {
          clicked = true;
        },
        remove() {}
      };
    }
  };

  const result = await downloadBlob(new Blob(["abc"], { type: "image/png" }), "Folder/shot.png");
  assert.equal(result.method, "anchor");
  assert.equal(clicked, true);
  assert.equal(assignedDownload, "shot.png");
});

test("copyPngToClipboard passes a Promise into ClipboardItem synchronously for Safari gesture safety", async (context) => {
  const originalClipboardItem = globalThis.ClipboardItem;
  const originalNavigator = globalThis.navigator;
  let constructedEntry = null;
  let wroteItems = null;

  context.after(() => {
    globalThis.ClipboardItem = originalClipboardItem;
    Object.defineProperty(globalThis, "navigator", {
      value: originalNavigator,
      configurable: true
    });
  });

  globalThis.ClipboardItem = class MockClipboardItem {
    constructor(entries) {
      constructedEntry = entries["image/png"];
      this.entries = entries;
    }
  };
  Object.defineProperty(globalThis, "navigator", {
    value: {
      clipboard: {
        async write(items) {
          wroteItems = items;
          await items[0].entries["image/png"];
        }
      }
    },
    configurable: true
  });

  await copyPngToClipboard(async () => new Blob(["png"], { type: "image/png" }));
  assert.ok(constructedEntry instanceof Promise);
  assert.equal(wroteItems.length, 1);
});

test("shareFiles surfaces gestureRequired when iOS Safari rejects with NotAllowedError", async (context) => {
  const originalNavigator = globalThis.navigator;
  context.after(() => {
    Object.defineProperty(globalThis, "navigator", {
      value: originalNavigator,
      configurable: true
    });
  });

  Object.defineProperty(globalThis, "navigator", {
    value: {
      canShare() {
        return true;
      },
      async share() {
        const error = new Error("User gesture expired");
        error.name = "NotAllowedError";
        throw error;
      }
    },
    configurable: true
  });

  const files = [new File([new Uint8Array([1, 2, 3])], "shot.png", { type: "image/png" })];
  const result = await shareFiles(files, "Test");
  assert.equal(result.shared, false);
  assert.equal(result.gestureRequired, true);
  assert.deepEqual(result.files, files);
});

test("saveCaptureToNativeApp transfers payload in base64 chunks and finishes cleanly", async () => {
  const commands = [];
  const bytes = new Uint8Array(1000).fill(65);
  const response = await saveCaptureToNativeApp({
    id: "cap-42",
    title: "Example",
    url: "https://example.com",
    filename: "example.png",
    mimeType: "image/png",
    format: "png",
    width: 1200,
    height: 2400,
    createdAt: "2026-12-15T12:00:00.000Z",
    blob: new Blob([bytes], { type: "image/png" }),
    thumbnailBlob: new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }),
    chunkBytes: 300,
    async sender(payload) {
      commands.push(payload);
      return { ok: true, captureId: "cap-42" };
    }
  });

  assert.equal(response.ok, true);
  assert.equal(commands[0].command, "saveCaptureStart");
  assert.equal(commands[0].totalChunks, 4);
  assert.equal(typeof commands[0].thumbnailBase64, "string");
  assert.deepEqual(
    commands.slice(1, 5).map((item) => [item.command, item.index]),
    [
      ["saveCaptureChunk", 0],
      ["saveCaptureChunk", 1],
      ["saveCaptureChunk", 2],
      ["saveCaptureChunk", 3]
    ]
  );
  assert.equal(commands[5].command, "saveCaptureFinish");
});

test("maximumPartHeight honors the smaller iOS canvas area cap", () => {
  assert.equal(maximumPartHeight(1200, MAX_IOS_SINGLE_CANVAS_AREA), 10000);
});
