import { getSettings } from "./settings.js";
import { getBrowserApi } from "./platform.js";

const VALID_THEMES = new Set(["system", "light", "dark"]);

export function applyTheme(theme = "system", root = document.documentElement) {
  if (!root) return;
  const normalized = VALID_THEMES.has(theme) ? theme : "system";
  if (normalized === "system") {
    delete root.dataset.theme;
  } else {
    root.dataset.theme = normalized;
  }
}

export async function initTheme(root = document.documentElement) {
  try {
    const settings = await getSettings();
    applyTheme(settings.theme, root);
  } catch {
    applyTheme("system", root);
  }

  const api = getBrowserApi();
  api?.storage?.onChanged?.addListener?.((changes, areaName) => {
    if (["sync", "local"].includes(areaName) && changes.theme) {
      applyTheme(changes.theme.newValue, root);
    }
  });
}
