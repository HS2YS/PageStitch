import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildSafariManifest } from "../scripts/safari-manifest.js";

const root = resolve(import.meta.dirname, "..");
const sourceManifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));

test("buildSafariManifest strips Chrome-only keys and adds nativeMessaging + default_popup", () => {
  const safari = buildSafariManifest(sourceManifest);

  assert.equal(safari.manifest_version, 3);
  assert.equal(safari.version, sourceManifest.version);
  assert.equal("minimum_chrome_version" in safari, false);
  assert.equal("minimum_opera_version" in safari, false);
  assert.equal(safari.permissions.includes("offscreen"), false);
  assert.equal(safari.permissions.includes("downloads"), false);
  assert.equal(safari.permissions.includes("unlimitedStorage"), false);
  assert.equal(safari.permissions.includes("nativeMessaging"), true);
  assert.equal(safari.permissions.includes("activeTab"), true);
  assert.equal(safari.permissions.includes("scripting"), true);
  assert.equal(safari.permissions.includes("storage"), true);
  assert.equal(safari.action.default_popup, "popup/popup.html");
  assert.equal(safari.background.page, "background/safari-background.html");
  assert.equal(safari.background.persistent, false);
  assert.equal("service_worker" in safari.background, false);
  assert.equal("type" in safari.background, false);
  assert.equal("host_permissions" in safari, false);
});

test("buildSafariManifest does not mutate the source manifest", () => {
  const before = JSON.stringify(sourceManifest);
  buildSafariManifest(sourceManifest);
  assert.equal(JSON.stringify(sourceManifest), before);
});
