import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { buildSafariManifest } from "./safari-manifest.js";

const root = resolve(import.meta.dirname, "..");
const sourceManifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
const outputDirectory = join(root, "dist");
const safariResourcesDirectory = join(
  root,
  "safari",
  "PageStitch",
  "Shared (Extension)",
  "Resources"
);
const runtimePaths = [
  "LICENSE",
  "_locales",
  "assets/icon-16.png",
  "assets/icon-32.png",
  "assets/icon-48.png",
  "assets/icon-64.png",
  "assets/icon-128.png",
  "background",
  "content",
  "editor",
  "library",
  "offscreen",
  "onboarding",
  "options",
  "popup",
  "shared"
];
const safariRuntimePaths = runtimePaths.filter((path) => path !== "offscreen");
const allowedTargets = new Set(["chrome", "opera", "safari", "both", "all"]);
const targetArgument = process.argv
  .find((argument) => argument.startsWith("--target="))
  ?.split("=")[1] || "both";

if (!allowedTargets.has(targetArgument)) {
  console.error("Use --target=chrome, --target=opera, --target=safari, --target=both, or --target=all.");
  process.exit(1);
}

const targets = targetArgument === "both"
  ? ["chrome", "opera"]
  : targetArgument === "all"
    ? ["chrome", "opera", "safari"]
    : [targetArgument];

function manifestFor(target) {
  if (target === "safari") {
    return buildSafariManifest(sourceManifest);
  }
  const manifest = structuredClone(sourceManifest);
  if (target === "opera") {
    delete manifest.minimum_chrome_version;
    manifest.minimum_opera_version = "95";
  }
  return manifest;
}

function run(command, arguments_, options = {}) {
  const result = spawnSync(command, arguments_, {
    encoding: "utf8",
    ...options
  });
  if (result.status !== 0) {
    throw new Error(
      result.stderr?.trim() ||
      result.stdout?.trim() ||
      `${command} failed with exit code ${result.status}.`
    );
  }
  return result.stdout;
}

function copyRuntimeFiles(destinationRoot, paths) {
  for (const relativePath of paths) {
    const sourcePath = join(root, relativePath);
    const destinationPath = join(destinationRoot, relativePath);
    mkdirSync(resolve(destinationPath, ".."), { recursive: true });
    cpSync(sourcePath, destinationPath, { recursive: true });
  }
}

function auditSafariDirectory(directory) {
  const manifestPath = join(directory, "manifest.json");
  if (!existsSync(manifestPath)) {
    throw new Error("Safari resources directory does not contain manifest.json.");
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  if ("minimum_chrome_version" in manifest || "minimum_opera_version" in manifest) {
    throw new Error("Safari manifest must not declare Chromium minimum version keys.");
  }
  for (const forbidden of ["offscreen", "downloads", "unlimitedStorage"]) {
    if (manifest.permissions?.includes(forbidden)) {
      throw new Error(`Safari manifest must not declare Chrome-only permission "${forbidden}".`);
    }
  }
  if (!manifest.permissions?.includes("nativeMessaging")) {
    throw new Error("Safari manifest must declare nativeMessaging permission.");
  }
  if (manifest.action?.default_popup !== "popup/popup.html") {
    throw new Error("Safari manifest must declare action.default_popup as popup/popup.html.");
  }
  if (existsSync(join(directory, "offscreen"))) {
    throw new Error("Safari resources directory must not include offscreen/.");
  }
}

function syncSafariTarget() {
  mkdirSync(safariResourcesDirectory, { recursive: true });
  for (const entry of readdirSync(safariResourcesDirectory)) {
    rmSync(join(safariResourcesDirectory, entry), { recursive: true, force: true });
  }
  copyRuntimeFiles(safariResourcesDirectory, safariRuntimePaths);
  writeFileSync(
    join(safariResourcesDirectory, "manifest.json"),
    `${JSON.stringify(manifestFor("safari"), null, 2)}\n`
  );
  auditSafariDirectory(safariResourcesDirectory);
  console.log("Synced safari/PageStitch/Shared (Extension)/Resources");
}

function auditArchive(archivePath, target) {
  run("unzip", ["-tq", archivePath], { cwd: root });
  const entries = run("unzip", ["-Z1", archivePath], { cwd: root })
    .split("\n")
    .filter(Boolean);

  if (!entries.includes("manifest.json")) {
    throw new Error(`${basename(archivePath)} does not contain manifest.json at its root.`);
  }
  const forbidden = entries.filter((entry) =>
    /(^|\/)(?:\.DS_Store|node_modules|test|tests|docs|scripts|store|safari)(?:\/|$)/.test(entry) ||
    /(?:^|\/)(?:README|PRIVACY)(?:\.|$)/i.test(entry) ||
    entry.endsWith("icon.svg")
  );
  if (forbidden.length) {
    throw new Error(`${basename(archivePath)} contains non-runtime files: ${forbidden.join(", ")}`);
  }

  const archivedManifest = JSON.parse(
    run("unzip", ["-p", archivePath, "manifest.json"], { cwd: root })
  );
  if (target === "opera") {
    if (archivedManifest.minimum_opera_version !== "95") {
      throw new Error("Opera package must declare minimum_opera_version 95.");
    }
    if ("minimum_chrome_version" in archivedManifest) {
      throw new Error("Opera package must not declare minimum_chrome_version.");
    }
  } else {
    if (archivedManifest.minimum_chrome_version !== "109") {
      throw new Error("Chrome package must declare minimum_chrome_version 109.");
    }
    if ("minimum_opera_version" in archivedManifest) {
      throw new Error("Chrome package must not declare minimum_opera_version.");
    }
  }
  if (archivedManifest.permissions?.includes("nativeMessaging")) {
    throw new Error(`${target} package must not declare nativeMessaging permission.`);
  }
}

mkdirSync(outputDirectory, { recursive: true });

for (const target of targets) {
  if (target === "safari") {
    syncSafariTarget();
    continue;
  }

  const stagingRoot = mkdtempSync(join(tmpdir(), `pagestitch-${target}-`));
  const archiveName = `pagestitch-${sourceManifest.version}-${target}.zip`;
  const archivePath = join(outputDirectory, archiveName);

  try {
    copyRuntimeFiles(stagingRoot, runtimePaths);
    writeFileSync(
      join(stagingRoot, "manifest.json"),
      `${JSON.stringify(manifestFor(target), null, 2)}\n`
    );

    if (existsSync(archivePath)) rmSync(archivePath);
    run("zip", ["-qr", archivePath, "."], { cwd: stagingRoot });
    auditArchive(archivePath, target);
    console.log(`Created dist/${archiveName}`);
  } finally {
    rmSync(stagingRoot, { recursive: true, force: true });
  }
}
