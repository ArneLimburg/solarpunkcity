import { expect, test } from "vitest";
import { TILE_TOP } from "../../../src/engine/hexGeometry";
import {
  GLIDE_DURATION,
  getGroundPoint,
  getPanShift,
  getTwistAlphaDelta,
  getTwistAngle,
  startGlide,
  stepGlide,
  updateVelocity,
  type CameraPose,
  type CanvasView,
} from "../../../src/view/3d/cameraPan";

const view: CanvasView = { left: 10, top: 20, width: 1280, height: 800 };
const centerX = view.left + view.width / 2;
const centerY = view.top + view.height / 2;

function pose(radius: number, beta = Math.PI / 3, alpha = Math.PI / 4) {
  return {
    alpha,
    beta,
    radius,
    target: { x: 3, z: -2 },
    fov: 0.8,
  } satisfies CameraPose;
}

// pixels per world unit at the target, horizontally
function pixelsPerUnit(radius: number) {
  return view.height / (2 * radius * Math.tan(0.4));
}

test("the middle of the canvas shows the target", () => {
  const point = getGroundPoint(pose(30), view, centerX, centerY)!;
  expect(point.x).toBeCloseTo(3, 6);
  expect(point.z).toBeCloseTo(-2, 6);
});

test("a sideways drag moves the ground point by the same pixels at every zoom level", () => {
  for (const radius of [10, 30, 90]) {
    const shift = getPanShift(
      pose(radius),
      view,
      { x: centerX, y: centerY },
      { x: centerX + 100, y: centerY },
    );
    expect(Math.hypot(shift.x, shift.z) * pixelsPerUnit(radius)).toBeCloseTo(
      100,
      -1,
    );
  }
});

test("a vertical drag keeps the ground point under the pointer", () => {
  for (const radius of [10, 30, 90]) {
    const p = pose(radius);
    const from = { x: centerX, y: centerY };
    const to = { x: centerX, y: centerY + 100 };
    const shift = getPanShift(p, view, from, to);
    const before = getGroundPoint(p, view, from.x, from.y)!;
    const moved = { ...p, target: { x: 3 + shift.x, z: -2 + shift.z } };
    const after = getGroundPoint(moved, view, to.x, to.y)!;
    expect(after.x).toBeCloseTo(before.x, 3);
    expect(after.z).toBeCloseTo(before.z, 3);
  }
});

test("dragging down moves the target away from the camera", () => {
  const shift = getPanShift(
    pose(30, 1, 0),
    view,
    { x: centerX, y: centerY },
    { x: centerX, y: centerY + 50 },
  );
  // the camera sits at positive x, so "away" is negative x
  expect(shift.x).toBeLessThan(0);
});

test("a pointer above the horizon causes no movement", () => {
  const flat = pose(30, 1.5);
  expect(getGroundPoint(flat, view, centerX, view.top - 400)).toBeNull();
  expect(
    getPanShift(
      flat,
      view,
      { x: centerX, y: centerY },
      { x: centerX, y: view.top - 400 },
    ),
  ).toEqual({ x: 0, z: 0 });
  expect(
    getPanShift(
      flat,
      view,
      { x: centerX, y: view.top - 400 },
      { x: centerX, y: centerY },
    ),
  ).toEqual({ x: 0, z: 0 });
});

test("a camera below the ground plane hits nothing", () => {
  const low = { ...pose(30), beta: Math.PI * 0.9 };
  expect(getGroundPoint(low, view, centerX, centerY)).toBeNull();
  expect(TILE_TOP).toBeGreaterThan(0);
});

test("a pointer near the horizon is limited to a small multiple of the pixels at the target", () => {
  const flat = pose(30, 1.5);
  const from = { x: centerX, y: centerY - 50 };
  const to = { x: centerX, y: centerY - 60 };
  const unlimited = getGroundPoint(flat, view, from.x, from.y)!;
  const target = getGroundPoint(flat, view, to.x, to.y)!;
  expect(
    Math.hypot(unlimited.x - target.x, unlimited.z - target.z),
  ).toBeGreaterThan(5);
  const shift = getPanShift(flat, view, from, to);
  const length = Math.hypot(shift.x, shift.z);
  const atTarget = (10 / pixelsPerUnit(30)) * 3;
  expect(length).toBeLessThanOrEqual(atTarget / Math.cos(1.5) + 1e-9);
  expect(length).toBeGreaterThan(0);
});

test("the twist angle and its change wrap around", () => {
  expect(getTwistAngle({ x: 0, y: 0 }, { x: 0, y: 5 })).toBeCloseTo(
    Math.PI / 2,
  );
  expect(getTwistAlphaDelta(0.1, 0.3)).toBeCloseTo(0.2);
  expect(getTwistAlphaDelta(3, -3)).toBeCloseTo(2 * Math.PI - 6);
  expect(getTwistAlphaDelta(-3, 3)).toBeCloseTo(6 - 2 * Math.PI);
});

test("the velocity is smoothed and the first sample is taken as it is", () => {
  const first = updateVelocity(null, { x: 1, z: 2 }, 0.1);
  expect(first).toEqual({ x: 10, z: 20 });
  const second = updateVelocity(first, { x: 0, z: 0 }, 0.1);
  expect(second.x).toBeCloseTo(4);
  expect(second.z).toBeCloseTo(8);
  // very short steps count as the smallest step
  expect(updateVelocity(null, { x: 1, z: 0 }, 0).x).toBeCloseTo(250);
});

test("a pointer that rested or did not move starts no glide", () => {
  expect(startGlide(null, 0)).toBeNull();
  expect(startGlide({ x: 5, z: 0 }, 0.5)).toBeNull();
  expect(startGlide({ x: 5, z: 0 }, 0.01)).toEqual({
    velocity: { x: 5, z: 0 },
    elapsed: 0,
  });
});

function totalGlide(frame: number) {
  let glide = startGlide({ x: 10, z: -4 }, 0);
  let x = 0;
  let time = 0;
  while (glide) {
    const step = stepGlide(glide, frame);
    x += step.move.x;
    time += Math.min(frame, GLIDE_DURATION - glide.elapsed);
    glide = step.glide;
  }
  return { x, time };
}

test("the glide stops within 0.3 s and does not depend on the frame rate", () => {
  const slow = totalGlide(1 / 30);
  const fast = totalGlide(1 / 240);
  expect(slow.time).toBeCloseTo(GLIDE_DURATION);
  expect(fast.time).toBeCloseTo(GLIDE_DURATION);
  expect(slow.x).toBeCloseTo(fast.x, 6);
  expect(slow.x).toBeGreaterThan(0);
  // a single long frame ends the glide
  const long = stepGlide({ velocity: { x: 1, z: 1 }, elapsed: 0 }, 5);
  expect(long.glide).toBeNull();
});
