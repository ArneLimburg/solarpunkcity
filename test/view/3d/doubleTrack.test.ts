import { expect, test } from "vitest";
import { buildGeometry } from "../../../src/view/3d/farmGeometry";
import { FarmPalette, type FarmPart } from "../../../src/view/3d/farms";
import {
  getClearance,
  getDoubleTrackLayout,
  getFootprint,
  getStationParts,
  MIN_CLEARANCE,
} from "../../../src/view/3d/doubleTrack";
import { getLaneShapes } from "../../../src/view/3d/railLanes";
import { getEdgePoint } from "../../../src/view/3d/track";

const masks = Array.from({ length: 64 }, (_, mask) => mask);
const flags = [
  [false, false],
  [true, false],
  [false, true],
  [true, true],
] as const;
const INRADIUS = Math.sqrt(3) / 2;
const bits = (mask: number) =>
  [0, 1, 2, 3, 4, 5].filter((i) => (mask & (1 << i)) !== 0);

test("every neighbor combination stays within 1,000 triangles, with and without station or bridge", () => {
  for (const mask of masks) {
    for (const [station, bridge] of flags) {
      const layout = getDoubleTrackLayout(1, mask, station, bridge);
      expect(buildGeometry(layout).indices.length / 3).toBeLessThanOrEqual(
        1000,
      );
      for (const p of layout) {
        expect(FarmPalette).toHaveProperty(p.color);
        expect(p.color).not.toBe("glass");
      }
    }
  }
}, 60_000);

test("platforms, roofs and girders keep their distance from the center of every lane", () => {
  for (const mask of masks) {
    const lanes = getLaneShapes(mask).map(({ points }) => points);
    for (const bridge of [false, true]) {
      const plain = getDoubleTrackLayout(1, mask, false, bridge);
      const platforms = getStationParts(mask, bridge);
      const girders = plain.filter(
        (p) => p.color === "steel" && p.height > 0.05,
      );
      expect(platforms.length > 0, `mask ${mask} bridge ${bridge}`).toBe(true);
      expect(girders.length > 0, `girders ${mask} ${bridge}`).toBe(bridge);
      for (const p of [...platforms, ...girders]) {
        expect(
          getClearance(p, lanes),
          `mask ${mask}, bridge ${bridge}, ${p.color} at ${p.x}, ${p.z}`,
        ).toBeGreaterThanOrEqual(MIN_CLEARANCE);
      }
    }
  }
}, 60_000);

test("no part leaves the hex tile", () => {
  const normals = [0, 1, 2, 3, 4, 5].map((d) => {
    const edge = getEdgePoint(d);
    return { x: edge.x / INRADIUS, z: edge.z / INRADIUS };
  });
  for (const mask of masks) {
    for (const [station, bridge] of flags) {
      for (const p of getDoubleTrackLayout(1, mask, station, bridge)) {
        for (const { x, z } of getFootprint(p)) {
          for (const n of normals) {
            expect(
              x * n.x + z * n.z,
              `mask ${mask}, ${station}, ${bridge}, ${p.color} ${p.shape} at ${p.x}, ${p.z}`,
            ).toBeLessThanOrEqual(INRADIUS + 1e-9);
          }
        }
      }
    }
  }
}, 60_000);

test("a tile without neighbors shows two parallel straight tracks", () => {
  const layout = getDoubleTrackLayout(1, 0, false, false);
  const rails = layout.filter((p) => p.color === "steel");
  const zs = new Set(rails.map((p) => Math.round(p.z * 1000) / 1000));
  expect([...zs].sort((a, b) => a - b)).toEqual([-0.18, -0.08, 0.08, 0.18]);
});

test("the rails follow the lanes and end tiles have a turning loop", () => {
  const layout = getDoubleTrackLayout(1, 1, false, false);
  const rails = layout.filter((p) => p.color === "steel");
  // the loop reaches far to the sides of the way in
  expect(Math.max(...rails.map((p) => Math.abs(p.z)))).toBeGreaterThan(0.4);
  expect(rails.some((p) => p.x < -0.3)).toBe(true);
  // three neighbors: a lane for every ordered pair
  expect(getLaneShapes(0b010101)).toHaveLength(6);
  expect(
    getDoubleTrackLayout(1, 0b010101, false, false).some(
      (p) => p.color === "gravel",
    ),
  ).toBe(false);
});

