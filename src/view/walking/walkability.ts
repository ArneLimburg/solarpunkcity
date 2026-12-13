import {
  getBoardVersion,
  getBuilding,
  getBuiltTiles,
  getFootprint,
  getFootprintRadius,
  getPlacedBuilding,
  isOnBoard,
  type HexCoordinates,
} from "../../engine/board";
import { BuildingTypes } from "../../engine/gameDefinitions";

// Where settlers may walk (pure, no React and no Babylon).

export const SETTLEMENT_BELT = 3; // hex distance to the nearest built tile

export const DIRECTIONS: readonly HexCoordinates[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

// A tile is walkable iff it is on the board and holds a building of the
// category FOREST. Camp, buildings, construction sites (and rivers) are not.
export function isWalkable(coords: HexCoordinates): boolean {
  return (
    isOnBoard(coords) &&
    BuildingTypes[getBuilding(coords)!.type].category === "FOREST"
  );
}

// The settlement area: the walkable tiles within SETTLEMENT_BELT tiles of a
// built tile (camp, building or construction site). Computed again only when
// the board changed.
let areaVersion = -1;
let areaTiles: HexCoordinates[] = [];
let areaKeys = new Set<string>();
let hikeTiles: HexCoordinates[] = [];
let hikeKeys = new Set<string>();
export const HIKE_MAX = 8; // hex distance to the nearest built tile

function updateArea() {
  const version = getBoardVersion();
  if (version === areaVersion) {
    return;
  }
  const near = new Map<string, HexCoordinates>();
  for (const built of getBuiltTiles()) {
    for (const tile of getFootprint(built, SETTLEMENT_BELT)) {
      near.set(`${tile.q},${tile.r}`, tile);
    }
  }
  areaTiles = [...near.values()].filter(isWalkable);
  areaKeys = new Set(areaTiles.map((tile) => `${tile.q},${tile.r}`));
  // the hike destinations: walkable tiles outside the area (so more than
  // SETTLEMENT_BELT tiles) within HIKE_MAX tiles of a built tile
  const far = new Map<string, HexCoordinates>();
  for (const built of getBuiltTiles()) {
    for (const tile of getFootprint(built, HIKE_MAX)) {
      const key = `${tile.q},${tile.r}`;
      if (!areaKeys.has(key) && isWalkable(tile)) {
        far.set(key, tile);
      }
    }
  }
  hikeTiles = [...far.values()];
  hikeKeys = new Set(far.keys());
  areaVersion = version;
}

// walkable and inside the settlement area
export function isUsable(coords: HexCoordinates): boolean {
  updateArea();
  return areaKeys.has(`${coords.q},${coords.r}`);
}

export function getUsableTiles(): HexCoordinates[] {
  updateArea();
  return [...areaTiles];
}

export function getHikeTiles(): HexCoordinates[] {
  updateArea();
  return [...hikeTiles];
}

export function isHikeTile(coords: HexCoordinates): boolean {
  updateArea();
  return hikeKeys.has(`${coords.q},${coords.r}`);
}

export function isSame(a: HexCoordinates, b: HexCoordinates): boolean {
  return a.q === b.q && a.r === b.r;
}

// The shortest route (as tiles, from `from` to the first tile of the
// destination) over walkable tiles. The destination and the building the
// settler starts in may be entered, but other buildings may not. Undefined if
// there is none.
export function findRoute(
  from: HexCoordinates,
  destination: HexCoordinates[],
): HexCoordinates[] | undefined {
  const key = (tile: HexCoordinates) => `${tile.q},${tile.r}`;
  const enterable = new Set(destination.map(key));
  const start = getPlacedBuilding(from)!;
  for (const tile of getFootprint(
    start.center,
    getFootprintRadius(start.building.size),
  )) {
    enterable.add(key(tile));
  }
  const parents = new Map<string, HexCoordinates | undefined>();
  parents.set(key(from), undefined);
  const queue = [from];
  const goals = new Set(destination.map(key));
  for (let head = 0; head < queue.length; head++) {
    const tile = queue[head];
    if (goals.has(key(tile))) {
      const route = [tile];
      for (let p = parents.get(key(tile)); p; p = parents.get(key(p))) {
        route.unshift(p);
      }
      return route;
    }
    for (const direction of DIRECTIONS) {
      const next = { q: tile.q + direction.q, r: tile.r + direction.r };
      if (
        !parents.has(key(next)) &&
        isOnBoard(next) &&
        (isWalkable(next) || enterable.has(key(next)))
      ) {
        parents.set(key(next), tile);
        queue.push(next);
      }
    }
  }
  return undefined;
}
