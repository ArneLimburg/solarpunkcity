import { expect, test } from "vitest";

import {
  GRID_RADIUS,
  getTriangle,
  isOnBoard,
  type HexCoordinates,
  type Orientation,
} from "../../src/engine/board";
import {
  CHUNK_SIZE,
  HEX_SIZE,
  getChunkCenter,
  getChunkKey,
  getNearestTriangle,
  createHexCorners,
  hexDistance,
  hexToPixel,
  pixelToHex,
  tileKey,
} from "../../src/engine/hexGeometry";

test("hexDistance counts the steps between two tiles", () => {
  expect(hexDistance({ q: 0, r: 0 }, { q: 0, r: 0 })).toBe(0);
  expect(hexDistance({ q: 0, r: 0 }, { q: 1, r: -1 })).toBe(1);
  expect(hexDistance({ q: 2, r: 1 }, { q: -1, r: 3 })).toBe(3);
  expect(hexDistance({ q: -2, r: 2 }, { q: 3, r: -3 })).toBe(5);
});

test("chunks are 8 tiles wide and have a center", () => {
  expect(CHUNK_SIZE).toBeCloseTo(16 * HEX_SIZE * Math.sqrt(3));
  expect(getChunkKey(0, 0)).toBe("0_0");
  expect(getChunkKey(CHUNK_SIZE + 1, -1)).toBe("1_-1");
  expect(getChunkCenter("0_0")).toEqual({
    x: CHUNK_SIZE / 2,
    z: CHUNK_SIZE / 2,
  });
  const { x, z } = getChunkCenter("1_-1");
  expect(getChunkKey(x, z)).toBe("1_-1");
});

test("tileKey joins q and r", () => {
  expect(tileKey({ q: -2, r: 3 })).toBe("-2,3");
});

test("the hex corners form a flat-top hexagon", () => {
  const corners = createHexCorners();
  expect(corners).toHaveLength(6);
  for (const corner of corners) {
    expect(Math.hypot(corner.x, corner.z)).toBeCloseTo(HEX_SIZE);
  }
  expect(corners[0].x).toBeCloseTo(Math.cos(Math.PI / 6));
});

test("pixelToHex never returns negative zero", () => {
  expect(pixelToHex({ x: -0.001, z: -0.001 })).toEqual({ q: 0, r: 0 });
});

test("pixelToHex inverts hexToPixel for all board tiles", () => {
  let count = 0;
  for (let q = -GRID_RADIUS; q <= GRID_RADIUS; q++) {
    for (let r = -GRID_RADIUS; r <= GRID_RADIUS; r++) {
      if (!isOnBoard({ q, r })) continue;
      count++;
      const position = hexToPixel(q, r);
      expect(pixelToHex(position)).toEqual({ q, r });
    }
  }
  expect(count).toBeGreaterThan(0);
});

// pixel position of a fractional cube coordinate (x = q, z = r)
const fromCube = (xCube: number, zCube: number) => ({
  x: (xCube + zCube / 3) * Math.sqrt(3) * HEX_SIZE,
  z: 1.5 * zCube * HEX_SIZE,
});

// "+ 0" turns -0 into 0
const hexAt = (xCube: number, zCube: number) => {
  const { q, r } = pixelToHex(fromCube(xCube, zCube));
  return { q: q + 0, r: r + 0 };
};

test("cube rounding corrects the coordinate with the largest rounding error", () => {
  // x has the largest error: x is recomputed from y and z
  expect(hexAt(0.45, -0.4)).toEqual({ q: 0, r: 0 });
  // y has the largest error: y is recomputed from x and z
  expect(hexAt(0.1, 0.1)).toEqual({ q: 0, r: 0 });
  // z has the largest error: z is recomputed from x and y
  expect(hexAt(0.1, 0.45)).toEqual({ q: 0, r: 0 });
});

const triangleKeys = (center: HexCoordinates, orientation: Orientation) =>
  getTriangle(center, orientation).map(tileKey).sort();

// a point 70 % of the way from the middle of a tile to its corner i
const towardCorner = (tile: HexCoordinates, i: number) => {
  const middle = hexToPixel(tile.q, tile.r);
  const corner = createHexCorners()[i];
  return { x: middle.x + 0.7 * corner.x, z: middle.z + 0.7 * corner.z };
};

test("the nearest triangle is the three tiles around the nearest corner in all six sectors", () => {
  const expected = [
    [
      { q: 0, r: 0 },
      { q: 1, r: 0 },
      { q: 0, r: 1 },
    ],
    [
      { q: 0, r: 0 },
      { q: 0, r: 1 },
      { q: -1, r: 1 },
    ],
    [
      { q: 0, r: 0 },
      { q: -1, r: 1 },
      { q: -1, r: 0 },
    ],
    [
      { q: 0, r: 0 },
      { q: -1, r: 0 },
      { q: 0, r: -1 },
    ],
    [
      { q: 0, r: 0 },
      { q: 0, r: -1 },
      { q: 1, r: -1 },
    ],
    [
      { q: 0, r: 0 },
      { q: 1, r: -1 },
      { q: 1, r: 0 },
    ],
  ];
  for (const tile of [
    { q: 0, r: 0 },
    { q: 3, r: -2 },
  ]) {
    expected.forEach((offsets, i) => {
      const { center, orientation } = getNearestTriangle(towardCorner(tile, i));
      expect(triangleKeys(center, orientation)).toEqual(
        offsets
          .map((o) => tileKey({ q: tile.q + o.q, r: tile.r + o.r }))
          .sort(),
      );
    });
  }
});

test("the nearest triangle on the border of two tiles contains both", () => {
  const { center, orientation } = getNearestTriangle({
    x: (Math.sqrt(3) / 2) * HEX_SIZE,
    z: 0,
  });
  const keys = triangleKeys(center, orientation);
  expect(keys).toContain(tileKey({ q: 0, r: 0 }));
  expect(keys).toContain(tileKey({ q: 1, r: 0 }));
  // the middle of a tile belongs to one of the triangles around it
  const middle = getNearestTriangle({ x: 0, z: 0 });
  expect(triangleKeys(middle.center, middle.orientation)).toContain(
    tileKey({ q: 0, r: 0 }),
  );
});

test("the nearest triangle at the board edge reaches off the board", () => {
  const edge = { q: GRID_RADIUS, r: 0 };
  const { center, orientation } = getNearestTriangle(towardCorner(edge, 0));
  const tiles = getTriangle(center, orientation);
  expect(tiles.some((tile) => !isOnBoard(tile))).toBe(true);
  expect(tiles.some(isOnBoard)).toBe(true);
});

test("hexToPixel places neighbors one hex apart", () => {
  const origin = hexToPixel(0, 0);
  const east = hexToPixel(1, 0);
  expect(origin.x).toBe(0);
  expect(Math.hypot(east.x, east.z)).toBeCloseTo(Math.sqrt(3) * HEX_SIZE);
});
