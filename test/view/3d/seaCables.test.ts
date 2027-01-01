import { expect, test } from "vitest";
import { WATER_DEPTH, hexToPixel } from "../../../src/engine/hexGeometry";
import { SEA_RADIUS, getSeaFraction } from "../../../src/engine/sea";
import { getCableGeometry } from "../../../src/view/3d/cables";
import { PYLON_ARM_Y } from "../../../src/view/3d/pylon";
import {
  SEA_CABLE_RADIUS,
  getPreviewSeaCables,
  getSeaCableColor,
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

const cables = [
  { from: at(-18, 36), to: at(-15, 29), pylon: "to" as const },
  { from: at(-15, 29), to: at(-18, 36), pylon: "from" as const },
  { from: at(-18, 36), to: at(-20, 40) },
];

test("a sea cable in the water is above the surface, none is at beach height", () => {
  for (const extension of [0, 6]) {
    for (const cable of cables) {
      const points = getSeaCablePoints(cable, extension);
      const water = points.filter(([, y]) => y < 0);
      expect(water.length).toBeGreaterThan(0);
      for (const [, y] of water) {
        expect(y + SEA_CABLE_RADIUS).toBeGreaterThan(-WATER_DEPTH);
        expect(y).toBeLessThan(-0.01);
      }
    }
  }
});

test("a sea cable changes from water to land at the drawn shoreline", () => {
  for (const extension of [0, 6]) {
    const points = getSeaCablePoints(cables[0], extension);
    const i = points.findIndex(([, y]) => y >= 0);
    expect(i).toBeGreaterThan(0);
    for (const [x, , z] of [points[i - 1], points[i]]) {
      expect(Math.abs(getSeaFraction(x, z, extension) - 1)).toBeLessThan(
        0.3 / SEA_RADIUS,
      );
    }
    expect(getSeaFraction(points[0][0], points[0][2], extension)).toBeLessThan(
      1,
    );
  }
});

test("a cable to a pylon rises to the cross arm, a cable between turbines does not", () => {
  const pylon = hexToPixel(-15, 29);
  for (const cable of cables.slice(0, 2)) {
    const points = getSeaCablePoints(cable);
    const end = cable.pylon === "to" ? points[points.length - 1] : points[0];
    expect(end[1]).toBe(PYLON_ARM_Y);
    expect(end[0]).toBeCloseTo(pylon.x);
    expect(end[2]).toBeCloseTo(pylon.z);
    const before = points.filter(
      ([x, , z]) => Math.hypot(x - pylon.x, z - pylon.z) >= 0.5,
    );
    expect(Math.max(...before.map(([, y]) => y))).toBeLessThan(0.1);
  }
  expect(
    Math.max(...getSeaCablePoints(cables[2]).map(([, y]) => y)),
  ).toBeLessThan(0);
});

test("the geometry is finite and colored by water and land", () => {
  for (const cable of cables) {
    const { positions, colors } = getCableGeometry(
      [cable],
      (c) => getSeaCablePoints(c),
      SEA_CABLE_RADIUS,
      getSeaCableColor,
    );
    expect([...positions, ...colors!].every(Number.isFinite)).toBe(true);
    expect(colors).toHaveLength((positions.length / 3) * 4);
    const points = getSeaCablePoints(cable);
    for (const point of points) {
      expect(getSeaCableColor(point)).toEqual(
        point[1] < 0 ? [0.02, 0.2, 0.34] : [0.12, 0.12, 0.14],
      );
    }
  }
});

test("the preview stays above the water and rises at the pylon", () => {
  const points = getSeaCablePoints(cables[0], 0, true);
  expect(points.every(([, y]) => y > 0)).toBe(true);
  expect(points[points.length - 1][1]).toBe(PYLON_ARM_Y);
});
