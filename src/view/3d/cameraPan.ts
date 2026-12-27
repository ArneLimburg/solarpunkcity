import { TILE_TOP } from "../../engine/hexGeometry";

// Gesture math of the map camera (pure): pointer ray to the ground plane, target shift that keeps
// the ground point under the pointer, movement limit, twist angle and glide.

export type CameraPose = {
  alpha: number;
  beta: number;
  radius: number;
  target: { x: number; z: number };
  // vertical field of view in radians
  fov: number;
};

// the canvas on the page (client coordinates)
export type CanvasView = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type Vec2 = { x: number; z: number };

// a pan step may move the map by at most this multiple of the distance the same pixels cover
// at the camera target (measured on the ground)
export const MAX_PAN_FACTOR = 3;
// smallest cosine of beta used for the limit (at a flat angle the ground stretches)
const MIN_COS_BETA = 0.05;
// glide: time constant of the decay and total duration in seconds
export const GLIDE_TAU = 0.06;
export const GLIDE_DURATION = 0.3;
// a pointer that rested this long (seconds) before release causes no glide
export const GLIDE_REST_TIME = 0.08;
// smallest time step used to estimate the velocity (seconds)
const MIN_VELOCITY_DT = 0.004;
// share of the newest sample in the smoothed velocity
const VELOCITY_BLEND = 0.6;
// camera tilt per pixel of a two-finger drag (radians)
export const TILT_PER_PIXEL = 0.005;

// Ground point (y = TILE_TOP) under a pixel, or null at or above the horizon.
export function getGroundPoint(
  pose: CameraPose,
  view: CanvasView,
  px: number,
  py: number,
): Vec2 | null {
  const { alpha, beta, radius, target } = pose;
  const sinA = Math.sin(alpha);
  const cosA = Math.cos(alpha);
  const sinB = Math.sin(beta);
  const cosB = Math.cos(beta);
  const position = {
    x: target.x + radius * cosA * sinB,
    y: TILE_TOP + radius * cosB,
    z: target.z + radius * sinA * sinB,
  };
  const forward = { x: -cosA * sinB, y: -cosB, z: -sinA * sinB };
  const right = { x: -sinA, z: cosA };
  const up = { x: -cosB * cosA, y: sinB, z: -cosB * sinA };
  const half = Math.tan(pose.fov / 2);
  const nx = ((px - view.left) / view.width) * 2 - 1;
  const ny = 1 - ((py - view.top) / view.height) * 2;
  const aspect = view.width / view.height;
  const dir = {
    x: forward.x + right.x * nx * half * aspect + up.x * ny * half,
    y: forward.y + up.y * ny * half,
    z: forward.z + right.z * nx * half * aspect + up.z * ny * half,
  };
  if (dir.y >= -1e-6 || position.y <= TILE_TOP) {
    return null;
  }
  const s = (TILE_TOP - position.y) / dir.y;
  return { x: position.x + dir.x * s, z: position.z + dir.z * s };
}

// Shift of the camera target that moves the ground point under `from` to `to`, limited to
// MAX_PAN_FACTOR times what the same pixels move at the target. Zero if a pointer is at or
// above the horizon.
export function getPanShift(
  pose: CameraPose,
  view: CanvasView,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Vec2 {
  const a = getGroundPoint(pose, view, from.x, from.y);
  const b = getGroundPoint(pose, view, to.x, to.y);
  if (!a || !b) {
    return { x: 0, z: 0 };
  }
  const shift = { x: a.x - b.x, z: a.z - b.z };
  const pixels = Math.hypot(to.x - from.x, to.y - from.y);
  const perPixel = (2 * pose.radius * Math.tan(pose.fov / 2)) / view.height;
  const limit =
    (MAX_PAN_FACTOR * pixels * perPixel) /
    Math.max(Math.cos(pose.beta), MIN_COS_BETA);
  const length = Math.hypot(shift.x, shift.z);
  if (length > limit) {
    const scale = limit / length;
    return { x: shift.x * scale, z: shift.z * scale };
  }
  return shift;
}

// Angle of the line between two fingers (screen coordinates, y down).
export function getTwistAngle(
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

// Change of the camera alpha for a twist of the fingers from one angle to the next: the map turns
// by the same angle, wrapped to (-π, π].
export function getTwistAlphaDelta(previous: number, current: number): number {
  let delta = current - previous;
  while (delta > Math.PI) {
    delta -= 2 * Math.PI;
  }
  while (delta <= -Math.PI) {
    delta += 2 * Math.PI;
  }
  return delta;
}

// Smoothed pan velocity (units per second) after a step of `shift` in `dt` seconds.
export function updateVelocity(
  previous: Vec2 | null,
  shift: Vec2,
  dt: number,
): Vec2 {
  const t = Math.max(dt, MIN_VELOCITY_DT);
  const next = { x: shift.x / t, z: shift.z / t };
  if (!previous) {
    return next;
  }
  return {
    x: previous.x + (next.x - previous.x) * VELOCITY_BLEND,
    z: previous.z + (next.z - previous.z) * VELOCITY_BLEND,
  };
}

export type Glide = { velocity: Vec2; elapsed: number };

// Glide after a release, or null if the pointer rested or did not move.
export function startGlide(
  velocity: Vec2 | null,
  restTime: number,
): Glide | null {
  if (!velocity || restTime > GLIDE_REST_TIME) {
    return null;
  }
  return { velocity, elapsed: 0 };
}

// One frame of the glide: the movement and the glide that goes on (null at the end). The
// velocity decays exponentially and the movement is its integral, so it does not depend on the
// frame rate.
export function stepGlide(
  glide: Glide,
  dt: number,
): { move: Vec2; glide: Glide | null } {
  const step = Math.min(dt, GLIDE_DURATION - glide.elapsed);
  const decay = Math.exp(-step / GLIDE_TAU);
  const factor = GLIDE_TAU * (1 - decay);
  const move = {
    x: glide.velocity.x * factor,
    z: glide.velocity.z * factor,
  };
  const elapsed = glide.elapsed + step;
  if (elapsed >= GLIDE_DURATION) {
    return { move, glide: null };
  }
  return {
    move,
    glide: {
      velocity: { x: glide.velocity.x * decay, z: glide.velocity.z * decay },
      elapsed,
    },
  };
}
