import { MESSAGE } from "../shared/constants.js";
import { createStitcherEngine } from "../shared/stitcher.js";

const engine = createStitcherEngine({ mode: "dom" });

chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  if (request?.target !== "offscreen") return undefined;

  const handlers = {
    [MESSAGE.OFFSCREEN_START]: () => engine.startSession(request.metadata),
    [MESSAGE.OFFSCREEN_ADD_SLICE]: () => engine.addSlice(request),
    [MESSAGE.OFFSCREEN_FINISH]: () => engine.finishSession(request),
    [MESSAGE.OFFSCREEN_ABORT]: () => engine.abortSession(request)
  };
  const handler = handlers[request.type];
  if (!handler) return undefined;

  handler()
    .then((result) => sendResponse(result))
    .catch((error) => sendResponse({ error: error.message || String(error) }));
  return true;
});
