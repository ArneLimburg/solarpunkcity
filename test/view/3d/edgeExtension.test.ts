import { expect, test } from "vitest";
import { GRID_RADIUS, getRiverCourse } from "../../../src/engine/board";
import { HEX_SIZE, hexToPixel } from "../../../src/engine/hexGeometry";
import {
  BAND_PEAK_SPACING,
  CORE_HALF_WIDTH,
  MOUNTAIN_SPACING,
  createMountainData,
  getBandPeaks,
  getBandWidth,
  getMountainHeight,
  getMountainSlope,
} from "../../../src/view/3d/mountains";
import {
  SEA_CENTER,
  SEA_OUTER_DISTANCE,
  SEA_RADIUS,
  getBeachPolygons,
  getChannelWidth,
  getEdgeRowZ,
  getMouthChannel,
  getSeaBandWidth,
  getSeaFraction,
  getSeaRings,
  getSeaSector,
  type Point,
} from "../../../src/engine/sea";

const R = GRID_RADIUS;
const course = getRiverCourse(R);
const EXTENSION = 10;
const BAND = EXTENSION * Math.sqrt(3) * HEX_SIZE;
const edgeZ = -1.5 * R;

test("a band is edgeExtension tiles wide", () => {
  expect(getBandWidth(EXTENSION)).toBeCloseTo(BAND);
  expect(getSeaBandWidth(EXTENSION)).toBeCloseTo(BAND);
  expect(getBandWidth(0)).toBe(0);
  expect(getBandPeaks(0)).toEqual([]);
});

test("every band peak is 20–26 high and 10–13 wide, about one every 20 units", () => {
  const peaks = getBandPeaks(EXTENSION);
  expect(peaks.length).toBe(Math.ceil(BAND / BAND_PEAK_SPACING));
  for (const peak of peaks) {
    expect(peak.height).toBeGreaterThanOrEqual(20);
    expect(peak.height).toBeLessThanOrEqual(26);
    expect(peak.width).toBeGreaterThanOrEqual(10);
    expect(peak.width).toBeLessThanOrEqual(13);
    expect(peak.p).toBeGreaterThan(0);
    expect(peak.p).toBeLessThan(BAND);
  }
  const many = getBandPeaks(100);
  expect(many.length).toBeGreaterThan(5);
  for (const peak of many) {
    expect(peak.height).toBeGreaterThanOrEqual(20);
    expect(peak.height).toBeLessThanOrEqual(26);
  }
  for (let i = 1; i < many.length; i++) {
    expect(many[i].p - many[i - 1].p).toBeLessThanOrEqual(BAND_PEAK_SPACING);
  }
});

test("the mountain data is the same on every call", () => {
  expect(createMountainData(R, course, EXTENSION)).toEqual(
    createMountainData(R, course, EXTENSION),
  );
});

test("the core of the mountains with the valley and the inner peaks stays", () => {
  for (let z = edgeZ; z > -95; z -= 1.3) {
    for (let x = -CORE_HALF_WIDTH; x <= CORE_HALF_WIDTH; x += 1.1) {
      expect(getMountainHeight(x, z, R, course, EXTENSION)).toBe(
        getMountainHeight(x, z, R, course),
      );
    }
  }
  expect(getMountainSlope(3, -60, R, course, EXTENSION)).toBe(
    getMountainSlope(3, -60, R, course),
  );
});

test("heights and colors of the facets in the middle part stay the same", () => {
  const facets = (extension: number) => {
    const { positions, colors } = createMountainData(R, course, extension);
    const map = new Map<string, number[]>();
    for (let i = 0; i < positions.length; i += 9) {
      const x = (positions[i] + positions[i + 3] + positions[i + 6]) / 3;
      if (Math.abs(x) < CORE_HALF_WIDTH - 2) {
        map.set(
          positions.slice(i, i + 9).join(","),
          colors.slice((i / 3) * 4, (i / 3) * 4 + 4),
        );
      }
    }
    return map;
  };
  const plain = facets(0);
  expect(plain.size).toBeGreaterThan(100);
  expect(facets(EXTENSION)).toEqual(plain);
});

test("the outer peaks and the slope fade move outward by one band width", () => {
  for (const side of [-1, 1]) {
    for (const [x, z] of [
      [22, -85],
      [29, -75],
      [40, -80],
    ]) {
      expect(
        getMountainHeight(side * (x + BAND), z, R, course, EXTENSION),
      ).toBeCloseTo(getMountainHeight(side * x, z, R, course));
    }
  }
});

test("the bands continue the range with peaks", () => {
  const mid = CORE_HALF_WIDTH + BAND / 2;
  const peak = getBandPeaks(EXTENSION)[0];
  const x = CORE_HALF_WIDTH + peak.p;
  const z = edgeZ - HEX_SIZE - peak.d;
  expect(getMountainHeight(x, z, R, course, EXTENSION)).toBeGreaterThan(
    getMountainHeight(x, z, R, course),
  );
  expect(getMountainHeight(-x, z, R, course, EXTENSION)).toBeGreaterThan(
    getMountainHeight(-x, z, R, course),
  );
  // the foothills and the flat inner part continue
  expect(getMountainHeight(mid, edgeZ - 20, R, course, EXTENSION)).toBeCloseTo(
    getMountainHeight(0, edgeZ - 20, R, course),
    -1,
  );
});

