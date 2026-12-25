import type { HexCoordinates } from "../engine/board";
import { hexDistance } from "../engine/hexGeometry";

// Noise of large wind turbines (pure): residents near a finished turbine lose
// satisfaction points, by the distance of the nearest turbine.

// distance (inclusive) up to which a turbine disturbs, and its points
export const NOISE_NEAR_DISTANCE = 2;
export const NOISE_FAR_DISTANCE = 4;
export const NOISE_NEAR_PENALTY = 20;
export const NOISE_FAR_PENALTY = 10;

// the penalty in points for the hex distance to the nearest turbine
export function getNoisePenaltyAtDistance(distance: number): number {
  if (distance <= NOISE_NEAR_DISTANCE) {
    return NOISE_NEAR_PENALTY;
  }
  return distance <= NOISE_FAR_DISTANCE ? NOISE_FAR_PENALTY : 0;
}

// points per worker at the hex distance to the nearest turbine: half the
// penalty of living there
export const WORK_NOISE_NEAR_PENALTY = 10;
export const WORK_NOISE_FAR_PENALTY = 5;

export function getWorkNoiseAtDistance(distance: number): number {
  if (distance <= NOISE_NEAR_DISTANCE) {
    return WORK_NOISE_NEAR_PENALTY;
  }
  return distance <= NOISE_FAR_DISTANCE ? WORK_NOISE_FAR_PENALTY : 0;
}

function getNearestDistance(
  tiles: HexCoordinates[],
  turbines: HexCoordinates[],
): number {
  let nearest = Infinity;
  for (const turbine of turbines) {
    for (const tile of tiles) {
      nearest = Math.min(nearest, hexDistance(tile, turbine));
    }
  }
  return nearest;
}

// the penalty per worker of a workplace with the given tiles (the tile closest
// to the nearest turbine counts); 0 without a turbine
export function getWorkNoisePenalty(
  tiles: HexCoordinates[],
  turbines: HexCoordinates[],
): number {
  return getWorkNoiseAtDistance(getNearestDistance(tiles, turbines));
}

// the workers near a turbine and the sum of their points (workers × penalty)
// over the staffed workplaces of the last week
export function getWorkNoise(
  slots: { tiles: HexCoordinates[]; workers: number }[],
  turbines: HexCoordinates[],
): { workers: number; points: number } {
  let workers = 0;
  let points = 0;
  for (const slot of slots) {
    const penalty = getWorkNoisePenalty(slot.tiles, turbines);
    if (penalty > 0 && slot.workers > 0) {
      workers += slot.workers;
      points += slot.workers * penalty;
    }
  }
  return { workers, points };
}

// the penalty of a home with the given tiles: only the nearest turbine counts,
// measured from the tile of the home closest to it; 0 without a turbine
export function getNoisePenalty(
  homeTiles: HexCoordinates[],
  turbines: HexCoordinates[],
): number {
  return getNoisePenaltyAtDistance(getNearestDistance(homeTiles, turbines));
}
