import { DEFAULT_SETTINGS, SETTINGS_UPDATED_AT_KEY } from "./constants.js";
import { pullNativeSettings, pushNativeSettings } from "./native-bridge.js";
import { getBrowserApi, supportsNativeMessaging } from "./platform.js";

const ALLOWED_KEYS = Object.keys(DEFAULT_SETTINGS);
const VALID_THEMES = new Set(["system", "light", "dark"]);

function sanitizePatch(patch) {
  const next = {};
  for (const [key, value] of Object.entries(patch || {})) {
    if (!ALLOWED_KEYS.includes(key)) continue;
    if (key === "theme" && !VALID_THEMES.has(value)) continue;
    next[key] = value;
  }
  return next;
}

function availableStorageAreas() {
  const api = getBrowserApi();
  return [api?.storage?.sync, api?.storage?.local].filter(Boolean);
}

async function getSafariSettings() {
  const api = getBrowserApi();
  const local = api?.storage?.local;
  let stored = {};
  let localUpdatedAt = 0;

  if (local) {
    try {
      const raw = await local.get({
        ...DEFAULT_SETTINGS,
        [SETTINGS_UPDATED_AT_KEY]: 0
      });
      localUpdatedAt = Number(raw[SETTINGS_UPDATED_AT_KEY] || 0);
      stored = sanitizePatch(raw);
    } catch {
      // Ignore storage read failures and try native bridge.
    }
  }

  const mergedLocal = { ...DEFAULT_SETTINGS, ...stored };
  const nativeResult = await pullNativeSettings().catch(() => null);
  if (nativeResult?.settings) {
    const nativeSanitized = sanitizePatch(nativeResult.settings);
    if (nativeResult.updatedAt >= localUpdatedAt) {
      const mergedNative = { ...DEFAULT_SETTINGS, ...mergedLocal, ...nativeSanitized };
      if (local && nativeResult.updatedAt > localUpdatedAt) {
        await local.set({
          ...mergedNative,
          [SETTINGS_UPDATED_AT_KEY]: nativeResult.updatedAt
        }).catch(() => {});
      }
      return mergedNative;
    }
    if (localUpdatedAt > nativeResult.updatedAt) {
      await pushNativeSettings(mergedLocal, localUpdatedAt).catch(() => {});
    }
  }
  return mergedLocal;
}

async function setSafariSettings(patch) {
  const api = getBrowserApi();
  const local = api?.storage?.local;
  const next = sanitizePatch(patch);
  const now = Date.now();
  let merged = { ...DEFAULT_SETTINGS, ...next };

  if (local) {
    const current = await local.get(DEFAULT_SETTINGS).catch(() => ({}));
    merged = { ...DEFAULT_SETTINGS, ...sanitizePatch(current), ...next };
    await local.set({
      ...next,
      [SETTINGS_UPDATED_AT_KEY]: now
    });
  }

  await pushNativeSettings(merged, now).catch(() => {});
  return merged;
}

export async function getSettings() {
  if (supportsNativeMessaging()) {
    return getSafariSettings();
  }
  for (const area of availableStorageAreas()) {
    try {
      const stored = await area.get(DEFAULT_SETTINGS);
      return { ...DEFAULT_SETTINGS, ...stored };
    } catch {
      // Opera versions without storage.sync fall back to local extension storage.
    }
  }
  return { ...DEFAULT_SETTINGS };
}

export async function setSettings(patch) {
  if (supportsNativeMessaging()) {
    return setSafariSettings(patch);
  }
  const next = sanitizePatch(patch);
  for (const area of availableStorageAreas()) {
    try {
      await area.set(next);
      const stored = await area.get(DEFAULT_SETTINGS);
      return { ...DEFAULT_SETTINGS, ...stored };
    } catch {
      // Try the next supported storage area.
    }
  }
  throw new Error("Extension settings storage is unavailable.");
}
