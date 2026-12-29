import { expect, test } from "vitest";
import { WATER_DEPTH, hexToPixel } from "../../../src/engine/hexGeometry";
import { CABLE_RADIUS } from "../../../src/view/3d/cables";
import {
  SEA_CABLE_SEGMENTS,
  getPreviewSeaCables,
  getSeaCablePoints,
  getSeaCables,
} from "../../../src/view/3d/seaCables";

const at = (q: number, r: number) => ({ q, r });
const key = ({
  from,
  to,
}: {
  from: { q: number; r: number };
  to: { q: number; r: number };
}) =>
  [from, to]
    .map(({ q, r }) => `${q},${r}`)
    .sort()
    .join("-");

test("a chain of turbines gets one cable between each two neighbors", () => {
  const cables = getSeaCables([at(0, 41), at(4, 41), at(8, 41)], []);
  expect(cables.map(key)).toEqual(["0,41-4,41", "4,41-8,41"]);
});

test("turbines further apart than 5 tiles get no cable", () => {
  expect(getSeaCables([at(0, 41), at(6, 41)], [])).toEqual([]);
});

test("a turbine near two pylons is connected to both, and no line is drawn twice", () => {
  const turbines = [at(0, 41), at(4, 41)];
  const pylons = [at(2, 33), at(-4, 35)];
  // (0,41) reaches both pylons, (4,41) only the first one, and that pair is
  // already connected through the first turbine
  const cables = getSeaCables(turbines, pylons);
  const keys = cables.map(key);
  expect(keys.sort()).toEqual(["0,41-2,33", "0,41-4,41", "-4,35-0,41"].sort());
  expect(new Set(keys).size).toBe(keys.length);
});

test("two pylons get no sea cable between them", () => {
  expect(getSeaCables([], [at(0, 0), at(3, 0)])).toEqual([]);
});

test("a preview shows the cables that end at the new turbine or pylon", () => {
  const turbines = [at(0, 41)];
  const pylons = [at(2, 33)];
  expect(
    getPreviewSeaCables(turbines, pylons, at(4, 41), "turbine").map(key),
  ).toEqual(["0,41-4,41"]);
  expect(
    getPreviewSeaCables(turbines, pylons, at(-4, 35), "pylon").map(key),
  ).toEqual(["-4,35-0,41"]);
  // a building on the tile adds none
  expect(getPreviewSeaCables(turbines, pylons, at(0, 41), "turbine")).toEqual(
    [],
  );
  expect(getPreviewSeaCables(turbines, pylons, at(2, 33), "pylon")).toEqual([]);
});

test("a sea cable runs below the water and along the land, raised in the preview", () => {
  const cable = { from: at(0, 41), to: at(2, 33) };
  const isSea = (tile: { q: number; r: number }) => tile.r > 36;
  const points = getSeaCablePoints(cable, isSea);
  expect(points).toHaveLength(SEA_CABLE_SEGMENTS + 1);
  const start = hexToPixel(0, 41);
  expect(points[0][0]).toBeCloseTo(start.x);
  expect(points[0][2]).toBeCloseTo(start.z);
  expect(points[0][1]).toBeLessThan(-WATER_DEPTH);
  expect(points[SEA_CABLE_SEGMENTS][1]).toBe(CABLE_RADIUS);
  expect(getSeaCablePoints(cable, isSea, true).every(([, y]) => y > 0)).toBe(
    true,
  );
});
