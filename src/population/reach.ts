import { getBuilding, type HexCoordinates } from "../engine/board";
import { getNetworkVersion, getNodeById } from "../engine/edgeNetwork";
import { hexDistance, tileKey } from "../engine/hexGeometry";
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
const FOOTPRINT_MARGIN = 6; // two footprints of up to radius 3 (19 tiles: 2)

// the distances from every home to the sites asked for, kept from week to
// week and dropped when the board or the network changes
let cacheVersion = "";
let cache = new Map<string, Map<string, number>>();
let forestCache = new Map<string, number>();
let computations = 0;

function syncCache() {
  const version = getNetworkVersion();
  if (version !== cacheVersion) {
    cacheVersion = version;
    cache = new Map();
    forestCache = new Map();
  }
}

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
  // a route of n tiles takes more than n steps; a site farther than this
  // (plus the radius of the largest footprint on both sides) is not looked at
  if (hexDistance(home, center) > BIKE_REACH + FOOTPRINT_MARGIN) {
    return Infinity;
  }
  syncCache();
  let perHome = cache.get(tileKey(home));
  if (!perHome) {
    perHome = new Map();
    cache.set(tileKey(home), perHome);
  }
  const key = `${tileKey(center)}/${shape.size ?? 1}/${shape.orientation}`;
  let distance = perHome.get(key);
  if (distance === undefined) {
    distance = getStepDistance(home, center, shape, MAX_SEARCH);
    computations++;
    perHome.set(key, distance);
  }
  return distance;
}

// how many distances were computed (not answered from the list of the home)
export function getDistanceComputations(): number {
  return computations;
}

// the network distance in steps from a home to its nearest forest tile
export function getForestDistance(home: HexCoordinates): number {
  syncCache();
  const key = tileKey(home);
  const known = forestCache.get(key);
  if (known !== undefined) {
    return known;
  }
  let found = Infinity;
  // the distances come in the order of the search, nearest corner first
  for (const [id, distance] of getHomeDistances(home)) {
    if (
      getNodeById(id).tiles.some((tile) => getBuilding(tile)?.type === "Forest")
    ) {
      found = distance + ENDS;
      break;
    }
  }
  forestCache.set(key, found);
  return found;
}