test("four or more neighbors end at a level gravel area", () => {
  for (const mask of [0b001111, 0b011111, 0b111111]) {
    const layout = getDoubleTrackLayout(1, mask, false, false);
    const gravel = layout.filter((p) => p.color === "gravel");
    expect(gravel).toHaveLength(1);
    // level with the sleepers
    expect(gravel[0].y + gravel[0].height / 2).toBeCloseTo(0.02);
    // no rail crosses the middle
    for (const rail of layout.filter((p) => p.color === "steel")) {
      expect(Math.hypot(rail.x, rail.z)).toBeGreaterThan(0.3);
    }
  }
  const bridge = getDoubleTrackLayout(1, 0b001111, false, true);
  expect(bridge.filter((p) => p.shape === "cylinder")).toHaveLength(2);
});

test("a station has a platform with a green roof on each outer side of the tracks", () => {
  const added = getStationParts(0b001001, false);
  const platforms = added.filter((p) => p.color === "concrete");
  expect(platforms).toHaveLength(2);
  expect(Math.sign(platforms[0].z)).toBe(-Math.sign(platforms[1].z));
  expect(added.filter((p) => p.color === "moss" && p.y > 0.2)).toHaveLength(2);
  // an end tile has one platform in the middle of the loop
  const end = getStationParts(1, false);
  expect(end.filter((p) => p.color === "concrete")).toHaveLength(1);
  // a junction gets one on each side of the arm with the most room
  const junction = getStationParts(0b010101, false);
  expect(junction.filter((p) => p.color === "concrete")).toHaveLength(2);
  const crowded = getStationParts(0b111111, false);
  expect(crowded.filter((p) => p.color === "concrete")).toHaveLength(2);
});

test("a station on a rail bridge has timber decks beside the track", () => {
  const added = getStationParts(0b001001, true);
  expect(added.filter((p) => p.color === "plank")).toHaveLength(2);
  expect(added.some((p) => p.color === "concrete")).toBe(false);
});

test("the deck and girders of a bridge are wide enough for both tracks", () => {
  const layout = getDoubleTrackLayout(1, 0b001001, false, true);
  const decks = layout.filter((p) => p.color === "plank");
  const reach = Math.max(...decks.map((p) => Math.abs(p.z) + p.depth / 2));
  expect(reach).toBeGreaterThanOrEqual(0.28 - 1e-9);
  const girders = layout.filter((p) => p.color === "steel" && p.height > 0.05);
  expect(girders.length).toBeGreaterThan(0);
  for (const g of girders) {
    expect(Math.abs(g.z)).toBeGreaterThan(0.26);
  }
});

test("the layout scales with the hex size and is deterministic", () => {
  const small = getDoubleTrackLayout(1, 0b000011, true, true);
  expect(getDoubleTrackLayout(1, 0b000011, true, true)).toEqual(small);
  getDoubleTrackLayout(2, 0b000011, true, true).forEach((p, i) => {
    expect(p.x).toBeCloseTo(small[i].x * 2);
    expect(p.y).toBeCloseTo(small[i].y * 2);
    expect(p.z).toBeCloseTo(small[i].z * 2);
    expect(p.width).toBeCloseTo(small[i].width * 2);
    expect(p.height).toBeCloseTo(small[i].height * 2);
    expect(p.depth).toBeCloseTo(small[i].depth * 2);
  });
});

test("lane shapes list a lane per ordered pair and two straight lanes without neighbors", () => {
  expect(getLaneShapes(0).map(({ from, to }) => [from, to])).toEqual([
    [0, 3],
    [3, 0],
  ]);
  expect(getLaneShapes(1)).toEqual([
    expect.objectContaining({ from: 0, to: 0, loop: true }),
  ]);
  expect(bits(0b000111)).toEqual([0, 1, 2]);
  expect(getLaneShapes(0b000111)).toHaveLength(6);
});

test("the clearance is the distance of the nearest point of a part", () => {
  const box: FarmPart = {
    shape: "box",
    color: "concrete",
    x: 0,
    y: 0,
    z: 0.5,
    width: 0.2,
    height: 0.1,
    depth: 0.2,
    rotation: 0,
    tilt: 0,
  };
  expect(
    getClearance(box, [
      [
        { x: -1, z: 0 },
        { x: 1, z: 0 },
      ],
    ]),
  ).toBeCloseTo(0.4);
});
