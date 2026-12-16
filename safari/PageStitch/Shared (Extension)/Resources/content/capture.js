(() => {
  if (typeof globalThis.__PAGESTITCH_DISPOSE__ === "function") {
    try {
      globalThis.__PAGESTITCH_DISPOSE__();
    } catch {
      // Ignore cleanup errors from previous injection.
    }
  }
  globalThis.__PAGESTITCH_CONTENT_VERSION__ = 2;

  const MESSAGE = {
    CANCEL_CAPTURE: "capture:cancel",
    REGION_SELECTED: "capture:region-selected",
    REGION_CANCELLED: "capture:region-cancelled",
    CONTENT_PREPARE: "content:prepare",
    CONTENT_SCROLL: "content:scroll",
    CONTENT_STEP_DONE: "content:step-done",
    CONTENT_RESTORE: "content:restore",
    CONTENT_REGION: "content:select-region"
  };

  const captureState = {
    active: false,
    mode: null,
    target: null,
    targetFrame: null,
    targetMarkerValue: null,
    targetKind: "document",
    originalPosition: { x: 0, y: 0 },
    originalInlineStyles: new Map(),
    alteredElements: new Map(),
    fixedElements: [],
    pauseStyles: [],
    hudHost: null,
    hud: null,
    keydownHandler: null,
    delay: 450
  };

  const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

  const afterPaint = () => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });

  function getDocumentHeight() {
    const root = document.scrollingElement || document.documentElement;
    const body = document.body;
    return Math.max(
      root?.scrollHeight || 0,
      root?.offsetHeight || 0,
      root?.clientHeight || 0,
      body?.scrollHeight || 0,
      body?.offsetHeight || 0,
      window.innerHeight
    );
  }

  function getDocumentScrollPosition() {
    const root = document.scrollingElement || document.documentElement;
    const body = document.body;
    return {
      x: Math.max(
        window.scrollX || 0,
        root?.scrollLeft || 0,
        document.documentElement?.scrollLeft || 0,
        body?.scrollLeft || 0
      ),
      y: Math.max(
        window.scrollY || 0,
        root?.scrollTop || 0,
        document.documentElement?.scrollTop || 0,
        body?.scrollTop || 0
      )
    };
  }

  function setDocumentScrollPosition(x, y) {
    try {
      window.scrollTo({ left: x, top: y, behavior: "instant" });
    } catch {
      window.scrollTo(x, y);
    }
    const root = document.scrollingElement || document.documentElement;
    if (root) {
      root.scrollTop = y;
      root.scrollLeft = x;
    }
    if (document.documentElement && document.documentElement !== root) {
      document.documentElement.scrollTop = y;
      document.documentElement.scrollLeft = x;
    }
    if (document.body && document.body !== root && getDocumentScrollPosition().y === 0 && y > 0) {
      document.body.scrollTop = y;
      document.body.scrollLeft = x;
    }
  }

  function canDocumentActuallyScroll() {
    const root = document.scrollingElement || document.documentElement;
    const docHeight = getDocumentHeight();
    if (docHeight <= window.innerHeight + 2) return false;

    const currentY = getDocumentScrollPosition().y;
    if (currentY > 0) return true;

    const htmlStyle = document.documentElement ? getComputedStyle(document.documentElement) : null;
    const bodyStyle = document.body ? getComputedStyle(document.body) : null;
    if (
      htmlStyle &&
      /(hidden|clip)/.test(htmlStyle.overflowY) &&
      (!bodyStyle || /(hidden|clip)/.test(bodyStyle.overflowY))
    ) {
      return false;
    }

    const prevBehavior = document.documentElement?.style.scrollBehavior || "";
    const prevSnap = document.documentElement?.style.scrollSnapType || "";
    if (document.documentElement) {
      document.documentElement.style.setProperty("scroll-behavior", "auto", "important");
      document.documentElement.style.setProperty("scroll-snap-type", "none", "important");
    }
    try {
      const probeY = Math.min(40, Math.max(1, docHeight - window.innerHeight));
      setDocumentScrollPosition(0, probeY);
      const moved = getDocumentScrollPosition().y > 0;
      setDocumentScrollPosition(0, 0);
      return moved;
    } finally {
      if (document.documentElement) {
        if (prevBehavior) {
          document.documentElement.style.scrollBehavior = prevBehavior;
        } else {
          document.documentElement.style.removeProperty("scroll-behavior");
        }
        if (prevSnap) {
          document.documentElement.style.scrollSnapType = prevSnap;
        } else {
          document.documentElement.style.removeProperty("scroll-snap-type");
        }
      }
    }
  }

  function canElementActuallyScroll(element) {
    if (!element || element.clientHeight < 100 || element.scrollHeight <= element.clientHeight + 2) {
      return false;
    }
    if (element.scrollTop > 0) return true;

    const prevBehavior = element.style.scrollBehavior || "";
    const prevSnap = element.style.scrollSnapType || "";
    element.style.setProperty("scroll-behavior", "auto", "important");
    element.style.setProperty("scroll-snap-type", "none", "important");
    try {
      const probeY = Math.min(40, Math.max(1, element.scrollHeight - element.clientHeight));
      element.scrollTop = probeY;
      const moved = element.scrollTop > 0;
      element.scrollTop = 0;
      return moved;
    } catch {
      return false;
    } finally {
      if (prevBehavior) {
        element.style.scrollBehavior = prevBehavior;
      } else {
        element.style.removeProperty("scroll-behavior");
      }
      if (prevSnap) {
        element.style.scrollSnapType = prevSnap;
      } else {
        element.style.removeProperty("scroll-snap-type");
      }
    }
  }

  function collectCandidateElements(rootNode) {
    const collected = [];
    if (!rootNode) return collected;
    const queue = [rootNode];
    const visited = new Set();

    while (queue.length > 0 && collected.length < 15000) {
      const current = queue.shift();
      if (!current || visited.has(current)) continue;
      visited.add(current);

      if (current instanceof Element) {
        collected.push(current);
        if (current.shadowRoot) {
          queue.push(current.shadowRoot);
        }
      }
      const children = current.children || [];
      for (let i = 0; i < children.length; i += 1) {
        queue.push(children[i]);
      }
    }
    return collected;
  }

  function findScrollableTarget({ exclude = null } = {}) {
    const documentTarget = document.scrollingElement || document.documentElement;
    const documentHeight = getDocumentHeight();
    const documentScrolls = exclude !== documentTarget && canDocumentActuallyScroll();
    let winner = documentScrolls ? documentTarget : null;
    let winnerKind = documentScrolls ? "document" : "element";
    let winnerFrame = null;
    let winnerScore = documentScrolls
      ? window.innerWidth *
        window.innerHeight *
        Math.min(4, documentHeight / Math.max(1, window.innerHeight))
      : 0;

    const elements = collectCandidateElements(document.body);
    for (const element of elements) {
      if (element === exclude || element === captureState.hudHost) continue;
      if (element.clientHeight < 100 || element.scrollHeight <= element.clientHeight + 2) continue;
      const style = getComputedStyle(element);
      const allowsScroll =
        /(auto|scroll|overlay)/.test(style.overflowY) ||
        (element === document.body && !/(hidden|clip)/.test(style.overflowY));
      if (!allowsScroll) continue;
      const rect = element.getBoundingClientRect();
      const visibleWidth = Math.max(0, Math.min(rect.right, innerWidth) - Math.max(rect.left, 0));
      const visibleHeight = Math.max(0, Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0));
      if (visibleWidth < 120 || visibleHeight < 120) continue;
      const score = visibleWidth * visibleHeight * Math.min(4, element.scrollHeight / element.clientHeight);
      if (score <= winnerScore) continue;
      if (!canElementActuallyScroll(element)) continue;
      winner = element;
      winnerKind = "element";
      winnerFrame = null;
      winnerScore = score;
    }

    for (const frame of document.querySelectorAll("iframe, frame")) {
      try {
        const frameDocument = frame.contentDocument;
        const frameRoot = frameDocument?.scrollingElement || frameDocument?.documentElement;
        if (!frameRoot || frameRoot === exclude || frameRoot.scrollHeight <= frameRoot.clientHeight + 2) continue;
        const rect = frame.getBoundingClientRect();
        const visibleWidth = Math.max(0, Math.min(rect.right, innerWidth) - Math.max(rect.left, 0));
        const visibleHeight = Math.max(0, Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0));
        if (visibleWidth < 160 || visibleHeight < 160) continue;
        const score =
          visibleWidth *
          visibleHeight *
          Math.min(4, frameRoot.scrollHeight / Math.max(1, frameRoot.clientHeight));
        if (score > winnerScore && canElementActuallyScroll(frameRoot)) {
          winner = frameRoot;
          winnerKind = "frame";
          winnerFrame = frame;
          winnerScore = score;
        }
      } catch {
        // Cross-origin frames remain visible in pixels but cannot be independently scrolled.
      }
    }

    return winner
      ? { target: winner, kind: winnerKind, frame: winnerFrame }
      : { target: documentTarget, kind: "document" };
  }

  function getPosition() {
    if (captureState.targetKind === "element" || captureState.targetKind === "frame") {
      return {
        x: captureState.target.scrollLeft,
        y: captureState.target.scrollTop
      };
    }
    return getDocumentScrollPosition();
  }

  function setPosition(x, y) {
    if (captureState.targetKind === "element" || captureState.targetKind === "frame") {
      try {
        captureState.target.scrollTo({ left: x, top: y, behavior: "instant" });
      } catch {
        captureState.target.scrollTo(x, y);
      }
      captureState.target.scrollTop = y;
      captureState.target.scrollLeft = x;
    } else {
      setDocumentScrollPosition(x, y);
    }
  }

  function getMetrics() {
    if (captureState.targetKind === "frame") {
      const rect = captureState.targetFrame.getBoundingClientRect();
      const x = Math.max(0, rect.left + captureState.targetFrame.clientLeft);
      const y = Math.max(0, rect.top + captureState.targetFrame.clientTop);
      const width = Math.max(
        1,
        Math.min(
          captureState.target.clientWidth,
          captureState.targetFrame.clientWidth,
          window.innerWidth - x
        )
      );
      const height = Math.max(
        1,
        Math.min(
          captureState.target.clientHeight,
          captureState.targetFrame.clientHeight,
          window.innerHeight - y
        )
      );
      return {
        pageWidth: captureState.target.scrollWidth,
        pageHeight: captureState.target.scrollHeight,
        viewportWidth: width,
        viewportHeight: height,
        windowViewportWidth: window.innerWidth,
        windowViewportHeight: window.innerHeight,
        captureRect: { x, y, width, height },
        targetKind: "frame"
      };
    }

    if (captureState.targetKind === "element") {
      if (captureState.target === document.body) {
        const width = Math.min(window.innerWidth, captureState.target.clientWidth || window.innerWidth);
        const height = Math.min(window.innerHeight, captureState.target.clientHeight || window.innerHeight);
        return {
          pageWidth: width,
          pageHeight: Math.max(captureState.target.scrollHeight, height),
          viewportWidth: width,
          viewportHeight: height,
          windowViewportWidth: window.innerWidth,
          windowViewportHeight: window.innerHeight,
          captureRect: null,
          targetKind: "element"
        };
      }
      const rect = captureState.target.getBoundingClientRect();
      const x = Math.max(0, rect.left + captureState.target.clientLeft);
      const y = Math.max(0, rect.top + captureState.target.clientTop);
      const width = Math.max(1, Math.min(captureState.target.clientWidth, window.innerWidth - x));
      const height = Math.max(1, Math.min(captureState.target.clientHeight, window.innerHeight - y));
      return {
        pageWidth: captureState.target.scrollWidth,
        pageHeight: captureState.target.scrollHeight,
        viewportWidth: width,
        viewportHeight: height,
        windowViewportWidth: window.innerWidth,
        windowViewportHeight: window.innerHeight,
        captureRect: { x, y, width, height },
        targetKind: "element"
      };
    }

    return {
      pageWidth: window.innerWidth,
      pageHeight: getDocumentHeight(),
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      windowViewportWidth: window.innerWidth,
      windowViewportHeight: window.innerHeight,
      captureRect: null,
      targetKind: "document"
    };
  }

  function rememberStyle(element, property) {
    if (!captureState.originalInlineStyles.has(element)) {
      captureState.originalInlineStyles.set(element, new Map());
    }
    const styles = captureState.originalInlineStyles.get(element);
    if (!styles.has(property)) {
      styles.set(property, {
        value: element.style.getPropertyValue(property),
        priority: element.style.getPropertyPriority(property)
      });
    }
  }

  function forceStyle(element, property, value) {
    rememberStyle(element, property);
    element.style.setProperty(property, value, "important");
  }

  function restoreRememberedStyles() {
    for (const [element, styles] of captureState.originalInlineStyles) {
      for (const [property, original] of styles) {
        if (original.value) {
          element.style.setProperty(property, original.value, original.priority);
        } else {
          element.style.removeProperty(property);
        }
      }
    }
    captureState.originalInlineStyles.clear();
  }

  const HIDDEN_FLOATING_PROPS = [
    ["visibility", "hidden"],
    ["opacity", "0"],
    ["backdrop-filter", "none"],
    ["-webkit-backdrop-filter", "none"],
    ["pointer-events", "none"]
  ];

  function collectFloatingElements() {
    const known = new Set(captureState.fixedElements.map((item) => item.element));
    const scopeDocument = captureState.targetKind === "frame"
      ? captureState.target.ownerDocument
      : document;
    const elements = scopeDocument.body?.querySelectorAll("*") || [];
    const view = scopeDocument.defaultView || window;
    const scrollPosition = getPosition().y;
    const targetRect = captureState.targetKind === "element"
      ? captureState.target.getBoundingClientRect()
      : null;
    for (const element of elements) {
      if (element === captureState.hudHost || known.has(element)) continue;
      const style = view.getComputedStyle(element);
      if (style.position !== "fixed" && style.position !== "sticky") continue;
      const rect = element.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      known.add(element);
      const rawDocumentTop = targetRect
        ? rect.top - targetRect.top + scrollPosition
        : rect.top + scrollPosition;
      const isAlreadyStuck = style.position === "sticky" && scrollPosition > 0 && rect.top <= 8;
      captureState.fixedElements.push({
        element,
        position: style.position,
        documentTop: isAlreadyStuck ? Math.max(0, scrollPosition - 10) : rawDocumentTop
      });
    }
  }

  function hideFloatingElement(element) {
    if (captureState.alteredElements.has(element)) return;
    const originals = [];
    for (const [property, value] of HIDDEN_FLOATING_PROPS) {
      originals.push({
        property,
        value: element.style.getPropertyValue(property),
        priority: element.style.getPropertyPriority(property)
      });
      element.style.setProperty(property, value, "important");
    }
    captureState.alteredElements.set(element, originals);
  }

  function showFloatingElement(element) {
    const originals = captureState.alteredElements.get(element);
    if (!originals) return;
    for (const original of originals) {
      if (original.value) {
        element.style.setProperty(original.property, original.value, original.priority);
      } else {
        element.style.removeProperty(original.property);
      }
    }
    captureState.alteredElements.delete(element);
  }

  function updateFloatingElements(scrollPosition) {
    if (scrollPosition > 0) {
      collectFloatingElements();
    }
    for (const item of captureState.fixedElements) {
      const shouldHide = item.position === "fixed"
        ? scrollPosition > 0
        : scrollPosition > item.documentTop + 1;
      if (shouldHide) {
        hideFloatingElement(item.element);
      } else {
        showFloatingElement(item.element);
      }
    }
  }

  function restoreFloatingElements() {
    for (const element of [...captureState.alteredElements.keys()]) {
      showFloatingElement(element);
    }
    captureState.alteredElements.clear();
    captureState.fixedElements = [];
  }

  function createHud() {
    const host = document.createElement("div");
    host.dataset.pagestitchUi = "capture-hud";
    host.style.cssText = [
      "all: initial",
      "position: fixed",
      "inset: 18px 18px auto auto",
      "z-index: 2147483647"
    ].join(";");

    const root = host.attachShadow({ mode: "closed" });
    const wrapper = document.createElement("div");
    wrapper.innerHTML = `
      <style>
        :host { all: initial; }
        .hud {
          width: 250px;
          padding: 13px 14px;
          border: 1px solid rgba(255,255,255,.16);
          border-radius: 14px;
          background: rgba(17, 24, 39, .94);
          box-shadow: 0 18px 50px rgba(15, 23, 42, .32);
          color: #f8fafc;
          font: 500 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          backdrop-filter: blur(16px);
        }
        .row { display: flex; align-items: center; gap: 10px; }
        .mark {
          display: grid; place-items: center; flex: 0 0 32px; height: 32px;
          border-radius: 9px; background: linear-gradient(135deg, #7c3aed, #06b6d4);
          font-size: 16px; font-weight: 800;
        }
        .copy { min-width: 0; flex: 1; }
        .title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .detail { margin-top: 2px; color: #a5b4fc; font-size: 11px; }
        button {
          border: 0; border-radius: 8px; padding: 7px 9px; cursor: pointer;
          color: #e2e8f0; background: rgba(255,255,255,.08);
          font: inherit; font-size: 11px;
        }
        button:hover { background: rgba(255,255,255,.14); }
        .track {
          height: 3px; margin-top: 11px; overflow: hidden;
          border-radius: 99px; background: rgba(255,255,255,.11);
        }
        .bar {
          width: 4%; height: 100%; border-radius: inherit;
          background: linear-gradient(90deg, #8b5cf6, #22d3ee);
          transition: width .22s ease;
        }
      </style>
      <div class="hud" role="status" aria-live="polite">
        <div class="row">
          <div class="mark" aria-hidden="true">P</div>
          <div class="copy">
            <div class="title"></div>
            <div class="detail"></div>
          </div>
          <button type="button"></button>
        </div>
        <div class="track"><div class="bar"></div></div>
      </div>
    `;
    root.append(wrapper);
    document.documentElement.append(host);

    const hud = {
      title: wrapper.querySelector(".title"),
      detail: wrapper.querySelector(".detail"),
      bar: wrapper.querySelector(".bar"),
      button: wrapper.querySelector("button")
    };
    hud.title.textContent = chrome.i18n.getMessage("capturing") || "Capturing…";
    hud.detail.textContent = chrome.i18n.getMessage("preparing") || "Preparing page…";
    hud.button.textContent = chrome.i18n.getMessage("cancel") || "Cancel";
    hud.button.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: MESSAGE.CANCEL_CAPTURE });
    });

    captureState.hudHost = host;
    captureState.hud = hud;
  }

  function showHud(progress, step, total) {
    if (!captureState.hudHost) return;
    captureState.hudHost.style.visibility = "visible";
    const template = chrome.i18n.getMessage("scrolling", [String(step), String(total)]);
    captureState.hud.detail.textContent = template || `Capturing section ${step} of ${total}`;
    captureState.hud.bar.style.width = `${Math.max(3, Math.min(100, progress * 100))}%`;
  }

  function hideHud() {
    if (captureState.hudHost) captureState.hudHost.style.visibility = "hidden";
  }

  async function prepare(options) {
    if (captureState.active) {
      await restore();
    }

    captureState.mode = options.mode;
    captureState.delay = Number(options.delay) || 450;
    const selected = findScrollableTarget();
    captureState.target = selected.target;
    captureState.targetFrame = selected.frame || null;
    captureState.targetKind = selected.kind;
    captureState.targetMarkerValue =
      captureState.target.getAttribute("data-pagestitch-capture-target");
    captureState.target.setAttribute("data-pagestitch-capture-target", "true");
    captureState.originalPosition = getPosition();
    captureState.active = true;

    for (const element of new Set([
      document.documentElement,
      document.body,
      captureState.target
    ].filter(Boolean))) {
      forceStyle(element, "scroll-behavior", "auto");
      forceStyle(element, "scroll-snap-type", "none");
      forceStyle(element, "overflow-anchor", "none");
    }

    captureState.pauseStyles = [];
    for (const targetDocument of new Set([
      document,
      captureState.target?.ownerDocument
    ].filter(Boolean))) {
      const pauseStyle = targetDocument.createElement("style");
      pauseStyle.dataset.pagestitchStyle = "capture";
      pauseStyle.textContent = `
        *, *::before, *::after {
          animation-play-state: paused !important;
          caret-color: transparent !important;
          scroll-behavior: auto !important;
          transition-delay: 0s !important;
          transition-duration: 0s !important;
        }
        html::-webkit-scrollbar,
        body::-webkit-scrollbar,
        [data-pagestitch-capture-target="true"]::-webkit-scrollbar {
          display: none !important;
        }
        [data-pagestitch-capture-target="true"] {
          scrollbar-width: none !important;
        }
      `;
      targetDocument.documentElement.append(pauseStyle);
      captureState.pauseStyles.push(pauseStyle);
    }

    setPosition(0, 0);
    await wait(Math.min(captureState.delay, 250));
    await afterPaint();
    collectFloatingElements();
    createHud();

    captureState.keydownHandler = (event) => {
      if (event.key === "Escape") {
        chrome.runtime.sendMessage({ type: MESSAGE.CANCEL_CAPTURE });
      }
    };
    addEventListener("keydown", captureState.keydownHandler, true);

    return {
      ...getMetrics(),
      originalPosition: captureState.originalPosition,
      title: document.title,
      url: location.href
    };
  }

  async function scrollForCapture(options) {
    if (!captureState.active) {
      throw new Error("Capture state was lost. Please start again.");
    }

    const targetPosition = Math.max(0, Number(options.position) || 0);
    hideHud();
    setPosition(0, targetPosition);
    await wait(Number(options.delay) || captureState.delay);
    await afterPaint();

    let actualPosition = getPosition();
    if (targetPosition > 0 && actualPosition.y === 0) {
      // Fallback: if the chosen target refused to scroll, try the next provably scrollable container.
      const fallback = findScrollableTarget({ exclude: captureState.target });
      if (fallback.target && fallback.target !== captureState.target) {
        captureState.target = fallback.target;
        captureState.targetFrame = fallback.frame || null;
        captureState.targetKind = fallback.kind;
        forceStyle(captureState.target, "scroll-behavior", "auto");
        setPosition(0, targetPosition);
        await wait(Math.min(200, Number(options.delay) || captureState.delay));
        await afterPaint();
        actualPosition = getPosition();
      }
    }
    updateFloatingElements(actualPosition.y);
    await afterPaint();
    await wait(60);
    await afterPaint();

    return {
      ...getMetrics(),
      actualX: actualPosition.x,
      actualY: actualPosition.y
    };
  }

  async function stepDone(options) {
    showHud(options.progress, options.step, options.total);
    return { ok: true };
  }

  async function restore() {
    if (!captureState.active) return { ok: true };

    restoreFloatingElements();
    for (const pauseStyle of captureState.pauseStyles) pauseStyle.remove();
    captureState.pauseStyles = [];
    captureState.hudHost?.remove();
    captureState.hudHost = null;
    captureState.hud = null;

    if (captureState.keydownHandler) {
      removeEventListener("keydown", captureState.keydownHandler, true);
      captureState.keydownHandler = null;
    }

    setPosition(captureState.originalPosition.x, captureState.originalPosition.y);
    restoreRememberedStyles();
    if (captureState.targetMarkerValue === null) {
      captureState.target.removeAttribute("data-pagestitch-capture-target");
    } else {
      captureState.target.setAttribute(
        "data-pagestitch-capture-target",
        captureState.targetMarkerValue
      );
    }
    captureState.active = false;
    captureState.target = null;
    captureState.targetFrame = null;
    captureState.targetMarkerValue = null;
    await afterPaint();
    return { ok: true };
  }

  async function selectRegion() {
    const previous = document.querySelector("[data-pagestitch-region-host]");
    previous?.remove();

    const host = document.createElement("div");
    host.dataset.pagestitchRegionHost = "true";
    host.style.cssText = [
      "all: initial",
      "position: fixed",
      "inset: 0",
      "z-index: 2147483647"
    ].join(";");
    const root = host.attachShadow({ mode: "closed" });
    const overlay = document.createElement("div");
    overlay.innerHTML = `
      <style>
        :host { all: initial; }
        .surface {
          position: fixed; inset: 0; cursor: crosshair; touch-action: none;
          background: rgba(15, 23, 42, .32);
          font: 500 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        }
        .hint {
          position: fixed; left: 50%; top: max(20px, env(safe-area-inset-top, 20px)); transform: translateX(-50%);
          display: inline-flex; align-items: center; gap: 10px;
          padding: 8px 10px 8px 14px; border: 1px solid rgba(255,255,255,.18);
          border-radius: 999px; color: white; background: rgba(15,23,42,.88);
          -webkit-backdrop-filter: saturate(180%) blur(18px); backdrop-filter: saturate(180%) blur(18px);
          box-shadow: 0 12px 32px rgba(15,23,42,.32); pointer-events: auto;
          z-index: 2; max-width: calc(100vw - 24px);
        }
        .hint-text {
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .hint-cancel {
          appearance: none; border: 0; border-radius: 999px; padding: 6px 12px;
          background: rgba(255,255,255,.16); color: white; font: inherit; font-weight: 600;
          cursor: pointer; touch-action: manipulation;
        }
        .hint-cancel:hover { background: rgba(255,255,255,.26); }
        .selection {
          position: fixed; display: none; box-sizing: border-box;
          border: 2px solid #67e8f9; background: rgba(34,211,238,.09);
          box-shadow: 0 0 0 99999px rgba(15,23,42,.46);
        }
        .size {
          position: absolute; right: -2px; bottom: -30px; padding: 4px 7px;
          border-radius: 6px; color: white; background: #0f172a; white-space: nowrap;
          font-size: 11px;
        }
      </style>
      <div class="surface">
        <div class="hint">
          <span class="hint-text"></span>
          <button class="hint-cancel" type="button"></button>
        </div>
        <div class="selection"><span class="size"></span></div>
      </div>
    `;
    root.append(overlay);
    document.documentElement.append(host);

    const surface = overlay.querySelector(".surface");
    const selection = overlay.querySelector(".selection");
    const size = overlay.querySelector(".size");
    const cancelButton = overlay.querySelector(".hint-cancel");
    overlay.querySelector(".hint-text").textContent =
      chrome.i18n.getMessage("regionHint") || "Drag to select an area · Esc to cancel";
    cancelButton.textContent = chrome.i18n.getMessage("cancel") || "Cancel";

    let start = null;
    let currentRect = null;

    const cancel = () => {
      cleanup();
      chrome.runtime.sendMessage({ type: MESSAGE.REGION_CANCELLED });
    };

    cancelButton.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
    });
    cancelButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    });

    const keydown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        cancel();
      }
    };

    const cleanup = () => {
      removeEventListener("keydown", keydown, true);
      host.remove();
    };

    surface.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      surface.setPointerCapture(event.pointerId);
      start = { x: event.clientX, y: event.clientY };
      currentRect = null;
      selection.style.display = "block";
    });

    surface.addEventListener("pointermove", (event) => {
      if (!start) return;
      const left = Math.max(0, Math.min(start.x, event.clientX));
      const top = Math.max(0, Math.min(start.y, event.clientY));
      const right = Math.min(innerWidth, Math.max(start.x, event.clientX));
      const bottom = Math.min(innerHeight, Math.max(start.y, event.clientY));
      currentRect = {
        x: Math.round(left),
        y: Math.round(top),
        width: Math.round(right - left),
        height: Math.round(bottom - top)
      };
      Object.assign(selection.style, {
        left: `${currentRect.x}px`,
        top: `${currentRect.y}px`,
        width: `${currentRect.width}px`,
        height: `${currentRect.height}px`
      });
      size.textContent = `${currentRect.width} × ${currentRect.height}`;
    });

    surface.addEventListener("pointerup", async (event) => {
      if (!start) return;
      surface.releasePointerCapture(event.pointerId);
      start = null;
      if (!currentRect || currentRect.width < 4 || currentRect.height < 4) {
        selection.style.display = "none";
        return;
      }
      const rect = currentRect;
      cleanup();
      await afterPaint();
      await wait(80);
      chrome.runtime.sendMessage({
        type: MESSAGE.REGION_SELECTED,
        rect,
        viewport: { width: innerWidth, height: innerHeight },
        title: document.title,
        url: location.href
      });
    });

    addEventListener("keydown", keydown, true);
    return { ok: true };
  }

  const messageListener = (request, _sender, sendResponse) => {
    const handlers = {
      [MESSAGE.CONTENT_PREPARE]: () => prepare(request),
      [MESSAGE.CONTENT_SCROLL]: () => scrollForCapture(request),
      [MESSAGE.CONTENT_STEP_DONE]: () => stepDone(request),
      [MESSAGE.CONTENT_RESTORE]: () => restore(),
      [MESSAGE.CONTENT_REGION]: () => selectRegion()
    };
    const handler = handlers[request?.type];
    if (!handler) return undefined;

    handler()
      .then((result) => sendResponse(result))
      .catch((error) => sendResponse({ error: error.message || String(error) }));
    return true;
  };

  chrome.runtime.onMessage.addListener(messageListener);
  globalThis.__PAGESTITCH_DISPOSE__ = () => {
    chrome.runtime.onMessage.removeListener(messageListener);
    restore().catch(() => {});
  };
})();
