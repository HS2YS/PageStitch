import test from "node:test";
import assert from "node:assert/strict";
import { createStitcherEngine } from "../shared/stitcher.js";

function createFakeAdapter() {
  const canvases = [];
  const draws = [];
  const releasedFrames = [];

  return {
    canvases,
    draws,
    releasedFrames,
    adapter: {
      createCanvas(width, height) {
        const canvas = { width, height, released: false };
        canvases.push(canvas);
        const context = {
          fillStyle: "",
          fillRect() {},
          drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh) {
            draws.push({ canvas, sx, sy, sw, sh, dx, dy, dw, dh });
          }
        };
        return { canvas, context };
      },
      async decodeFrame(dataUrl) {
        assert.ok(dataUrl.startsWith("data:image/png;base64,"));
        return {
          source: { kind: "bitmap" },
          width: 800,
          height: 1000,
          release() {
            releasedFrames.push(dataUrl);
          }
        };
      },
      async toBlob(canvas, type) {
        return new Blob([new Uint8Array(Math.max(1, Math.round(canvas.width * canvas.height / 1000)))], { type });
      },
      releaseCanvas(canvas) {
        canvas.width = 0;
        canvas.height = 0;
        canvas.released = true;
      }
    }
  };
}

test("stitcher engine stitches multiple segments, trims the tail, and releases resources", async () => {
  const { adapter, canvases, draws, releasedFrames } = createFakeAdapter();
  const savedSegments = [];
  let savedSession = null;
  const deleted = [];

  const engine = createStitcherEngine({
    adapter,
    maxCanvasArea: 3_200_000, // At 800px width, segmentHeight caps at 4000px
    storage: {
      async deleteSession(id) {
        deleted.push(id);
      },
      async putSegment(segment) {
        savedSegments.push(segment);
      },
      async putSession(session) {
        savedSession = session;
      }
    }
  });

  await engine.startSession({
    id: "cap-1",
    createdAt: "2026-12-15T10:00:00.000Z",
    mode: "full",
    title: "Long page",
    url: "https://example.com",
    pageWidth: 400,
    pageHeight: 2600
  });

  for (const actualY of [0, 500, 1000, 1500, 2000, 2100]) {
    await engine.addSlice({
      id: "cap-1",
      dataUrl: `data:image/png;base64,ZmFrZQ==#${actualY}`,
      actualY,
      pageHeight: 2600,
      viewportWidth: 400,
      viewportHeight: 500,
      windowViewportWidth: 400,
      windowViewportHeight: 500
    });
  }

  const finished = await engine.finishSession({
    id: "cap-1",
    pageHeight: 2600,
    truncated: false
  });

  assert.equal(finished.ok, true);
  assert.equal(savedSession.width, 800);
  assert.equal(savedSession.height, 5200);
  assert.equal(savedSegments.length, 2);
  assert.equal(savedSegments[0].height, 4000);
  assert.equal(savedSegments[1].height, 1200);
  assert.ok(savedSession.thumbnail instanceof Blob);
  assert.equal(releasedFrames.length, 6);
  assert.ok(draws.length >= 6);
  assert.ok(canvases.every((canvas) => canvas.released));
  assert.deepEqual(deleted, ["cap-1"]);
});

test("stitcher engine abortSession releases active canvas and deletes partial session", async () => {
  const { adapter, canvases } = createFakeAdapter();
  const deleted = [];
  const engine = createStitcherEngine({
    adapter,
    storage: {
      async deleteSession(id) {
        deleted.push(id);
      },
      async putSegment() {},
      async putSession() {}
    }
  });

  await engine.startSession({
    id: "cap-abort",
    createdAt: "2026-12-15T10:00:00.000Z",
    mode: "full",
    title: "Aborted",
    url: "https://example.com",
    pageWidth: 400,
    pageHeight: 1000
  });
  await engine.addSlice({
    id: "cap-abort",
    dataUrl: "data:image/png;base64,ZmFrZQ==",
    actualY: 0,
    pageHeight: 1000,
    viewportWidth: 400,
    viewportHeight: 500,
    windowViewportWidth: 400,
    windowViewportHeight: 500
  });
  await engine.abortSession({ id: "cap-abort" });

  assert.ok(canvases.every((canvas) => canvas.released));
  assert.deepEqual(deleted, ["cap-abort", "cap-abort"]);
});
