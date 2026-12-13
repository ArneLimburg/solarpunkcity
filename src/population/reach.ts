import {
  getBuilding,
  getFootprint,
  getFootprintRadius,
  getPlacedBuilding,
  type HexCoordinates,
} from "../engine/board";
import {
  getBoundaryCorners,
  getNetworkDistanceIds,
  getNetworkVersion,
  getNodeById,
  getNodeId,
} from "../engine/edgeNetwork";
import { tileKey } from "../engine/hexGeometry";

// The reach of a resident (pure, no React and no Babylon): how far a home
// reaches over the edge network, measured in steps (edge lengths).

export const WALK_REACH = 8; // steps a resident reaches on foot
export const BIKE_REACH = 16; // steps a resident with bike reach reaches

// center -> corner at both ends of a route
const ENDS = 2;
const MAX_SEARCH = BIKE_REACH - ENDS;

// the distances from the boundary of a home, per home center; valid for one
// version of the network
let cacheVersion = "";
let cache = new Map<string, Map<number, number>>();

function getHomeDistances(home: HexCoordinates): Map<number, number> {
  const version = getNetworkVersion();
  if (version !== cacheVersion) {
    cacheVersion = version;
    cache = new Map();
  }
  const key = tileKey(home);
  let distances = cache.get(key);
  if (!distances) {
    const radius = getFootprintRadius(getPlacedBuilding(home)!.building.size);
    distances = getNetworkDistanceIds(getFootprint(home, radius), MAX_SEARCH);
    cache.set(key, distances);
  }
  return distances;
}

// the ids of the boundary corners of a footprint (pure geometry, so the cache
// never goes stale)
const boundaryIds = new Map<string, number[]>();

function getBoundaryIds(center: HexCoordinates, radius: number): number[] {
  const key = `${tileKey(center)}/${radius}`;
  let ids = boundaryIds.get(key);
  if (!ids) {
    ids = getBoundaryCorners(getFootprint(center, radius)).map(getNodeId);
    boundaryIds.set(key, ids);
  }
  return ids;
}

// the network distance in steps from a home to the footprint around `center`
// (radius 0 for a single tile): the shortest route between the outer
// boundaries plus 2; Infinity if it is longer than BIKE_REACH or there is none
export function getReachDistance(
  home: HexCoordinates,
  center: HexCoordinates,
  radius = 0,
): number {
  const distances = getHomeDistances(home);
  let nearest = Infinity;
  for (const id of getBoundaryIds(center, radius)) {
    nearest = Math.min(nearest, distances.get(id) ?? Infinity);
  }
  return nearest + ENDS;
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
