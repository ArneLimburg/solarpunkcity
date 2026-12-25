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

// the penalty of a home with the given tiles: only the nearest turbine counts,
// measured from the tile of the home closest to it; 0 without a turbine
export function getNoisePenalty(
  homeTiles: HexCoordinates[],
  turbines: HexCoordinates[],
): number {
  let nearest = Infinity;
  for (const turbine of turbines) {
    for (const tile of homeTiles) {
      nearest = Math.min(nearest, hexDistance(tile, turbine));
    }
  }
  return getNoisePenaltyAtDistance(nearest);
}
