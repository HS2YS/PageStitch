import {
  MAX_SEGMENT_CANVAS_AREA,
  SEGMENT_HEIGHT_PX
} from "./constants.js";
import {
  deleteSession,
  putSegment,
  putSession
} from "./db.js";
import {
  maximumSegmentHeight,
  splitRangeAcrossSegments
} from "./segments.js";
import { canvasToBlob, dataUrlToBlob } from "./utils.js";

function createDomAdapter() {
  return {
    createCanvas(width, height) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", {
        alpha: false,
        desynchronized: true
      });
      return { canvas, context };
    },
    decodeFrame(dataUrl) {
      return new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve({
          source: image,
          width: image.naturalWidth,
          height: image.naturalHeight,
          release() {
            image.src = "";
          }
        });
        image.onerror = () => reject(new Error("A captured frame could not be decoded."));
        image.src = dataUrl;
      });
    },
    toBlob(canvas, type = "image/png", quality) {
      return canvasToBlob(canvas, type, quality);
    },
    releaseCanvas(canvas) {
      if (!canvas) return;
      canvas.width = 0;
      canvas.height = 0;
    }
  };
}

function createWorkerAdapter() {
  return {
    createCanvas(width, height) {
      if (typeof OffscreenCanvas !== "function") {
        throw new Error("OffscreenCanvas is not available in this browser context.");
      }
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext("2d", { alpha: false });
      return { canvas, context };
    },
    async decodeFrame(dataUrl) {
      const blob = dataUrlToBlob(dataUrl);
      const bitmap = await createImageBitmap(blob);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release() {
          bitmap.close?.();
        }
      };
    },
    toBlob(canvas, type = "image/png", quality) {
      const options = quality !== undefined ? { type, quality } : { type };
      return canvas.convertToBlob(options);
    },
    releaseCanvas(canvas) {
      if (!canvas) return;
      canvas.width = 0;
      canvas.height = 0;
    }
  };
}

