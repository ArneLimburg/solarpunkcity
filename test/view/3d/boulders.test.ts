import { beforeEach, expect, test, vi } from "vitest";
import { createHexCorners, hexToPixel } from "../../../src/engine/hexGeometry";

let boulders: typeof import("../../../src/view/3d/boulders");
let board: typeof import("../../../src/engine/board");
let areas: typeof import("../../../src/engine/areas");

beforeEach(async () => {
  vi.resetModules();
  boulders = await import("../../../src/view/3d/boulders");
  board = await import("../../../src/engine/board");
  areas = await import("../../../src/engine/areas");
});

const isInside = (
  point: { x: number; z: number },
  center: { x: number; z: number },
) => {
  const corners = createHexCorners();
  // the point lies on the inner side of every edge of the hex
  return corners.every((a, i) => {
    const b = corners[(i + 1) % corners.length];
    const cross =
      (b.x - a.x) * (point.z - center.z - a.z) -
      (b.z - a.z) * (point.x - center.x - a.x);
    return cross * ((b.x - a.x) * (0 - a.z) - (b.z - a.z) * (0 - a.x)) >= 0;
  });
};

test("the layout of a tile is deterministic with 3 to 6 boulders inside the tile", () => {
  for (const tile of [
    { q: 12, r: -31 },
    { q: 13, r: -32 },
    { q: -9, r: -33 },
  ]) {
    const layout = boulders.getBoulders(tile);
    expect(boulders.getBoulders(tile)).toEqual(layout);
    expect(layout.length).toBeGreaterThanOrEqual(3);
    expect(layout.length).toBeLessThanOrEqual(6);
    const center = hexToPixel(tile.q, tile.r);
    for (const boulder of layout) {
      expect(boulder.width).toBeGreaterThanOrEqual(0.1);
      expect(boulder.width).toBeLessThanOrEqual(0.5);
      expect(boulder.height).toBeLessThanOrEqual(0.4);
      for (const corner of boulders.getBoulderCorners(tile, boulder)) {
        expect(isInside(corner, center)).toBe(true);
      }
    }
  }
});

test("all tiles together have boulders of different sizes and counts", () => {
  const widths = new Set<number>();
  const counts = new Set<number>();
  for (let q = 0; q < 40; q++) {
    const layout = boulders.getBoulders({ q, r: -32 });
    counts.add(layout.length);
    layout.forEach((boulder) => widths.add(Math.round(boulder.width * 100)));
  }
  expect(counts).toEqual(new Set([3, 4, 5, 6]));
  expect(widths.size).toBeGreaterThan(20);
});

test("two different tiles have different layouts", () => {
  expect(boulders.getBoulders({ q: 12, r: -31 })).not.toEqual(
    boulders.getBoulders({ q: 13, r: -31 }),
  );
  expect(boulders.getBoulders({ q: 12, r: -31 })).not.toEqual(
    boulders.getBoulders({ q: 12, r: -32 }),
  );
});

test("the matrix puts the unit shape on the footprint of the boulder", () => {
  const tile = { q: 12, r: -31 };
  const [boulder] = boulders.getBoulders(tile);
  const matrix = boulders.getBoulderMatrix(tile, boulder);
  expect(matrix).toHaveLength(16);
  const corners = boulders.getBoulderCorners(tile, boulder);
  // the unit corner (0.5, 0.5) goes to the footprint corner (half, half)
  const x = 0.5 * matrix[0] + 0.5 * matrix[8] + matrix[12];
  const z = 0.5 * matrix[2] + 0.5 * matrix[10] + matrix[14];
  expect(x).toBeCloseTo(corners[2].x);
  expect(z).toBeCloseTo(corners[2].z);
  // the top of the boulder is not above 0.4 over the tile top
  expect(matrix[13] + boulder.height / 2).toBeLessThanOrEqual(0.1 + 0.4);
});

test("only tiles with the area mountain get boulders, also after the board has grown", () => {
  const check = () => {
    const tiles = boulders.getMountainTiles();
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.every((tile) => areas.getArea(tile) === "mountain")).toBe(
      true,
    );
    return tiles.length;
  };
  const before = check();
  board.expandBoard();
  expect(check()).toBeGreaterThan(before);
});

test("the boulders of a tile are one mesh of at most 200 triangles", () => {
  const geometry = boulders.getBoulderGeometry();
  expect(geometry.indices).toHaveLength(boulders.BOULDER_TRIANGLES * 3);
  expect(geometry.positions).toHaveLength(geometry.indices.length * 3);
  expect(
    boulders.BOULDER_TRIANGLES * boulders.MAX_BOULDERS,
  ).toBeLessThanOrEqual(200);
  // outward unit normals
  for (let i = 0; i < geometry.normals.length; i += 3) {
    const [x, y, z] = geometry.normals.slice(i, i + 3);
    expect(Math.hypot(x, y, z)).toBeCloseTo(1);
    const dot =
      x * geometry.positions[i] +
      y * geometry.positions[i + 1] +
      z * geometry.positions[i + 2];
    expect(dot).toBeGreaterThan(0);
  }
});
