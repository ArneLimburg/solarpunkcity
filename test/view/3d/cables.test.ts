import { expect, test } from "vitest";
import { hexDistance } from "../../../src/engine/hexGeometry";
import { PYLON_REACH } from "../../../src/engine/powerNetwork";
import {
  CABLE_RADIUS,
  CABLE_SEGMENTS,
  getCableGeometry,
  getCablePoints,
  getCables,
  getPreviewCables,
} from "../../../src/view/3d/cables";
import { PYLON_ARM_Y } from "../../../src/view/3d/pylon";

const at = (q: number, r: number) => ({ q, r });

test("three pylons in a row at distance 2 have two cables", () => {
  const cables = getCables([at(0, 0), at(2, 0), at(4, 0)]);
  expect(cables).toEqual([
    { from: at(0, 0), to: at(2, 0) },
    { from: at(2, 0), to: at(4, 0) },
  ]);
});

test("the preview has a cable to every pylon that would be connected to the new one", () => {
  const pylons = [at(0, 0), at(2, 0), at(PYLON_REACH + 3, 0)];
  // between two pylons: both are connected, the cable between them stays
  // with the rules but is no new cable
  expect(getPreviewCables(pylons, at(1, 1))).toEqual([
    { from: at(0, 0), to: at(1, 1) },
    { from: at(2, 0), to: at(1, 1) },
  ]);
  // out of reach of all pylons: no cable
  expect(getPreviewCables(pylons, at(0, 10))).toEqual([]);
  // only the pylon within reach
  expect(getPreviewCables(pylons, at(PYLON_REACH + 4, 1))).toEqual([
    { from: at(PYLON_REACH + 3, 0), to: at(PYLON_REACH + 4, 1) },
  ]);
  // a pylon already stands there; without pylons nothing is connected
  expect(getPreviewCables(pylons, at(2, 0))).toEqual([]);
  expect(getPreviewCables([], at(0, 0))).toEqual([]);
});

test("two pylons within reach have a cable, beyond it none", () => {
  expect(getCables([at(0, 0), at(PYLON_REACH, 0)])).toHaveLength(1);
  expect(getCables([at(0, 0), at(PYLON_REACH + 1, 0)])).toHaveLength(0);
  expect(getCables([at(0, 0)])).toHaveLength(0);
  expect(getCables([])).toHaveLength(0);
});

test("the drawn cables connect all pylons that the rules connect", () => {
  const pylons = [
    at(0, 0),
    at(2, 0),
    at(4, 0),
    at(3, 3),
    at(1, 4),
    at(-3, 2),
    at(9, 0),
    at(-4, -4),
  ];
  const components = (edges: [number, number][]) => {
    const parent = pylons.map((_, i) => i);
    const find = (i: number): number =>
      parent[i] === i ? i : (parent[i] = find(parent[i]));
    for (const [a, b] of edges) parent[find(a)] = find(b);
    return pylons.map((_, i) => find(i));
  };
  const rules: [number, number][] = [];
  pylons.forEach((a, i) =>
    pylons.forEach((b, j) => {
      if (i < j && hexDistance(a, b) <= PYLON_REACH) rules.push([i, j]);
    }),
  );
  const drawn = getCables(pylons).map(({ from, to }): [number, number] => [
    pylons.indexOf(from),
    pylons.indexOf(to),
  ]);
  expect(drawn.length).toBeLessThan(rules.length);
  const same = (roots: number[]) => roots.map((a) => roots.map((b) => a === b));
  expect(same(components(drawn))).toEqual(same(components(rules)));
});

test("a cable hangs slightly between the tops of its pylons", () => {
  const points = getCablePoints({ from: at(0, 0), to: at(4, 0) });
  expect(points).toHaveLength(CABLE_SEGMENTS + 1);
  expect(points[0][1]).toBeCloseTo(PYLON_ARM_Y);
  expect(points[CABLE_SEGMENTS][1]).toBeCloseTo(PYLON_ARM_Y);
  const middle = points[CABLE_SEGMENTS / 2][1];
  expect(middle).toBeLessThan(PYLON_ARM_Y);
  // still above trees
  expect(middle).toBeGreaterThan(1);
});

test("the geometry is one merged tube per cable", () => {
  expect(getCableGeometry([]).positions).toHaveLength(0);
  const one = getCableGeometry(getCables([at(0, 0), at(3, 0)]));
  const two = getCableGeometry(getCables([at(0, 0), at(3, 0), at(6, 0)]));
  // eight triangles per piece
  expect(one.indices).toHaveLength(CABLE_SEGMENTS * 8 * 3);
  expect(one.positions).toHaveLength((CABLE_SEGMENTS + 1) * 4 * 3);
  expect(one.normals).toHaveLength(one.positions.length);
  expect(two.indices).toHaveLength(one.indices.length * 2);
  const vertices = two.positions.length / 3;
  expect(Math.max(...two.indices)).toBe(vertices - 1);
  expect(Math.min(...two.indices)).toBe(0);
});

test("the overhead cables keep their radius and have no vertex colors", () => {
  const cables = getCables([at(0, 0), at(3, 0)]);
  const geometry = getCableGeometry(cables);
  expect(geometry.colors).toBeUndefined();
  const [first] = getCablePoints(cables[0]);
  // the second corner of the first ring lies one radius above the point
  expect(geometry.positions[4] - first[1]).toBeCloseTo(CABLE_RADIUS);
  expect(getCableGeometry(cables, getCablePoints, 0.04).positions).not.toEqual(
    geometry.positions,
  );
});