export function createStitcherEngine({
  mode = typeof document !== "undefined" ? "dom" : "worker",
  adapter = null,
  storage = { deleteSession, putSegment, putSession },
  maxCanvasArea = MAX_SEGMENT_CANVAS_AREA
} = {}) {
  const env = adapter || (mode === "dom" ? createDomAdapter() : createWorkerAdapter());
  const sessions = new Map();

  function createSegmentCanvas(width, height) {
    const { canvas, context } = env.createCanvas(width, height);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    return { canvas, context };
  }

  async function createThumbnail(sourceCanvas) {
    const width = 320;
    const height = Math.max(
      80,
      Math.min(200, Math.round(sourceCanvas.height * (width / sourceCanvas.width)))
    );
    const { canvas: thumbnail, context } = env.createCanvas(width, height);
    try {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
      context.drawImage(
        sourceCanvas,
        0,
        0,
        sourceCanvas.width,
        Math.min(sourceCanvas.height, Math.round(height * (sourceCanvas.width / width))),
        0,
        0,
        width,
        height
      );
      return await env.toBlob(thumbnail, "image/jpeg", 0.78);
    } finally {
      env.releaseCanvas(thumbnail);
    }
  }

  async function finalizeCurrentSegment(state, requestedHeight = state.segmentHeight) {
    if (!state.current) return;
    const height = Math.max(
      1,
      Math.min(state.segmentHeight, Math.round(requestedHeight))
    );
    let outputCanvas = state.current.canvas;
    let trimmedCanvas = null;

    if (height !== outputCanvas.height) {
      const trimmed = env.createCanvas(outputCanvas.width, height);
      trimmed.context.fillStyle = "#ffffff";
      trimmed.context.fillRect(0, 0, trimmed.canvas.width, trimmed.canvas.height);
      trimmed.context.drawImage(
        outputCanvas,
        0,
        0,
        trimmed.canvas.width,
        trimmed.canvas.height,
        0,
        0,
        trimmed.canvas.width,
        trimmed.canvas.height
      );
      trimmedCanvas = trimmed.canvas;
      outputCanvas = trimmedCanvas;
    }

    try {
      const blob = await env.toBlob(outputCanvas, "image/png");
      if (state.currentIndex === 0 && !state.thumbnail) {
        state.thumbnail = await createThumbnail(outputCanvas);
      }
      await storage.putSegment({
        sessionId: state.id,
        index: state.currentIndex,
        width: outputCanvas.width,
        height: outputCanvas.height,
        byteSize: blob.size,
        blob
      });
      state.segmentCount += 1;
      state.totalBytes += blob.size;
    } finally {
      if (trimmedCanvas) env.releaseCanvas(trimmedCanvas);
      env.releaseCanvas(state.current.canvas);
      state.current = null;
    }
  }

  function makeState(metadata) {
    return {
      ...metadata,
      maxCanvasArea: metadata.maxCanvasArea || maxCanvasArea,
      current: null,
      currentIndex: 0,
      outputWidth: 0,
      outputHeight: 0,
      scaleX: 1,
      scaleY: 1,
      segmentHeight: SEGMENT_HEIGHT_PX,
      segmentCount: 0,
      totalBytes: 0,
      thumbnail: null,
      lastPageHeight: metadata.pageHeight
    };
  }

  async function startSession(metadata) {
    await storage.deleteSession(metadata.id).catch(() => {});
    sessions.set(metadata.id, makeState(metadata));
    return { ok: true };
  }

  async function ensureSegment(state, index) {
    if (state.current && state.currentIndex === index) return;
    if (state.current && index > state.currentIndex) {
      await finalizeCurrentSegment(state);
      state.currentIndex += 1;
    }
    while (state.currentIndex < index) {
      state.currentIndex += 1;
    }
    if (!state.current) {
      state.current = createSegmentCanvas(state.outputWidth, state.segmentHeight);
    }
  }

  async function addSlice(request) {
    const state = sessions.get(request.id);
    if (!state) throw new Error("The image assembly session no longer exists.");

    const frame = await env.decodeFrame(request.dataUrl);
    try {
      const sourceRect = request.sourceRect || {
        x: 0,
        y: 0,
        width: request.viewportWidth,
        height: request.viewportHeight
      };

      const frameScaleX = frame.width / request.windowViewportWidth;
      const frameScaleY = frame.height / request.windowViewportHeight;

      if (!state.outputWidth) {
        state.scaleX = frameScaleX;
        state.scaleY = frameScaleY;
        state.outputWidth = Math.max(1, Math.round(sourceRect.width * state.scaleX));
        state.segmentHeight = maximumSegmentHeight(
          state.outputWidth,
          SEGMENT_HEIGHT_PX,
          state.maxCanvasArea
        );
      }

      state.lastPageHeight = Math.max(state.lastPageHeight || 0, request.pageHeight || 0);
      state.outputHeight = Math.max(
        state.outputHeight,
        Math.round(state.lastPageHeight * state.scaleY)
      );

      const sliceTop = Math.max(0, Math.round(request.actualY * state.scaleY));
      const sliceHeight = Math.round(sourceRect.height * state.scaleY);
      const pageBottom = Math.round(state.lastPageHeight * state.scaleY);
      const sliceBottom = Math.min(pageBottom, sliceTop + sliceHeight);
      const sourceX = Math.round(sourceRect.x * frameScaleX);
      const sourceYBase = Math.round(sourceRect.y * frameScaleY);
      const sourceWidth = Math.max(1, Math.round(sourceRect.width * frameScaleX));
      const verticalScaleRatio = frameScaleY / state.scaleY;

      const parts = splitRangeAcrossSegments(sliceTop, sliceBottom, state.segmentHeight);
      for (const part of parts) {
        await ensureSegment(state, part.index);
        const segmentTop = part.index * state.segmentHeight;
        const sourcePartOffset = Math.round(part.sourceOffset * verticalScaleRatio);
        const sourcePartLength = Math.max(1, Math.round(part.length * verticalScaleRatio));

        state.current.context.drawImage(
          frame.source,
          sourceX,
          sourceYBase + sourcePartOffset,
          sourceWidth,
          sourcePartLength,
          0,
          part.globalStart - segmentTop,
          state.outputWidth,
          part.length
        );
      }

      return {
        ok: true,
        outputWidth: state.outputWidth,
        outputHeight: state.outputHeight
      };
    } finally {
      frame.release();
    }
  }

  async function finishSession(request) {
    const state = sessions.get(request.id);
    if (!state) throw new Error("The image assembly session no longer exists.");

    state.lastPageHeight = Math.max(1, request.pageHeight || state.lastPageHeight || 1);
    state.outputHeight = Math.max(1, Math.round(state.lastPageHeight * state.scaleY));
    const currentSegmentTop = state.currentIndex * state.segmentHeight;
    const remainingHeight = state.outputHeight - currentSegmentTop;
    await finalizeCurrentSegment(state, remainingHeight);

    const session = {
      id: state.id,
      createdAt: state.createdAt,
      mode: state.mode,
      status: "complete",
      title: state.title,
      url: state.url,
      width: state.outputWidth,
      height: state.outputHeight,
      segmentCount: state.segmentCount,
      byteSize: state.totalBytes,
      thumbnail: state.thumbnail,
      truncated: Boolean(request.truncated),
      annotations: [],
      crop: null
    };
    await storage.putSession(session);
    sessions.delete(request.id);
    return { ok: true, session };
  }

  async function abortSession(request) {
    const state = sessions.get(request.id);
    if (state?.current) {
      env.releaseCanvas(state.current.canvas);
    }
    sessions.delete(request.id);
    await storage.deleteSession(request.id).catch(() => {});
    return { ok: true };
  }

  return {
    startSession,
    addSlice,
    finishSession,
    abortSession
  };
}
