import {
  MESSAGE,
  NATIVE_APP_ID,
  NATIVE_CHUNK_BYTES
} from "./constants.js";
import {
  getBrowserApi,
  isBackgroundContext,
  supportsNativeMessaging
} from "./platform.js";

function bytesToBase64(bytes) {
  let binary = "";
  const sliceSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += sliceSize) {
    const chunk = bytes.subarray(offset, offset + sliceSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function blobToBase64(blob) {
  const buffer = await blob.arrayBuffer();
  return bytesToBase64(new Uint8Array(buffer));
}

export async function sendNativeDirect(payload) {
  if (!supportsNativeMessaging()) return null;
  const api = getBrowserApi();
  try {
    return await api.runtime.sendNativeMessage(NATIVE_APP_ID, payload);
  } catch {
    return null;
  }
}

export async function sendNative(payload) {
  if (!supportsNativeMessaging()) return null;
  if (isBackgroundContext()) {
    return sendNativeDirect(payload);
  }
  const api = getBrowserApi();
  try {
    const response = await api.runtime.sendMessage({
      type: MESSAGE.NATIVE_BRIDGE,
      payload
    });
    if (response?.error) {
      throw new Error(response.error);
    }
    return response?.result ?? null;
  } catch {
    return sendNativeDirect(payload);
  }
}

export async function pingNativeApp() {
  return sendNative({ command: "ping" });
}

export async function pullNativeSettings() {
  const response = await sendNative({ command: "getSettings" });
  if (!response?.ok || !response.settings) return null;
  return {
    settings: response.settings,
    updatedAt: Number(response.updatedAt || 0)
  };
}

export async function pushNativeSettings(settings, updatedAt = Date.now()) {
  const response = await sendNative({
    command: "setSettings",
    settings,
    updatedAt
  });
  return Boolean(response?.ok);
}

export async function saveCaptureToNativeApp({
  id,
  title,
  url,
  filename,
  mimeType,
  format,
  width,
  height,
  createdAt,
  blob,
  thumbnailBlob = null,
  chunkBytes = NATIVE_CHUNK_BYTES,
  sender = sendNative
}) {
  if (!blob) throw new Error("No capture data available to save.");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const totalChunks = Math.max(1, Math.ceil(bytes.length / chunkBytes));
  const thumbnailBase64 = thumbnailBlob ? await blobToBase64(thumbnailBlob) : null;

  const startResponse = await sender({
    command: "saveCaptureStart",
    uploadId: id,
    capture: {
      id,
      title: title || "Capture",
      url: url || "",
      filename,
      mimeType: mimeType || blob.type || "image/png",
      format: format || "png",
      width: Math.round(width || 0),
      height: Math.round(height || 0),
      byteSize: bytes.length,
      createdAt: createdAt || new Date().toISOString()
    },
    totalChunks,
    thumbnailBase64
  });

  if (!startResponse?.ok) {
    throw new Error(startResponse?.error || "Could not start saving capture to PageStitch.");
  }

  try {
    for (let index = 0; index < totalChunks; index += 1) {
      const start = index * chunkBytes;
      const slice = bytes.subarray(start, Math.min(bytes.length, start + chunkBytes));
      const chunkResponse = await sender({
        command: "saveCaptureChunk",
        uploadId: id,
        index,
        dataBase64: bytesToBase64(slice)
      });
      if (!chunkResponse?.ok) {
        throw new Error(chunkResponse?.error || "Failed to transfer capture chunk.");
      }
    }

    const finishResponse = await sender({
      command: "saveCaptureFinish",
      uploadId: id
    });
    if (!finishResponse?.ok) {
      throw new Error(finishResponse?.error || "Could not finalize capture in PageStitch.");
    }
    return finishResponse;
  } catch (error) {
    await sender({ command: "saveCaptureAbort", uploadId: id }).catch(() => {});
    throw error;
  }
}
