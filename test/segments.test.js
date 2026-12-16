import test from "node:test";
import assert from "node:assert/strict";
import {
  maximumSegmentHeight,
  planScrollSlice,
  safariEdgeTrims,
  splitRangeAcrossSegments
} from "../shared/segments.js";

test("splitRangeAcrossSegments keeps a frame inside one segment", () => {
  assert.deepEqual(splitRangeAcrossSegments(120, 920, 12000), [{
    index: 0,
    globalStart: 120,
    globalEnd: 920,
    localStart: 120,
    length: 800,
    sourceOffset: 0
  }]);
});

test("splitRangeAcrossSegments preserves every pixel across a boundary", () => {
  const parts = splitRangeAcrossSegments(11700, 12500, 12000);
  assert.deepEqual(parts, [
    {
      index: 0,
      globalStart: 11700,
      globalEnd: 12000,
      localStart: 11700,
      length: 300,
      sourceOffset: 0
    },
    {
      index: 1,
      globalStart: 12000,
      globalEnd: 12500,
      localStart: 0,
      length: 500,
      sourceOffset: 300
    }
  ]);
  assert.equal(parts.reduce((sum, part) => sum + part.length, 0), 800);
});

test("splitRangeAcrossSegments spans multiple complete segments", () => {
  const parts = splitRangeAcrossSegments(0, 25000, 12000);
  assert.deepEqual(parts.map((part) => part.length), [12000, 12000, 1000]);
  assert.deepEqual(parts.map((part) => part.index), [0, 1, 2]);
});

test("maximumSegmentHeight caps wide captures by pixel area", () => {
  assert.equal(maximumSegmentHeight(1920, 6000, 24_000_000), 6000);
  assert.equal(maximumSegmentHeight(7680, 6000, 24_000_000), 3125);
  assert.equal(maximumSegmentHeight(0, 0, 0), 1);
});

test("safariEdgeTrims clears top/bottom blur zones while preserving usable height", () => {
  const ios = safariEdgeTrims(800, "ios");
  assert.ok(ios.trimTop >= 96);
  assert.ok(ios.trimBottom >= 96);
  assert.ok(800 - ios.trimTop - ios.trimBottom >= 440);

  const landscape = safariEdgeTrims(360, "ios");
  assert.ok(landscape.trimTop + landscape.trimBottom <= Math.floor(360 * 0.45));

  const mac = safariEdgeTrims(900, "mac");
  assert.ok(mac.trimTop >= 64);
  assert.ok(mac.trimBottom >= 40);
});

test("planScrollSlice crops blurred top/bottom edges on Safari with exact pixel continuity", () => {
  const pageHeight = 2000;
  const viewportWidth = 390;
  const viewportHeight = 800;
  const trimTop = 100;
  const trimBottom = 100;

  let actualY = 0;
  let lastWrittenPageY = 0;
  const covered = [];

  for (let step = 0; step < 10; step += 1) {
    const maxScroll = pageHeight - viewportHeight;
    const isLast = actualY >= maxScroll - 1;
    const planned = planScrollSlice({
      actualY,
      viewportWidth,
      viewportHeight,
      pageHeight,
      isLast,
      lastWrittenPageY,
      trimTop,
      trimBottom
    });

    if (step > 0) {
      // Every non-first slice must skip Safari's top blur zone and align seamlessly with previous slice.
      assert.ok(planned.cropTop >= trimTop);
      assert.equal(planned.destY, lastWrittenPageY);
    }
    if (!isLast) {
      // Every non-last slice must crop Safari's bottom blur zone.
      assert.equal(planned.cropBottom, trimBottom);
    }

    covered.push([planned.destY, planned.destY + planned.cropHeight]);
    lastWrittenPageY = planned.writtenBottom;
    if (isLast) break;
    actualY = planned.nextScrollTarget;
  }

  assert.equal(covered[0][0], 0);
  assert.equal(covered.at(-1)[1], pageHeight);
  for (let i = 1; i < covered.length; i += 1) {
    assert.equal(covered[i][0], covered[i - 1][1]);
  }
});

test("planScrollSlice handles dynamic viewport height change without gaps", () => {
  const s1 = planScrollSlice({
    actualY: 0,
    viewportWidth: 390,
    viewportHeight: 740,
    pageHeight: 1600,
    isLast: false,
    lastWrittenPageY: 0,
    trimTop: 100,
    trimBottom: 100
  });
  assert.equal(s1.writtenBottom, 640);
  assert.equal(s1.nextScrollTarget, 540);

  // Safari URL bar collapses on scroll: viewport grows from 740 to 820
  const s2 = planScrollSlice({
    actualY: 540,
    viewportWidth: 390,
    viewportHeight: 820,
    pageHeight: 1600,
    isLast: false,
    lastWrittenPageY: s1.writtenBottom,
    trimTop: 110,
    trimBottom: 110
  });
  assert.equal(s2.destY, 640);
  assert.equal(s2.cropTop, 100);
  assert.equal(s2.writtenBottom, 1250);

  const s3 = planScrollSlice({
    actualY: 780,
    viewportWidth: 390,
    viewportHeight: 820,
    pageHeight: 1600,
    isLast: true,
    lastWrittenPageY: s2.writtenBottom,
    trimTop: 110,
    trimBottom: 110
  });
  assert.equal(s3.destY, 1250);
  assert.equal(s3.destY + s3.cropHeight, 1600);
});
