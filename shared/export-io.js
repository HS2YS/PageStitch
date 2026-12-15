import { getBrowserApi, supportsDownloads } from "./platform.js";

function basenameOf(filename) {
  return String(filename || "capture.png").split(/[\\/]/).pop() || "capture.png";
}

export async function downloadBlob(blob, filename, { saveAs = false } = {}) {
  const url = URL.createObjectURL(blob);
  try {
    if (supportsDownloads()) {
      const api = getBrowserApi();
      await api.downloads.download({
        url,
        filename,
        saveAs,
        conflictAction: "uniquify"
      });
      const timer = setTimeout(() => URL.revokeObjectURL(url), 60_000);
      timer?.unref?.();
      return { method: "downloads" };
    }

    const link = document.createElement("a");
    link.href = url;
    link.download = basenameOf(filename);
    link.rel = "noopener";
    link.style.display = "none";
    document.body.append(link);
    link.click();
    link.remove();
    const timer = setTimeout(() => URL.revokeObjectURL(url), 60_000);
    timer?.unref?.();
    return { method: "anchor" };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

export function canShareFiles(files) {
  if (!Array.isArray(files) || !files.length) return false;
  if (typeof navigator?.share !== "function") return false;
  if (typeof navigator?.canShare === "function") {
    try {
      return navigator.canShare({ files });
    } catch {
      return false;
    }
  }
  return false;
}

export function supportsFileSharing() {
  if (typeof File !== "function") return false;
  try {
    const probe = new File([new Uint8Array([0])], "probe.png", { type: "image/png" });
    return canShareFiles([probe]);
  } catch {
    return false;
  }
}

export async function shareFiles(files, title = "PageStitch") {
  if (!canShareFiles(files)) {
    return { shared: false, unsupported: true };
  }
  try {
    await navigator.share({ files, title });
    return { shared: true, gestureRequired: false };
  } catch (error) {
    if (error?.name === "AbortError") {
      return { shared: false, cancelled: true };
    }
    if (error?.name === "NotAllowedError") {
      return { shared: false, gestureRequired: true, files };
    }
    throw error;
  }
}

export async function copyPngToClipboard(blobFactory) {
  if (typeof navigator?.clipboard?.write !== "function" || typeof ClipboardItem !== "function") {
    throw new Error("Clipboard image copy is not available in this browser.");
  }
  // Construct ClipboardItem synchronously with a Promise so Safari preserves user activation.
  const blobPromise = Promise.resolve().then(blobFactory);
  const item = new ClipboardItem({ "image/png": blobPromise });
  await navigator.clipboard.write([item]);
}
