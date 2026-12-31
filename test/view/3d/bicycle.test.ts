import { expect, test } from "vitest";
import {
  CARGO_PLATFORM_Z,
  CRATE_SIZE,
  MAX_BICYCLE_TRIANGLES,
  MAX_CARGO_BIKE_TRIANGLES,
  SADDLE_HEIGHT,
  getBicycleBounds,
  getBicycleGeometry,
  getCargoBikeGeometry,
  getCargoBikeLayout,
  getCrateGeometry,
  getBicycleLayout,
  getBicycleTriangleCount,
  getPawnBob,
  getPawnLift,
  getStandingHeight,
} from "../../../src/view/3d/bicycle";
import { TILE_TOP } from "../../../src/engine/hexGeometry";
import {
  CENTER_LINE_LIFT,
  SETTLER_LIFT,
  TRAIL_LIFT,
} from "../../../src/view/3d/trailGeometry";

test("the bicycle has two wheels, a frame, a handlebar and a saddle", () => {
  const layout = getBicycleLayout();
  expect(layout.filter(({ shape }) => shape === "wheel")).toHaveLength(2);
  expect(layout.filter(({ shape }) => shape === "box")).toHaveLength(4);
});

test("the bicycle stays within the triangle budget", () => {
  expect(getBicycleTriangleCount()).toBeLessThanOrEqual(MAX_BICYCLE_TRIANGLES);
  const { positions, normals, indices } = getBicycleGeometry();
  expect(positions).toHaveLength(normals.length);
  expect(indices).toHaveLength(getBicycleTriangleCount() * 3);
  expect(Math.max(...indices)).toBe(positions.length / 3 - 1);
});

test("the cargo bike is the bicycle with a platform and two side boards over the front wheel", () => {
  const layout = getCargoBikeLayout();
  expect(layout.slice(0, getBicycleLayout().length)).toEqual(
    getBicycleLayout(),
  );
  expect(layout.filter(({ shape }) => shape === "box")).toHaveLength(7);
  const { positions, normals, indices } = getCargoBikeGeometry();
  expect(positions).toHaveLength(normals.length);
  expect(indices.length / 3).toBeGreaterThan(getBicycleTriangleCount());
  expect(indices.length / 3).toBeLessThanOrEqual(MAX_CARGO_BIKE_TRIANGLES);
  // the boards stand above the platform, which lies over the front wheel
  const boxes = layout.slice(-3) as { y: number; z: number }[];
  expect(boxes.every(({ z }) => z === CARGO_PLATFORM_Z)).toBe(true);
  expect(boxes[1].y).toBeGreaterThan(boxes[0].y);
  expect(boxes[0].y).toBeGreaterThan(0.14);
});

test("the crate is one box around its center", () => {
  const { positions, indices } = getCrateGeometry();
  expect(indices).toHaveLength(36);
  expect(Math.max(...positions)).toBeCloseTo(CRATE_SIZE / 2);
  expect(Math.min(...positions)).toBeCloseTo(-CRATE_SIZE / 2);
});

test("the bicycle is small, stands on the ground and points to +z", () => {
  const { min, max } = getBicycleBounds();
  expect(min[1]).toBeCloseTo(0, 5);
  expect(max[1]).toBeLessThan(0.25);
  expect(max[0] - min[0]).toBeLessThan(0.15);
  expect(min[0]).toBeCloseTo(-max[0], 5);
  expect(max[2] - min[2]).toBeGreaterThan(0.2);
  expect(max[2] - min[2]).toBeLessThan(0.4);
  // the saddle is at the height the pawn sits on
  expect(max[1]).toBeGreaterThan(SADDLE_HEIGHT);
});

test("all normals are finite unit vectors", () => {
  const { positions, normals } = getBicycleGeometry();
  for (let i = 0; i < normals.length; i += 3) {
    expect(Math.hypot(normals[i], normals[i + 1], normals[i + 2])).toBeCloseTo(
      1,
      5,
    );
  }
  expect(positions.every(Number.isFinite)).toBe(true);
});

test("the winding of every face is clockwise seen from outside", () => {
  const { positions, indices } = getBicycleGeometry();
  const { normals } = getBicycleGeometry();
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => indices[t + k] * 3);
    const u = [0, 1, 2].map((k) => positions[b + k] - positions[a + k]);
    const v = [0, 1, 2].map((k) => positions[c + k] - positions[a + k]);
    const cross = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ];
    // left-handed: the cross product points against the normal
    const dot =
      cross[0] * normals[a] +
      cross[1] * normals[a + 1] +
      cross[2] * normals[a + 2];
    expect(dot).toBeLessThan(0);
  }
});

test("walking and cycling settlers stand at the center line of a bike path", () => {
  const line = TILE_TOP + TRAIL_LIFT.bikePath + CENTER_LINE_LIFT;
  expect(SETTLER_LIFT).toBeCloseTo(0.01, 10);
  expect(getStandingHeight(0)).toBeCloseTo(line, 10);
  expect(getStandingHeight(0.5)).toBeCloseTo(line + 0.5, 10);
  // walking: feet on the line; cycling: the wheels on the line, the pawn on the saddle
  expect(getStandingHeight(0) + getPawnLift(false)).toBeCloseTo(line, 10);
  expect(getStandingHeight(0) + getPawnLift(true)).toBeCloseTo(
    line + SADDLE_HEIGHT,
    10,
  );
});

test("the pawn sits at saddle height and does not bob while cycling", () => {
  expect(getPawnLift(false)).toBe(0);
  expect(getPawnLift(true)).toBe(SADDLE_HEIGHT);
  expect(getPawnBob(false, true, Math.PI / 2, 0.012)).toBeCloseTo(0.012);
  expect(getPawnBob(false, false, Math.PI / 2, 0.012)).toBe(0);
  expect(getPawnBob(true, true, Math.PI / 2, 0.012)).toBe(0);
});
