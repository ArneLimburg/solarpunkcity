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

// Rail reach: a resident with a seat in a train has `RAIL_FLAG` added to their
// reach (so the reach is still a number). Places within the base reach (on foot
// or by bike) always come first; a place that is only in rail reach counts as
// `RAIL_OFFSET` plus the way over the rails, so it comes after all of them.
export const RAIL_FLAG = 200;
export const RAIL_OFFSET = 100;

export function withRail(reach: number): number {
  return reach + RAIL_FLAG;
}

export function hasRail(reach: number): boolean {
  return reach >= RAIL_FLAG;
}

// the reach on foot or by bike, without the rail flag
export function getBaseReach(reach: number): number {
  return hasRail(reach) ? reach - RAIL_FLAG : reach;
}

// the total way over the rails from a home to a site (set by `railReach.ts`'s
// user, the population tick); Infinity if there is none
type RailWay = (
  home: HexCoordinates,
  center: HexCoordinates,
  shape: Shape,
) => number;
let railWay: RailWay = () => Infinity;

export function setRailWay(way: RailWay) {
  railWay = way;
}

// the distance to compare with `reach`: the network distance if it is within
// the base reach, for a resident with a seat else RAIL_OFFSET plus the way over
// the rails, otherwise (and without a seat) the network distance itself
export function getAccessDistance(
  home: HexCoordinates,
  center: HexCoordinates,
  shape: Shape,
  reach: number,
): number {
  const distance = getReachDistance(home, center, shape);
  if (!hasRail(reach) || distance <= getBaseReach(reach)) {
    return distance;
  }
  const way = railWay(home, center, shape);
  return way === Infinity ? Infinity : RAIL_OFFSET + way;
}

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
