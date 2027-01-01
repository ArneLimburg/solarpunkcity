import {
  getBoardVersion,
  getConstructionSites,
  getPlacedBuilding,
  getPlacedFootprint,
  getPlacedBuildings,
  type HexCoordinates,
  type PlacedBuilding,
} from "./board";
import { BuildingTypes } from "./gameDefinitions";
import { DIRECTIONS, hexDistance } from "./hexGeometry";

// two finished pylons up to this hex distance apart are connected, whatever
// lies between them
export const PYLON_REACH = 5;

// two finished offshore turbines up to this hex distance apart are connected by
// a sea cable
export const SEA_CABLE_REACH = 5;
// a finished offshore turbine and a finished pylon up to this hex distance
// apart are connected; the longer reach crosses the beach (5 to 8 tiles wide)
export const SEA_CABLE_LAND_REACH = 10;

// joins every building of `from` with the buildings of `to` within `reach` (hex
// distance); the buildings of `to` are sorted into cells of `reach` tiles, so
// only the 3 x 3 cells around a building are compared, not every pair
function joinWithin(
  from: PlacedBuilding[],
  to: PlacedBuilding[],
  reach: number,
  join: (a: PlacedBuilding, b: PlacedBuilding) => void,
) {
  const cells = new Map<string, PlacedBuilding[]>();
  const cellOf = (tile: HexCoordinates) => [
    Math.floor(tile.q / reach),
    Math.floor(tile.r / reach),
  ];
  for (const placed of to) {
    const key = cellOf(placed.center).join(",");
    const cell = cells.get(key);
    if (cell) {
      cell.push(placed);
    } else {
      cells.set(key, [placed]);
    }
  }
  for (const placed of from) {
    const [cq, cr] = cellOf(placed.center);
    for (let q = cq - 1; q <= cq + 1; q++) {
      for (let r = cr - 1; r <= cr + 1; r++) {
        for (const other of cells.get(`${q},${r}`) ?? []) {
          if (hexDistance(placed.center, other.center) <= reach) {
            join(placed, other);
          }
        }
      }
    }
  }
}

// a finished building conducts on all tiles of its footprint (bridges, the
// camp and pylons too); forest, cleared land and river are no buildings, and
// construction sites are not finished
export function conducts(placed: PlacedBuilding): boolean {
  const { category } = BuildingTypes[placed.building.type];
  return (
    category !== "FOREST" && category !== "CLEARED" && category !== "WATER"
  );
}

export type PowerNetworks = {
  // the networks, each a set of finished buildings
  networks: PlacedBuilding[][];
  // the network of each finished conducting building
  networkOf: Map<PlacedBuilding, PlacedBuilding[]>;
};

let cache: { version: number; networks: PowerNetworks } | undefined;
let previewCache: { version: number; networks: PowerNetworks } | undefined;

// with sites, the construction sites of pylons count as finished pylons
function build(withSites: boolean): PowerNetworks {
  const buildings = [
    ...getPlacedBuildings(),
    ...(withSites
      ? getConstructionSites().filter(
          ({ building }) => building.type === "Pylon",
        )
      : []),
  ].filter(conducts);
  const parent = new Map(buildings.map((placed) => [placed, placed]));
  const find = (placed: PlacedBuilding): PlacedBuilding => {
    let root = placed;
    while (parent.get(root) !== root) root = parent.get(root)!;
    parent.set(placed, root);
    return root;
  };
  const join = (a: PlacedBuilding, b: PlacedBuilding) => {
    parent.set(find(a), find(b));
  };
  // buildings with neighboring tiles
  for (const placed of buildings) {
    // a ground-floor facility is part of the network of its host
    if (placed.facilityOf) {
      join(placed, placed.facilityOf);
    }
    for (const tile of getPlacedFootprint(placed)) {
      for (const { q, r } of DIRECTIONS) {
        const neighbor = getPlacedBuilding({ q: tile.q + q, r: tile.r + r });
        if (neighbor && parent.has(neighbor)) join(placed, neighbor);
      }
    }
  }
  // pylons within reach of each other
  const pylons = buildings.filter(({ building }) => building.type === "Pylon");
  for (const [i, a] of pylons.entries()) {
    for (const b of pylons.slice(i + 1)) {
      if (hexDistance(a.center, b.center) <= PYLON_REACH) join(a, b);
    }
  }
  // sea cables: finished offshore turbines among each other and with pylons
  const turbines = buildings.filter(
    ({ building }) => building.type === "OffshoreWindTurbine",
  );
  joinWithin(turbines, turbines, SEA_CABLE_REACH, join);
  joinWithin(turbines, pylons, SEA_CABLE_LAND_REACH, join);
  const groups = new Map<PlacedBuilding, PlacedBuilding[]>();
  for (const placed of buildings) {
    const root = find(placed);
    groups.set(root, [...(groups.get(root) ?? []), placed]);
  }
  const networks = [...groups.values()];
  const networkOf = new Map<PlacedBuilding, PlacedBuilding[]>();
  for (const network of networks) {
    for (const placed of network) networkOf.set(placed, network);
  }
  return { networks, networkOf };
}

// the power networks of the finished buildings, cached per board version;
// a building without neighbors is a network of its own
export function getPowerNetworks(): PowerNetworks {
  const version = getBoardVersion();
  if (cache?.version !== version) {
    cache = { version, networks: build(false) };
  }
  return cache.networks;
}

// the networks as the build preview shows them: like getPowerNetworks, but the
// construction sites of pylons count too, so that a line can be planned in one go
export function getPreviewNetworks(): PowerNetworks {
  const version = getBoardVersion();
  if (previewCache?.version !== version) {
    previewCache = { version, networks: build(true) };
  }
  return previewCache.networks;
}

// the network that a tile belongs to; undefined for tiles without a finished
// conducting building
export function getPowerNetwork(
  tile: HexCoordinates,
): PlacedBuilding[] | undefined {
  const placed = getPlacedBuilding(tile);
  return placed && getPowerNetworks().networkOf.get(placed);
}

// whether two tiles hold buildings of the same network
export function inSameNetwork(a: HexCoordinates, b: HexCoordinates): boolean {
  const network = getPowerNetwork(a);
  return network !== undefined && network === getPowerNetwork(b);
}