test("the mountains cover the whole extended edge without gaps", () => {
  const data = createMountainData(R, course, EXTENSION);
  const plain = createMountainData(R, course);
  const row = (positions: number[]) => {
    const xs: number[] = [];
    for (let i = 0; i < positions.length; i += 3) {
      if (positions[i + 2] === edgeZ) xs.push(positions[i]);
    }
    // every grid point is a vertex of several facets; the three columns of the stream (up to
    // 1.05 beside the valley center) are not on the grid
    const valleyX = hexToPixel(course[0].q, course[0].r).x;
    return [...new Set(xs)]
      .filter((x) => Math.abs(x - valleyX) > 1.5)
      .sort((a, b) => a - b);
  };
  const extended = row(data.positions);
  const original = row(plain.positions);
  for (let i = 1; i < extended.length; i++) {
    // the gap at the stream is covered by its water
    const gap = extended[i] - extended[i - 1];
    expect(gap).toBeCloseTo(
      gap > 3 * MOUNTAIN_SPACING ? 4 * MOUNTAIN_SPACING : MOUNTAIN_SPACING,
    );
  }
  expect(extended[0]).toBeLessThanOrEqual(
    original[0] - BAND + MOUNTAIN_SPACING,
  );
  expect(extended.at(-1)).toBeGreaterThanOrEqual(
    original.at(-1)! + BAND - MOUNTAIN_SPACING,
  );
  expect(data.indices.length).toBeGreaterThan(plain.indices.length);
});

// ---- sea ----

const course0 = course;
const last = course0[course0.length - 1];

function inside(point: Point, polygon: Point[]) {
  const signs = polygon.map((a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    return (b.x - a.x) * (point.z - a.z) - (b.z - a.z) * (point.x - a.x);
  });
  return signs.every((s) => s >= -1e-9) || signs.every((s) => s <= 1e-9);
}

test("beach and water cover the extended sea sector exactly once", () => {
  const { left, right } = getSeaSector(R);
  const water = [...getSeaRings(EXTENSION), ...getMouthChannel(R, course)];
  const beach = getBeachPolygons(R, course, EXTENSION);
  let seed = 4711;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const edge = getEdgeRowZ(R);
  let inWater = 0;
  let inBeach = 0;
  for (let i = 0; i < 4000; i++) {
    const z = edge + random() * (SEA_OUTER_DISTANCE - edge);
    const from = (left.x / left.z) * z - BAND;
    const to = (right.x / right.z) * z + BAND;
    const point = { x: from + random() * (to - from), z };
    const w = water.filter((polygon) => inside(point, polygon)).length;
    const b = beach.filter((polygon) => inside(point, polygon)).length;
    expect(w + b).toBe(1);
    inWater += w;
    inBeach += b;
  }
  expect(inWater).toBeGreaterThan(0);
  expect(inBeach).toBeGreaterThan(0);
});

test("the sea reaches the skybox wall and the outer pieces move by a band width", () => {
  const plain = getSeaRings().flat();
  const extended = getSeaRings(EXTENSION).flat();
  expect(Math.max(...extended.map((p) => p.z))).toBeCloseTo(SEA_OUTER_DISTANCE);
  expect(Math.max(...extended.map((p) => p.x))).toBeCloseTo(SEA_RADIUS + BAND);
  expect(Math.min(...extended.map((p) => p.x))).toBeCloseTo(-SEA_RADIUS - BAND);
  expect(Math.min(...extended.map((p) => p.z))).toBeCloseTo(
    Math.min(...plain.map((p) => p.z)),
  );
});

test("the river mouth keeps its position and the beach in front stays", () => {
  const mouth = hexToPixel(last.q, last.r).x;
  const half = getChannelWidth() / 2;
  const [frontLeft, frontRight] = getBeachPolygons(R, course, EXTENSION);
  expect(Math.max(...frontLeft.map((p) => p.x))).toBeCloseTo(mouth - half);
  expect(Math.min(...frontRight.map((p) => p.x))).toBeCloseTo(mouth + half);
  // the beach reaches BAND further out on both sides
  const [plainLeft, plainRight] = getBeachPolygons(R, course);
  expect(Math.min(...frontLeft.map((p) => p.x))).toBeCloseTo(
    Math.min(...plainLeft.map((p) => p.x)) - BAND,
  );
  expect(Math.max(...frontRight.map((p) => p.x))).toBeCloseTo(
    Math.max(...plainRight.map((p) => p.x)) + BAND,
  );
});

test("the sea color fraction is the distance to the center of its piece", () => {
  expect(getSeaFraction(0, SEA_CENTER.z - SEA_RADIUS)).toBeCloseTo(1);
  expect(getSeaFraction(30, 80)).toBeCloseTo(Math.hypot(30, 20) / SEA_RADIUS);
  // in the extended sea: the moved piece and the band
  expect(getSeaFraction(30 + BAND, 80, EXTENSION)).toBeCloseTo(
    Math.hypot(30, 20) / SEA_RADIUS,
  );
  expect(getSeaFraction(-30 - BAND, 80, EXTENSION)).toBeCloseTo(
    Math.hypot(30, 20) / SEA_RADIUS,
  );
  expect(getSeaFraction(5, 80, EXTENSION)).toBeCloseTo(
    Math.hypot(5, 20) / SEA_RADIUS,
  );
  const coreX = 20 / Math.tan((Math.PI * 24) / 64);
  expect(getSeaFraction(coreX + BAND / 2, 80, EXTENSION)).toBeCloseTo(
    Math.hypot(coreX, 20) / SEA_RADIUS,
  );
});
