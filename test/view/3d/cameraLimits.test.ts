import { expect, test } from "vitest";
import {
  clampCameraTarget,
  MAX_CAMERA_BETA,
  maxCameraBeta,
  MIN_CAMERA_HEIGHT,
} from "../../../src/view/3d/cameraLimits";
import { MOUNTAIN_ROWS } from "../../../src/engine/areas";
import { SEA_OUTER_DISTANCE } from "../../../src/engine/sea";
import {
  EXPANSION_STEP,
  GRID_RADIUS,
  type BoardBounds,
} from "../../../src/engine/board";
import {
  hexToPixel,
  pixelToHex,
  TILE_TOP,
} from "../../../src/engine/hexGeometry";

const grown = (steps: number): BoardBounds => {
  const extent = GRID_RADIUS + steps * EXPANSION_STEP;
  return { qMin: -extent, qMax: extent, sMin: -extent, sMax: extent };
};

test("a target inside the board is unchanged", () => {
  expect(clampCameraTarget({ x: 10, y: 0, z: -20 }, grown(0))).toEqual({
    x: 10,
    y: TILE_TOP,
    z: -20,
  });
});

test("the target y is set to the tile top", () => {
  expect(clampCameraTarget({ x: 1, y: 7, z: 1 }, grown(0)).y).toBe(TILE_TOP);
});

test("the target can move to the outer end of the sea and the last mountain row", () => {
  const lastRow = hexToPixel(0, -(GRID_RADIUS + MOUNTAIN_ROWS)).z;
  for (const steps of [0, 10]) {
    const bounds = grown(steps);
    expect(clampCameraTarget({ x: 0, y: 0, z: 500 }, bounds).z).toBe(
      SEA_OUTER_DISTANCE,
    );
    expect(clampCameraTarget({ x: 0, y: 0, z: -500 }, bounds).z).toBe(lastRow);
    expect(clampCameraTarget({ x: 0, y: 0, z: 50 }, bounds).z).toBe(50);
  }
});

test("over the sea and the mountains the sides are limited by the edge rows", () => {
  for (const steps of [0, 10]) {
    const bounds = grown(steps);
    for (const row of [GRID_RADIUS, -GRID_RADIUS]) {
      const edgeRow = hexToPixel(0, row).z;
      const beyond = row > 0 ? 1e4 : -1e4;
      for (const x of [1e4, -1e4]) {
        expect(clampCameraTarget({ x, y: 0, z: beyond }, bounds).x).toBeCloseTo(
          clampCameraTarget({ x, y: 0, z: edgeRow }, bounds).x,
        );
      }
    }
  }
});

test("a target beyond the slanted edges is clamped onto the start board", () => {
  const east = clampCameraTarget({ x: 500, y: 0, z: 0 }, grown(0));
  const west = clampCameraTarget({ x: -500, y: 0, z: 0 }, grown(0));
  expect(pixelToHex(east)).toEqual({ q: GRID_RADIUS, r: 0 });
  expect(pixelToHex(west)).toEqual({ q: -GRID_RADIUS, r: 0 });
});

test("the target can pan to the far ends of the grown board", () => {
  for (const steps of [1, 5, 10]) {
    const extent = GRID_RADIUS + steps * EXPANSION_STEP;
    const east = clampCameraTarget({ x: 1e4, y: 0, z: 0 }, grown(steps));
    const west = clampCameraTarget({ x: -1e4, y: 0, z: 0 }, grown(steps));
    expect(east.x).toBeCloseTo(hexToPixel(extent, 0).x);
    expect(west.x).toBeCloseTo(hexToPixel(-extent, 0).x);
  }
});

test("a clamped target is always over the board, the sea or the mountain rows", () => {
  for (const steps of [0, 3, 10]) {
    const bounds = grown(steps);
    for (const x of [-1e4, -100, 0, 100, 1e4]) {
      for (const z of [-20, 0, 20]) {
        const { q, r } = pixelToHex(clampCameraTarget({ x, y: 0, z }, bounds));
        const s = -q - r;
        expect(Math.abs(r)).toBeLessThanOrEqual(GRID_RADIUS);
        expect(q).toBeGreaterThanOrEqual(bounds.qMin);
        expect(q).toBeLessThanOrEqual(bounds.qMax);
        expect(s).toBeGreaterThanOrEqual(bounds.sMin);
        expect(s).toBeLessThanOrEqual(bounds.sMax);
      }
    }
  }
});

test("a degenerate board does not throw off the clamp", () => {
  const empty: BoardBounds = { qMin: 5, qMax: -5, sMin: 5, sMax: -5 };
  expect(
    Number.isFinite(clampCameraTarget({ x: 0, y: 0, z: 0 }, empty).x),
  ).toBe(true);
});

test("the maximum beta at the closest zoom is acos(0.25)", () => {
  expect(maxCameraBeta(2)).toBeCloseTo(Math.acos(0.25));
});

test("the maximum beta at radius 30 is the global limit", () => {
  expect(maxCameraBeta(30)).toBe(MAX_CAMERA_BETA);
});

test("the camera stays at least MIN_CAMERA_HEIGHT above its target", () => {
  for (let radius = 2; radius <= 90; radius += 0.5) {
    expect(radius * Math.cos(maxCameraBeta(radius))).toBeGreaterThanOrEqual(
      MIN_CAMERA_HEIGHT - 1e-9,
    );
  }
});
