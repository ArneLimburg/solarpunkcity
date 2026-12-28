import {
  getBuildingFootprint,
  getPlacedBuilding,
  type HexCoordinates,
  type Orientation,
} from "./board";
import {
  getBoundaryCorners,
  getNetworkDistanceIds,
  getNetworkVersion,
  getNodeId,
  getWayTiles,
} from "./edgeNetwork";
import { tileKey } from "./hexGeometry";

// The distance between two buildings over the edge network (pure), measured
// in steps (edge lengths). Shared by the reach of residents (`population/
// reach.ts`, bounded) and the transport of goods (`transport.ts`, unbounded).

// center -> corner at both ends of a route
export const ENDS = 2;

// the distances from the boundary of a building, per center and search limit;
// valid for one version of the network
let cacheVersion = "";
let cache = new Map<number, Map<string, Map<number, number>>>();

// the distances (by node id, nearest corner first) from the boundary of the
// building at `home`, searched up to `maxSearch` edges
export function getBoundaryDistances(
  home: HexCoordinates,
  maxSearch: number,
): Map<number, number> {
  const version = getNetworkVersion();
  if (version !== cacheVersion) {
    cacheVersion = version;
    cache = new Map();
  }
  let perHome = cache.get(maxSearch);
  if (!perHome) {
    perHome = new Map();
    cache.set(maxSearch, perHome);
  }
  const key = tileKey(home);
  let distances = perHome.get(key);
  if (!distances) {
    const { building, orientation } = getPlacedBuilding(home)!;
    distances = getNetworkDistanceIds(
      getWayTiles(getBuildingFootprint(building.size, home, orientation)),
      maxSearch,
    );
    perHome.set(key, distances);
  }
  return distances;
}

// the footprint of a target: its size (1 if omitted) and, for size 3, the
// orientation of the triangle
export type Shape = { size?: number; orientation?: Orientation };

// the ids of the boundary corners of a footprint (pure geometry, so the cache
// never goes stale)
const boundaryIds = new Map<string, number[]>();

function getBoundaryIds(
  center: HexCoordinates,
  { size = 1, orientation }: Shape,
): number[] {
  const key = `${tileKey(center)}/${size}/${orientation}`;
  let ids = boundaryIds.get(key);
  if (!ids) {
    ids = getBoundaryCorners(
      getWayTiles(getBuildingFootprint(size, center, orientation)),
    ).map(getNodeId);
    boundaryIds.set(key, ids);
  }
  return ids;
}

// the network distance in steps from the building at `home` to the footprint
// around `center` (a single tile if the shape is empty): the shortest route between
// the outer boundaries plus 2; Infinity if it is longer than `maxSearch` + 2
// or there is none
export function getStepDistance(
  home: HexCoordinates,
  center: HexCoordinates,
  shape: Shape,
  maxSearch: number,
): number {
  const distances = getBoundaryDistances(home, maxSearch);
  let nearest = Infinity;
  for (const id of getBoundaryIds(center, shape)) {
    nearest = Math.min(nearest, distances.get(id) ?? Infinity);
  }
  return nearest + ENDS;
}
