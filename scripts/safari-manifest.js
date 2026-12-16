const CHROME_ONLY_PERMISSIONS = new Set([
  "downloads",
  "offscreen",
  "unlimitedStorage"
]);

export function buildSafariManifest(sourceManifest) {
  const manifest = structuredClone(sourceManifest);
  delete manifest.minimum_chrome_version;
  delete manifest.minimum_opera_version;

  const permissions = (manifest.permissions || []).filter(
    (permission) => !CHROME_ONLY_PERMISSIONS.has(permission)
  );
  if (!permissions.includes("nativeMessaging")) {
    permissions.push("nativeMessaging");
  }
  manifest.permissions = permissions;

  manifest.background = {
    page: "background/safari-background.html",
    persistent: false
  };

  manifest.action = {
    ...(manifest.action || {}),
    default_popup: "popup/popup.html"
  };

  return manifest;
}
