import {
  getBuilding,
  getPlacedBuilding,
  type HexCoordinates,
  type PlacedBuilding,
} from "./board";
import { cutStands, getMatureStands } from "./forestStands";
import { hexDistance } from "./hexGeometry";

// how far a woodcutter reaches, in hexes from its center
export const HARVEST_RADIUS = 3;
// wood per week and worker, per eligible tile and at most per woodcutter
export const WOOD_PER_WORKER = 2;
export const WOOD_PER_TILE = 0.5;
export const MAX_WOOD = 4;
// the settlers' camp gathers wood with spare labor
export const CAMP_WOOD_WORKERS = 1;
export const CAMP_MAX_WOOD = 1;

// the yard of a woodcutter or a camp holds this much wood until it is ordered
export const YARD_CAPACITY = 10;

export function hasYard({ building }: PlacedBuilding): boolean {
  return building.type === "Woodcutter" || building.type === "SettlersCamp";
}

// the free space of a yard
export function getFreeYard(placed: PlacedBuilding): number {
  return Math.max(0, YARD_CAPACITY - (placed.yard ?? 0));
}

const key = ({ q, r }: HexCoordinates) => `${q},${r}`;

// the forest tiles each woodcutter harvests: forest tiles within reach, never
// its own tile; a tile in reach of several woodcutters belongs to the nearest
// one, the older one (placement order) on a tie; the result is in placement
// order
export function assignHarvestTiles(
  woodcutters: PlacedBuilding[],
): Map<PlacedBuilding, HexCoordinates[]> {
  const owners = new Map<
    string,
    { woodcutter: PlacedBuilding; distance: number; tile: HexCoordinates }
  >();
  const ordered = [...woodcutters].sort((a, b) => a.sequence - b.sequence);
  for (const woodcutter of ordered) {
    const { q, r } = woodcutter.center;
    for (let dq = -HARVEST_RADIUS; dq <= HARVEST_RADIUS; dq++) {
      for (let dr = -HARVEST_RADIUS; dr <= HARVEST_RADIUS; dr++) {
        const tile = { q: q + dq, r: r + dr };
        const distance = hexDistance(tile, woodcutter.center);
        if (
          distance === 0 ||
          distance > HARVEST_RADIUS ||
          getBuilding(tile)?.type !== "Forest"
        ) {
          continue;
        }
        const owner = owners.get(key(tile));
        if (!owner || distance < owner.distance) {
          owners.set(key(tile), { woodcutter, distance, tile });
        }
      }
    }
  }
  const assigned = new Map<PlacedBuilding, HexCoordinates[]>(
    ordered.map((woodcutter) => [woodcutter, []]),
  );
  for (const { woodcutter, tile } of owners.values()) {
    assigned.get(woodcutter)!.push(tile);
  }
  return assigned;
}

// the mature stands of the given forest tiles in a week
export function countMatureStands(
  tiles: HexCoordinates[],
  week: number,
): number {
  return tiles.reduce(
    (sum, tile) => sum + getMatureStands(getPlacedBuilding(tile)!, week),
    0,
  );
}

// cuts `count` mature stands of the tiles in `week`: nearest tiles to the
// center first, ties in the order of q, then r
export function cutNearestStands(
  center: HexCoordinates,
  tiles: HexCoordinates[],
  count: number,
  week: number,
) {
  const ordered = [...tiles].sort(
    (a, b) =>
      hexDistance(a, center) - hexDistance(b, center) || a.q - b.q || a.r - b.r,
  );
  let left = count;
  for (const tile of ordered) {
    left -= cutStands(getPlacedBuilding(tile)!, week, left);
  }
}

// what holds a woodcutter's harvest below its maximum
export type WoodLimit = "workers" | "forest-area" | "mature-stands" | "storage";

// names the factor that limits the harvest, the first one on a tie; undefined
// when the woodcutter reaches its maximum
export function getWoodLimit(
  tiles: number,
  freeWorkers: number,
  freeCapacity: number,
  matureStands: number,
  efficiency = 1,
): WoodLimit | undefined {
  const candidates: [WoodLimit, number][] = [
    ["workers", WOOD_PER_WORKER * freeWorkers * efficiency],
    ["forest-area", WOOD_PER_TILE * tiles * efficiency],
    ["mature-stands", matureStands],
    ["storage", freeCapacity],
  ];
  let limit: [WoodLimit, number] = candidates[0];
  for (const candidate of candidates) {
    if (candidate[1] < limit[1]) {
      limit = candidate;
    }
  }
  return limit[1] < MAX_WOOD * efficiency - 1e-9 ? limit[0] : undefined;
}

// the wood a woodcutter harvests in a week; the work efficiency scales the
// harvest, the free capacity caps it
export function getWoodOutput(
  tiles: number,
  freeWorkers: number,
  freeCapacity: number,
  efficiency = 1,
): number {
  return Math.max(
    0,
    Math.min(
      efficiency *
        Math.min(
          MAX_WOOD,
          WOOD_PER_WORKER * freeWorkers,
          WOOD_PER_TILE * tiles,
        ),
      freeCapacity,
    ),
  );
}
