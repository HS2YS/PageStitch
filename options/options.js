import { localizeDocument, message } from "../shared/i18n.js";
import {
  isIOSContext,
  isSafari,
  supportsDownloads
} from "../shared/platform.js";
import { getSettings, setSettings } from "../shared/settings.js";
import { applyTheme, initTheme } from "../shared/theme.js";

const form = document.querySelector("#settings-form");
const quality = document.querySelector("#jpeg-quality");
const qualityOutput = document.querySelector("#quality-output");
const toast = document.querySelector("#toast");
const shortcutsHint = document.querySelector("#shortcuts-hint");
let toastTimer = null;

function showToast() {
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 1600);
}

function updateQualityOutput() {
  qualityOutput.textContent = `${Math.round(Number(quality.value) * 100)}%`;
}

function applyCapabilities() {
  const safari = isSafari();
  const ios = isIOSContext();
  const hasDownloads = supportsDownloads();

  for (const el of document.querySelectorAll('[data-capability="downloads"]')) {
    el.hidden = !hasDownloads;
  }
  for (const el of document.querySelectorAll('[data-capability="autoDownload"]')) {
    el.hidden = safari;
  }
  for (const el of document.querySelectorAll('[data-capability="toolbarAction"]')) {
    el.hidden = ios;
  }
  for (const el of document.querySelectorAll('[data-capability="shortcutsSection"]')) {
    el.hidden = ios;
  }
  for (const el of document.querySelectorAll('[data-capability="chromeShortcuts"]')) {
    el.hidden = safari;
  }
  if (safari && !ios && shortcutsHint) {
    shortcutsHint.textContent = message("safariShortcutsHint");
  }
}

async function save() {
  const values = Object.fromEntries(new FormData(form));
  applyTheme(values.theme);
  await setSettings({
    format: values.format,
    jpegQuality: Number(values.jpegQuality),
    pdfFormat: values.pdfFormat,
    pdfOrientation: values.pdfOrientation,
    pdfMetadata: form.elements.pdfMetadata.checked,
    captureDelay: Number(values.captureDelay),
    fileNameTemplate: values.fileNameTemplate,
    keepHistory: Number(values.keepHistory),
    downloadSubfolder: values.downloadSubfolder,
    toolbarAction: values.toolbarAction,
    theme: values.theme,
    saveAs: form.elements.saveAs.checked,
    autoDownload: form.elements.autoDownload.checked
  });
  showToast();
}

localizeDocument();
applyCapabilities();
await initTheme();

const settings = await getSettings();
form.elements.format.value = settings.format;
form.elements.jpegQuality.value = settings.jpegQuality;
form.elements.pdfFormat.value = settings.pdfFormat;
form.elements.pdfOrientation.value = settings.pdfOrientation;
form.elements.pdfMetadata.checked = settings.pdfMetadata;
form.elements.captureDelay.value = String(settings.captureDelay);
form.elements.fileNameTemplate.value = settings.fileNameTemplate;
form.elements.keepHistory.value = String(settings.keepHistory);
form.elements.downloadSubfolder.value = settings.downloadSubfolder;
form.elements.toolbarAction.value = settings.toolbarAction;
form.elements.theme.value = settings.theme || "system";
form.elements.saveAs.checked = settings.saveAs;
form.elements.autoDownload.checked = settings.autoDownload;
updateQualityOutput();

form.addEventListener("change", save);
form.elements.fileNameTemplate.addEventListener("input", () => {
  clearTimeout(form.elements.fileNameTemplate.saveTimer);
  form.elements.fileNameTemplate.saveTimer = setTimeout(save, 350);
});
quality.addEventListener("input", updateQualityOutput);
document.querySelector("#shortcuts-button").addEventListener("click", () => {
  chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
});
document.querySelector("#privacy-details-button").addEventListener("click", () => {
  chrome.tabs.create({
    url: chrome.runtime.getURL("onboarding/onboarding.html?review=1")
  });
});
