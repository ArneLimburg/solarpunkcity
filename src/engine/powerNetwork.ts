import {
  getBoardVersion,
  getFootprint,
  getFootprintRadius,
  getPlacedBuilding,
  getPlacedBuildings,
  type HexCoordinates,
  type PlacedBuilding,
} from "./board";
import { BuildingTypes } from "./gameDefinitions";
import { DIRECTIONS, hexDistance } from "./hexGeometry";

// two finished pylons up to this hex distance apart are connected, whatever
// lies between them
export const PYLON_REACH = 5;

// a finished building conducts on all tiles of its footprint (bridges, the
// camp and pylons too); forest, cleared land and river are no buildings, and
// construction sites are not finished
function conducts(placed: PlacedBuilding): boolean {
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

function build(): PowerNetworks {
  const buildings = getPlacedBuildings().filter(conducts);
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
    const radius = getFootprintRadius(placed.building.size);
    for (const tile of getFootprint(placed.center, radius)) {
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
    cache = { version, networks: build() };
  }
  return cache.networks;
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
