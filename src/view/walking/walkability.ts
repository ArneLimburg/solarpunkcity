import {
  getBoardVersion,
  getBuilding,
  getBuiltTiles,
  getFootprint,
  isOnBoard,
  type HexCoordinates,
} from "../../engine/board";
import { BuildingTypes } from "../../engine/gameDefinitions";
import { DIRECTIONS } from "../../engine/hexGeometry";

// Where settlers may walk (pure, no React and no Babylon).

export const SETTLEMENT_BELT = 3; // hex distance to the nearest built tile

export { DIRECTIONS };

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

// Excursion spots: about every eighth tile, chosen by a fixed hash of its
// coordinates, so a tile never changes between spot and no spot.
export function isExcursionSpot(coords: HexCoordinates): boolean {
  let h =
    Math.imul(coords.q | 0, 374761393) ^ Math.imul(coords.r | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) % 8 === 0;
}

// the excursion spots of the settlement area (strolls, the way back from hikes)
export function getUsableSpots(): HexCoordinates[] {
  return getUsableTiles().filter(isExcursionSpot);
}

// the excursion spots of the hike area
export function getHikeSpots(): HexCoordinates[] {
  return getHikeTiles().filter(isExcursionSpot);
}

export function isSame(a: HexCoordinates, b: HexCoordinates): boolean {
  return a.q === b.q && a.r === b.r;
}
