import {
  MAX_IOS_SEGMENT_CANVAS_AREA,
  MAX_IOS_SINGLE_CANVAS_AREA,
  MAX_SEGMENT_CANVAS_AREA,
  MAX_SINGLE_CANVAS_AREA
} from "./constants.js";

export function getBrowserApi() {
  return globalThis.browser ?? globalThis.chrome ?? null;
}

export function isSafari() {
  const api = getBrowserApi();
  try {
    const extensionUrl = api?.runtime?.getURL?.("") || "";
    if (extensionUrl.startsWith("safari-web-extension:")) return true;
  } catch {
    // Ignore environments without runtime.getURL (e.g. unit tests).
  }
  const protocol = globalThis.location?.protocol || "";
  if (protocol === "safari-web-extension:") return true;
  const ua = globalThis.navigator?.userAgent || "";
  const isAppleWebKit = /AppleWebKit/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox/i.test(ua);
  return isAppleWebKit && !supportsOffscreen() && !supportsDownloads();
}

export function isIOSContext() {
  const nav = globalThis.navigator;
  if (!nav) return false;
  const ua = nav.userAgent || "";
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  if (/Macintosh/i.test(ua) && Number(nav.maxTouchPoints) > 1) return true;
  return false;
}

export async function getPlatformOs() {
  const api = getBrowserApi();
  if (typeof api?.runtime?.getPlatformInfo === "function") {
    try {
      const info = await api.runtime.getPlatformInfo();
      if (info?.os) return info.os;
    } catch {
      // Fall through to synchronous heuristics.
    }
  }
  if (isIOSContext()) return "ios";
  const ua = globalThis.navigator?.userAgent || "";
  if (/Macintosh|Mac OS X/i.test(ua)) return "mac";
  if (/Windows/i.test(ua)) return "win";
  if (/Android/i.test(ua)) return "android";
  if (/Linux/i.test(ua)) return "linux";
  return "unknown";
}

export function supportsOffscreen() {
  const api = getBrowserApi();
  return typeof api?.offscreen?.createDocument === "function";
}

export function supportsDownloads() {
  const api = getBrowserApi();
  return typeof api?.downloads?.download === "function";
}

export function supportsNativeMessaging() {
  const api = getBrowserApi();
  return isSafari() && typeof api?.runtime?.sendNativeMessage === "function";
}

export function supportsContextMenus() {
  const api = getBrowserApi();
  return (
    typeof api?.contextMenus?.create === "function" &&
    typeof api?.contextMenus?.onClicked?.addListener === "function"
  );
}

export function supportsCommands() {
  const api = getBrowserApi();
  return typeof api?.commands?.onCommand?.addListener === "function";
}

export function isServiceWorkerContext() {
  return typeof document === "undefined";
}

export function isBackgroundContext() {
  if (typeof document === "undefined") return true;
  const pathname = globalThis.location?.pathname || "";
  return pathname.endsWith("/safari-background.html");
}

export function maxSegmentAreaForOs(os) {
  return os === "ios" ? MAX_IOS_SEGMENT_CANVAS_AREA : MAX_SEGMENT_CANVAS_AREA;
}

export function maxSingleCanvasAreaForContext() {
  return isIOSContext() ? MAX_IOS_SINGLE_CANVAS_AREA : MAX_SINGLE_CANVAS_AREA;
}

export async function openExtensionOptions() {
  const api = getBrowserApi();
  const optionsUrl = api?.runtime?.getURL?.("options/options.html");
  if (!isIOSContext() && typeof api?.runtime?.openOptionsPage === "function") {
    try {
      await api.runtime.openOptionsPage();
      return;
    } catch {
      // Fall back to opening the options page in a new tab.
    }
  }
  if (optionsUrl && typeof api?.tabs?.create === "function") {
    await api.tabs.create({ url: optionsUrl, active: true });
  }
}
