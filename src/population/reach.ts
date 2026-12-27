import { getBuilding, type HexCoordinates } from "../engine/board";
import { getNodeById } from "../engine/edgeNetwork";
import {
  ENDS,
  getBoundaryDistances,
  getStepDistance,
  type Shape,
} from "../engine/stepDistance";

// The reach of a resident (pure, no React and no Babylon): how far a home
// reaches over the edge network, measured in steps (edge lengths).

export type { Shape };

export const WALK_REACH = 8; // steps a resident reaches on foot
export const BIKE_REACH = 16; // steps a resident with bike reach reaches

const MAX_SEARCH = BIKE_REACH - ENDS;

function getHomeDistances(home: HexCoordinates): Map<number, number> {
  return getBoundaryDistances(home, MAX_SEARCH);
}

// the network distance in steps from a home to the footprint around `center`
// (a single tile if the shape is omitted): the shortest route between the
// outer boundaries plus 2; Infinity if it is longer than BIKE_REACH or there
// is none
export function getReachDistance(
  home: HexCoordinates,
  center: HexCoordinates,
  shape: Shape = {},
): number {
  return getStepDistance(home, center, shape, MAX_SEARCH);
}

// the network distance in steps from a home to its nearest forest tile
export function getForestDistance(home: HexCoordinates): number {
  // the distances come in the order of the search, nearest corner first
  for (const [id, distance] of getHomeDistances(home)) {
    if (
      getNodeById(id).tiles.some((tile) => getBuilding(tile)?.type === "Forest")
    ) {
      return distance + ENDS;
    }
  }
  return Infinity;
}
