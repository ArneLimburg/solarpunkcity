import { expect, test } from "vitest";
import { HEX_SIZE, hexToPixel } from "../../../src/engine/hexGeometry";
import {
  CAP_SEGMENTS,
  CENTER_LINE_LIFT,
  CORNER_RADIUS,
  LEVELS,
  TANGENT_LENGTH,
  TRAIL_LIFT,
  TRAIL_WIDTH,
  TRAIL_Z_OFFSET_UNITS,
  getTrailGeometry,
  getTrailMesh,
} from "../../../src/view/3d/trailGeometry";
import {
  CORNER_SEGMENTS,
  createRoundedHexOutline,
} from "../../../src/view/3d/hexCorners";
import type { Trail, TrailLevel } from "../../../src/view/walking/trails";

const trail = (edge: string, level: TrailLevel = "narrow"): Trail => ({
  edge,
  wear: 1,
  level,
});

test("lift and depth bias rise strictly from level to level", () => {
  for (let i = 1; i < LEVELS.length; i++) {
    expect(TRAIL_LIFT[LEVELS[i]]).toBeGreaterThan(TRAIL_LIFT[LEVELS[i - 1]]);
    expect(TRAIL_Z_OFFSET_UNITS[LEVELS[i]]).toBeLessThan(
      TRAIL_Z_OFFSET_UNITS[LEVELS[i - 1]],
    );
  }
  for (const level of LEVELS) {
    expect(TRAIL_Z_OFFSET_UNITS[level]).toBeLessThan(0);
  }
  // the center line lies above the bike path surface and all lower levels
  expect(TRAIL_LIFT.bikePath + CENTER_LINE_LIFT).toBeGreaterThan(
    TRAIL_LIFT.wide,
  );
});

const distance = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);

// the three edges at the vertex between the tiles (0,0), (1,0) and (0,1)
const EDGE_A = "0,0|1,0";
const EDGE_B = "0,0|0,1";
const EDGE_C = "1,0|0,1";

test("the tangent length is about 0.29 of the hex size", () => {
  expect(CORNER_RADIUS).toBeCloseTo(0.5 * HEX_SIZE);
  expect(TANGENT_LENGTH).toBeCloseTo(0.2887, 4);
});

test("a single edge has a straight part without the tangent lengths and two caps", () => {
  const geometry = getTrailGeometry([trail(EDGE_A)]);
  expect(geometry.wide).toEqual({ straights: [], arcs: [], caps: [] });
  expect(geometry.narrow.arcs).toHaveLength(0);
  const [straight] = geometry.narrow.straights;
  expect(distance(straight.start, straight.end)).toBeCloseTo(
    HEX_SIZE - 2 * TANGENT_LENGTH,
  );
  // the center line lies on the edge: perpendicular to the line between the tile centers
  const a = hexToPixel(0, 0);
  const b = hexToPixel(1, 0);
  const along = {
    x: straight.end.x - straight.start.x,
    z: straight.end.z - straight.start.z,
  };
  expect(along.x * (b.x - a.x) + along.z * (b.z - a.z)).toBeCloseTo(0);
  expect(straight.start.x).toBeCloseTo(Math.sqrt(3) / 2);
  const { caps } = geometry.narrow;
  expect(caps).toHaveLength(2);
  // the caps sit at the ends of the straight part and point away from it
  for (const cap of caps) {
    const nearest = [straight.start, straight.end].sort(
      (p, q) => distance(p, cap.point) - distance(q, cap.point),
    )[0];
    expect(distance(nearest, cap.point)).toBeLessThan(1e-6);
    // not on the sharp hex vertex, which lies the tangent length further out
    expect(
      distance(cap.point, {
        x: nearest.x + cap.direction.x * TANGENT_LENGTH,
        z: nearest.z + cap.direction.z * TANGENT_LENGTH,
      }),
    ).toBeCloseTo(TANGENT_LENGTH);
  }
  expect(caps.map((cap) => cap.point)).toEqual(
    expect.arrayContaining([straight.start, straight.end]),
  );
  expect(
    caps[0].direction.x * caps[1].direction.x +
      caps[0].direction.z * caps[1].direction.z,
  ).toBeCloseTo(-1);
});

test("two edges at a vertex are joined by one arc on the corner of the shared tile", () => {
  const geometry = getTrailGeometry([trail(EDGE_A), trail(EDGE_B)]);
  expect(geometry.narrow.straights).toHaveLength(2);
  expect(geometry.narrow.arcs).toHaveLength(1);
  // caps only at the two far ends
  expect(geometry.narrow.caps).toHaveLength(2);
  const [{ center, points }] = geometry.narrow.arcs;
  expect(points).toHaveLength(CORNER_SEGMENTS + 1);
  // every point lies on the rounded corner of tile (0,0) (the origin) from hexCorners.ts
  const outline = createRoundedHexOutline(HEX_SIZE);
  for (const point of points) {
    expect(Math.min(...outline.map((o) => distance(o, point)))).toBeLessThan(
      1e-6,
    );
    expect(distance(center, point)).toBeCloseTo(CORNER_RADIUS, 6);
  }
  // 60° turn
  const first = points[0];
  const last = points[points.length - 1];
  const turn =
    Math.atan2(last.z - center.z, last.x - center.x) -
    Math.atan2(first.z - center.z, first.x - center.x);
  expect(Math.abs(turn)).toBeCloseTo(Math.PI / 3);
  // the arc starts and ends at the ends of the straight parts
  const ends = geometry.narrow.straights.flatMap((s) => [s.start, s.end]);
  for (const point of [first, last]) {
    expect(Math.min(...ends.map((end) => distance(end, point)))).toBeLessThan(
      1e-6,
    );
  }
  // tangential: the arc radius is perpendicular to the edge at the joint
  for (const straight of geometry.narrow.straights) {
    const along = {
      x: straight.end.x - straight.start.x,
      z: straight.end.z - straight.start.z,
    };
    for (const point of [first, last]) {
      for (const end of [straight.start, straight.end]) {
        if (distance(end, point) < 1e-6) {
          const radius = { x: point.x - center.x, z: point.z - center.z };
          expect(radius.x * along.x + radius.z * along.z).toBeCloseTo(0);
        }
      }
    }
  }
});

