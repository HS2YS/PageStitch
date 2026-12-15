export function maximumSegmentHeight(width, preferredHeight, maximumArea) {
  const safeWidth = Math.max(1, Math.floor(width));
  const safePreferredHeight = Math.max(1, Math.floor(preferredHeight));
  const safeMaximumArea = Math.max(1, Math.floor(maximumArea));
  return Math.max(
    1,
    Math.min(safePreferredHeight, Math.floor(safeMaximumArea / safeWidth))
  );
}

export function safariEdgeTrims(viewportHeight, os = "unknown") {
  const safeViewport = Math.max(1, Math.floor(viewportHeight));
  if (safeViewport < 240) {
    return { trimTop: 0, trimBottom: 0 };
  }

  let rawTop = 0;
  let rawBottom = 0;
  let maxFraction = 0.4;

  if (os === "ios") {
    rawTop = Math.min(120, Math.max(96, Math.round(safeViewport * 0.14)));
    rawBottom = Math.min(120, Math.max(96, Math.round(safeViewport * 0.14)));
    maxFraction = 0.45;
  } else {
    rawTop = Math.min(88, Math.max(64, Math.round(safeViewport * 0.09)));
    rawBottom = Math.min(64, Math.max(40, Math.round(safeViewport * 0.06)));
    maxFraction = 0.35;
  }

  const maxTotal = Math.floor(safeViewport * maxFraction);
  const total = rawTop + rawBottom;
  if (total <= maxTotal || total === 0) {
    return { trimTop: rawTop, trimBottom: rawBottom };
  }
  const ratio = maxTotal / total;
  return {
    trimTop: Math.floor(rawTop * ratio),
    trimBottom: Math.floor(rawBottom * ratio)
  };
}

export function planScrollSlice({
  actualY,
  viewportWidth,
  viewportHeight,
  pageHeight,
  isLast,
  lastWrittenPageY = 0,
  trimTop = 0,
  trimBottom = 0
}) {
  const safeActualY = Math.max(0, Math.round(actualY));
  const safeViewportHeight = Math.max(1, Math.round(viewportHeight));
  const safeViewportWidth = Math.max(1, Math.round(viewportWidth));
  const safePageHeight = Math.max(safeViewportHeight, Math.round(pageHeight));
  const maxScroll = Math.max(0, safePageHeight - safeViewportHeight);

  let cropTop = 0;
  let cropBottom = 0;

  if (safeActualY === 0 && isLast) {
    cropTop = 0;
    cropBottom = 0;
  } else if (safeActualY === 0) {
    cropTop = 0;
    cropBottom = Math.min(safeViewportHeight - 1, Math.max(0, Math.round(trimBottom)));
  } else {
    const overlap = Math.max(0, Math.round(lastWrittenPageY) - safeActualY);
    cropTop = Math.min(safeViewportHeight - 1, overlap);
    if (!isLast) {
      const remaining = safeViewportHeight - cropTop;
      cropBottom = Math.min(Math.max(0, remaining - 1), Math.max(0, Math.round(trimBottom)));
    }
  }

  const cropHeight = Math.max(1, safeViewportHeight - cropTop - cropBottom);
  const destY = safeActualY + cropTop;
  const writtenBottom = Math.max(
    Math.round(lastWrittenPageY),
    Math.min(safePageHeight, destY + cropHeight)
  );
  const nextScrollTarget = isLast
    ? maxScroll
    : Math.min(maxScroll, Math.max(safeActualY + 1, writtenBottom - Math.max(0, Math.round(trimTop))));

  const sourceRect = cropTop === 0 && cropBottom === 0
    ? null
    : {
        x: 0,
        y: cropTop,
        width: safeViewportWidth,
        height: cropHeight
      };

  return {
    destY,
    cropTop,
    cropBottom,
    cropHeight,
    sourceRect,
    writtenBottom,
    nextScrollTarget
  };
}

export function splitRangeAcrossSegments(start, end, segmentHeight) {
  const safeHeight = Math.max(1, Math.floor(segmentHeight));
  const rangeStart = Math.max(0, Math.floor(start));
  const rangeEnd = Math.max(rangeStart, Math.ceil(end));
  const parts = [];
  let cursor = rangeStart;

  while (cursor < rangeEnd) {
    const index = Math.floor(cursor / safeHeight);
    const segmentTop = index * safeHeight;
    const partEnd = Math.min(rangeEnd, segmentTop + safeHeight);
    parts.push({
      index,
      globalStart: cursor,
      globalEnd: partEnd,
      localStart: cursor - segmentTop,
      length: partEnd - cursor,
      sourceOffset: cursor - rangeStart
    });
    cursor = partEnd;
  }
  return parts;
}
