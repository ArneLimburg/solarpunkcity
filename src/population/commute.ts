import type { HexCoordinates } from "../engine/board";
import { ENDS, getStepDistance } from "../engine/stepDistance";
import {
  BIKE_REACH,
  getAccessDistance,
  getBaseReach,
  hasRail,
  RAIL_OFFSET,
} from "./reach";

// The way to work (pure): a worker whose workplace is beyond their reach loses
// satisfaction points. Output does not depend on the way.

export const COMMUTE_NEAR_PENALTY = 10; // up to twice the reach
export const COMMUTE_FAR_PENALTY = 20; // beyond that or without a way

// the search must see up to twice the bike reach
const MAX_SEARCH = 2 * BIKE_REACH - ENDS;

// the points lost for a network distance in steps (Infinity: no way) and the
// reach on foot or by bike
export function getCommutePenaltyAtDistance(
  distance: number,
  baseReach: number,
): number {
  if (distance <= baseReach) {
    return 0;
  }
  return distance <= 2 * baseReach ? COMMUTE_NEAR_PENALTY : COMMUTE_FAR_PENALTY;
}

// the points a worker with the given reach (see `reach.ts`, rail flag for a
// seat) loses for the way from the home to the workplace at `center`; none if
// the workplace is in rail reach with a seat
export function getCommutePenalty(
  home: HexCoordinates,
  center: HexCoordinates,
  reach: number,
): number {
  const base = getBaseReach(reach);
  const distance = getStepDistance(home, center, {}, MAX_SEARCH);
  if (distance > base && hasRail(reach)) {
    const access = getAccessDistance(home, center, {}, reach);
    if (access >= RAIL_OFFSET && access < Infinity) {
      return 0;
    }
  }
  return getCommutePenaltyAtDistance(distance, base);
}

// the workers who lose points and the sum of their points
export function sumCommutePenalties(penalties: Iterable<number>): {
  workers: number;
  points: number;
} {
  let workers = 0;
  let points = 0;
  for (const penalty of penalties) {
    if (penalty > 0) {
      workers++;
      points += penalty;
    }
  }
  return { workers, points };
}
