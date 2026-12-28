import { GRID_RADIUS, type BoardBounds } from "../../engine/board";
import { MOUNTAIN_ROWS } from "../../engine/areas";
import { HEX_SIZE, TILE_TOP } from "../../engine/hexGeometry";
import { SEA_OUTER_DISTANCE } from "../../engine/sea";

type Point = { x: number; y: number; z: number };

// Keeps the camera target on the ground. It may move over the sea up to its outer end and over
// the mountain rows up to the last one; the sides are limited by the current board (its four
// slanted edges as in isOnBoard, in scene coordinates: q = x/√3 - z/3 and
// s = -x/√3 - z/3 for HEX_SIZE 1), beyond the edge rows by the width of the edge row.
export function clampCameraTarget(target: Point, bounds: BoardBounds): Point {
  const maxZ = GRID_RADIUS * 1.5 * HEX_SIZE;
  const minZ = -(GRID_RADIUS + MOUNTAIN_ROWS) * 1.5 * HEX_SIZE;
  const z = Math.min(Math.max(target.z, minZ), SEA_OUTER_DISTANCE);
  const boardZ = Math.min(Math.max(z, -maxZ), maxZ);
  const unit = Math.sqrt(3) * HEX_SIZE;
  const lo = Math.max(
    unit * (bounds.qMin + boardZ / (3 * HEX_SIZE)),
    unit * (-bounds.sMax - boardZ / (3 * HEX_SIZE)),
  );
  const hi = Math.min(
    unit * (bounds.qMax + boardZ / (3 * HEX_SIZE)),
    unit * (-bounds.sMin - boardZ / (3 * HEX_SIZE)),
  );
  const x = Math.min(Math.max(target.x, lo), Math.max(lo, hi));
  return { x, y: TILE_TOP, z };
}

// upper limit of the camera beta (angle from straight up), see maxCameraBeta
export const MAX_CAMERA_BETA = 1.5;
// minimum height of the camera above its target (the tile tops)
export const MIN_CAMERA_HEIGHT = 0.5;

// Largest beta at which the camera is still MIN_CAMERA_HEIGHT above its target.
export function maxCameraBeta(radius: number): number {
  return Math.min(MAX_CAMERA_BETA, Math.acos(MIN_CAMERA_HEIGHT / radius));
}