test("three edges at a vertex give three arcs and no caps there", () => {
  const geometry = getTrailGeometry([
    trail(EDGE_A),
    trail(EDGE_B),
    trail(EDGE_C),
  ]);
  expect(geometry.narrow.arcs).toHaveLength(3);
  // the three far ends
  expect(geometry.narrow.caps).toHaveLength(3);
});

test("an arc takes the lower level and the wider edge gets a cap", () => {
  const geometry = getTrailGeometry([
    trail(EDGE_A, "bikePath"),
    trail(EDGE_B, "narrow"),
  ]);
  expect(geometry.narrow.arcs).toHaveLength(1);
  expect(geometry.bikePath.arcs).toHaveLength(0);
  // narrow: only the far end; bike path: the joint and the far end
  expect(geometry.narrow.caps).toHaveLength(1);
  expect(geometry.bikePath.caps).toHaveLength(2);
  // the center line only runs on the bike path straight part, not on the arc
  expect(
    getTrailMesh(geometry.bikePath, TRAIL_WIDTH.bikePath, true),
  ).toMatchObject({ lineVertices: 4 });
});

test("the center line runs through the arc of two bike paths", () => {
  const geometry = getTrailGeometry([
    trail(EDGE_A, "bikePath"),
    trail(EDGE_B, "bikePath"),
  ]);
  expect(geometry.bikePath.arcs).toHaveLength(1);
  expect(geometry.bikePath.caps).toHaveLength(2);
  const mesh = getTrailMesh(geometry.bikePath, TRAIL_WIDTH.bikePath, true);
  expect(mesh.lineVertices).toBe(2 * 4 + 2 * (CORNER_SEGMENTS + 1));
  const line = mesh.positions.slice(-mesh.lineVertices * 3);
  expect(
    line.filter((_, i) => i % 3 === 1).every((y) => y === CENTER_LINE_LIFT),
  );
});

test("trails of level none are ignored", () => {
  const geometry = getTrailGeometry([trail(EDGE_A, "none")]);
  expect(geometry.narrow.straights).toHaveLength(0);
  expect(geometry.bikePath.caps).toHaveLength(0);
});

test("the mesh is one flat geometry of strips and half discs", () => {
  const geometry = getTrailGeometry([trail(EDGE_A), trail(EDGE_B)]);
  const { positions, indices, normals, lineVertices } = getTrailMesh(
    geometry.narrow,
    TRAIL_WIDTH.narrow,
  );
  const vertices = positions.length / 3;
  expect(lineVertices).toBe(0);
  expect(vertices).toBe(
    2 * 4 + 2 * (CORNER_SEGMENTS + 1) + 2 * (CAP_SEGMENTS + 2),
  );
  expect(indices.length / 3).toBe(
    2 * 2 + 2 * CORNER_SEGMENTS + 2 * CAP_SEGMENTS,
  );
  expect(Math.max(...indices)).toBe(vertices - 1);
  expect(normals).toHaveLength(positions.length);
  expect(positions.filter((_, i) => i % 3 === 1).every((y) => y === 0)).toBe(
    true,
  );
  expect(normals.filter((_, i) => i % 3 === 1).every((y) => y === 1)).toBe(
    true,
  );
});

test("a level without trails gets a degenerate triangle", () => {
  const geometry = getTrailGeometry([]);
  const mesh = getTrailMesh(geometry.bikePath, TRAIL_WIDTH.bikePath, true);
  expect(mesh.positions).toHaveLength(9);
  expect(mesh.indices).toEqual([0, 1, 2]);
  expect(mesh.lineVertices).toBe(0);
});

test("a bike path is 0.25 wide, the strips are as wide as their level", () => {
  expect(TRAIL_WIDTH.narrow).toBeCloseTo(0.08);
  expect(TRAIL_WIDTH.wide).toBeCloseTo(0.18);
  expect(TRAIL_WIDTH.bikePath).toBeCloseTo(0.25);
  const geometry = getTrailGeometry([trail(EDGE_A, "wide")]);
  const { positions } = getTrailMesh(geometry.wide, TRAIL_WIDTH.wide);
  // the strip lies across the edge: width along the line between the tile centers (x here)
  const xs = positions.filter((_, i) => i % 3 === 0);
  expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(TRAIL_WIDTH.wide);
});
