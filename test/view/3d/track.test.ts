import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../../src/engine/board";
import { RAIL_DIRECTIONS } from "../../../src/engine/railNetwork";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette } from "../../../src/view/3d/farms";
import { hexToPixel } from "../../../src/engine/hexGeometry";
import {
  getEdgePoint,
  getTrackLayout,
  getTrackPaths,
} from "../../../src/view/3d/track";

const masks = Array.from({ length: 64 }, (_, mask) => mask);
const triangles = (mask: number, station: boolean, bridge: boolean) =>
  buildGeometry(getTrackLayout(1, mask, station, bridge)).indices.length / 3;

test("the rails of neighboring tiles meet at the shared edge in every direction", () => {
  RAIL_DIRECTIONS.forEach(({ q, r }, direction) => {
    const opposite = RAIL_DIRECTIONS.findIndex((d) => d.q === -q && d.r === -r);
    const here = hexToPixel(0, 0);
    const there = hexToPixel(q, r);
    // the end of the track that leaves through the edge, in world coordinates
    const start = getTrackPaths(1 << direction)[0][0];
    const end = getTrackPaths(1 << opposite)[0][0];
    expect(here.x + start.x).toBeCloseTo(there.x + end.x);
    expect(here.z + start.z).toBeCloseTo(there.z + end.z);
    // the track of the neighbor on the other side of the same edge
    expect(start).toEqual(getEdgePoint(direction));
    // both leave at a right angle: along the line between the centers
    const next = getTrackPaths(1 << direction)[0][1];
    expect(
      (next.x - start.x) * -start.z + (next.z - start.z) * start.x,
    ).toBeCloseTo(0);
  });
});

test("every connected neighbor gets a rail from its edge, also in curves and branches", () => {
  for (const mask of masks) {
    const starts = getTrackPaths(mask).flatMap((path) => [
      path[0],
      path[path.length - 1],
    ]);
    RAIL_DIRECTIONS.forEach((_, direction) => {
      if ((mask & (1 << direction)) !== 0) {
        const edge = getEdgePoint(direction);
        expect(
          starts.some((p) => Math.hypot(p.x - edge.x, p.z - edge.z) < 1e-9),
        ).toBe(true);
      }
    });
  }
});

test("the layout has rails, sleepers and green between the rails", () => {
  const layout = getTrackLayout(1, 0b001001, false, false);
  expect(getTrackLayout(1, 0b001001, false, false)).toEqual(layout);
  for (const part of layout) {
    expect(FarmPalette).toHaveProperty(part.color);
  }
  expect(layout.filter((p) => p.color === "steel")).toHaveLength(2 * 2);
  expect(layout.some((p) => p.color === "darkWood")).toBe(true);
  expect(layout.some((p) => p.color === "moss")).toBe(true);
});

test("a tile without neighbors is a straight piece, a dead end stops after the center", () => {
  const [straight] = getTrackPaths(0);
  expect(straight).toHaveLength(2);
  expect(straight[0].x + straight[1].x).toBeCloseTo(0);
  expect(straight[0].z).toBeCloseTo(straight[1].z);
  const [end] = getTrackPaths(1);
  expect(end[1]).toEqual({ x: -end[0].x / 2, z: -end[0].z / 2 });
});

test("two neighbors are joined by a curve, three or more by one arm each", () => {
  const [bend] = getTrackPaths(0b000011);
  expect(bend.length).toBeGreaterThan(3);
  const [line] = getTrackPaths(0b001001);
  expect(line).toHaveLength(3);
  expect(getTrackPaths(0b000111)).toHaveLength(3);
  expect(getTrackPaths(63)).toHaveLength(6);
});

test("a station has a platform with a green roof, crates and a bench", () => {
  const plain = getTrackLayout(1, 0b001001, false, false);
  const station = getTrackLayout(1, 0b001001, true, false);
  expect(station.length).toBeGreaterThan(plain.length);
  const added = station.slice(plain.length);
  expect(added.some((p) => p.color === "concrete")).toBe(true);
  expect(added.some((p) => p.color === "moss" && p.y > 0.2)).toBe(true);
  expect(added.some((p) => p.color === "plank")).toBe(true);
  expect(added.some((p) => p.color === "wood")).toBe(true);
  // the platform lies beside the rails, on both sides depending on the branch
  const sides = [0b000111, 0b001011, 0b101001].map((mask) =>
    Math.sign(
      getTrackLayout(1, mask, true, false).find((p) => p.color === "concrete")!
        .z,
    ),
  );
  expect(sides.every((s) => s !== 0)).toBe(true);
});

test("a rail bridge has a timber deck between steel girders and no platform", () => {
  const bridge = getTrackLayout(1, 0b001001, false, true);
  expect(bridge.some((p) => p.color === "plank")).toBe(true);
  expect(bridge.filter((p) => p.color === "steel").length).toBeGreaterThan(
    getTrackLayout(1, 0b001001, false, false).filter((p) => p.color === "steel")
      .length,
  );
  expect(bridge.some((p) => p.color === "wood")).toBe(false);
  // the platform is left out on the water
  expect(getTrackLayout(1, 0b001001, true, true)).toEqual(bridge);
});

test("every shape stays within 1,000 triangles and one opaque mesh", () => {
  for (const mask of masks) {
    for (const [station, bridge] of [
      [false, false],
      [true, false],
      [false, true],
    ] as const) {
      expect(triangles(mask, station, bridge)).toBeLessThanOrEqual(1000);
      const layout = getTrackLayout(1, mask, station, bridge);
      expect(layout.some((p) => p.color === "glass")).toBe(false);
    }
  }
});

test("the layout scales with the hex size", () => {
  const small = getTrackLayout(1, 0b000011, true, false);
  getTrackLayout(2, 0b000011, true, false).forEach((part, i) => {
    expect(part.x).toBeCloseTo(small[i].x * 2);
    expect(part.y).toBeCloseTo(small[i].y * 2);
    expect(part.z).toBeCloseTo(small[i].z * 2);
    expect(part.width).toBeCloseTo(small[i].width * 2);
    expect(part.height).toBeCloseTo(small[i].height * 2);
    expect(part.depth).toBeCloseTo(small[i].depth * 2);
  });
});

let board: typeof import("../../../src/engine/board");
let definitions: typeof import("../../../src/engine/gameDefinitions");
let track: typeof import("../../../src/view/3d/track");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../../src/engine/board");
  definitions = await import("../../../src/engine/gameDefinitions");
  track = await import("../../../src/view/3d/track");
});

function lay(
  tile: HexCoordinates,
  type: "Track" | "RailBridge" = "Track",
  work = 0,
) {
  board.placeBuilding(tile, definitions.BuildingDefinition[type], work);
}

test("the shapes follow the finished tracks and change when a neighbor appears", () => {
  const a = { q: -30, r: 10 };
  const b = { q: -29, r: 10 };
  const c = { q: -28, r: 10 };
  expect(track.getTrackShapes()).toEqual([]);
  lay(a);
  expect(track.getTrackShapes()).toEqual([
    { tile: a, mask: 0, station: false, bridge: false },
  ]);
  lay(b);
  lay(c, "RailBridge");
  // a site is not a track yet
  lay({ q: -27, r: 10 }, "Track", 8);
  const shapes = track.getTrackShapes();
  expect(shapes.map(({ tile, mask }) => [tile, mask])).toEqual([
    [a, 1],
    [b, 0b001001],
    [c, 0b001000],
  ]);
  expect(shapes.map(({ station }) => station)).toEqual([true, false, false]);
  expect(shapes.map(({ bridge }) => bridge)).toEqual([false, false, true]);
});
