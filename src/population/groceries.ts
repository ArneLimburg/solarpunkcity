import type { HexCoordinates } from "../engine/board";
import type { BuildingType } from "../engine/gameDefinitions";
import { getAccessDistance, WALK_REACH, type Shape } from "./reach";

// Local food access (pure, no React and no Babylon): a resident is supplied
// when a finished food source is within their reach (steps over the edge
// network) of their home.

// the building types that supply their neighborhood with food
export const FOOD_SOURCE_TYPES: BuildingType[] = [
  "Supermarket",
  "OrganicHomestead",
  "Farm",
];

export function isFoodSource(type: BuildingType): boolean {
  return FOOD_SOURCE_TYPES.includes(type);
}

// a finished food source; the sources are given in the order they were placed
export type FoodSource = Shape & {
  type: BuildingType;
  center: HexCoordinates;
};

// the nearest food source within the reach of the home, its distance in steps;
// ties go to the source that comes first
export function getNearestFoodSource(
  home: HexCoordinates,
  sources: FoodSource[],
  reach = WALK_REACH,
): { type: BuildingType; distance: number } | undefined {
  let nearest: { type: BuildingType; distance: number } | undefined;
  for (const source of sources) {
    const { type, center } = source;
    const distance = getAccessDistance(home, center, source, reach);
    if (distance <= reach && (!nearest || distance < nearest.distance)) {
      nearest = { type, distance };
    }
  }
  return nearest;
}

// a supermarket serves at most this many customers and needs one worker per
// CUSTOMERS_PER_WORKER of them (rounded up)
export const SUPERMARKET_CUSTOMERS = 1500;
export const CUSTOMERS_PER_WORKER = 100;

// the workers a supermarket with the given customers needs, at most `max`
export function getSupermarketWorkersNeeded(
  customers: number,
  max: number,
): number {
  return Math.min(max, Math.ceil(customers / CUSTOMERS_PER_WORKER));
}

// the customers a supermarket with the given workers serves: the first
// assigned ones
export function getServedCustomers(
  customers: number[],
  workers: number,
): number[] {
  return customers.slice(0, workers * CUSTOMERS_PER_WORKER);
}

// A resident who is a customer and the supermarkets within their reach, the
// nearest first (ties: the older one first).
export type Customer<S> = { id: number; options: S[] };

// Assigns the customers (oldest resident first) to the nearest supermarket
// that has room; whoever finds none tries the next nearest. Returns the
// customers of each supermarket in the order they were assigned.
export function assignCustomers<S>(
  customers: Customer<S>[],
  supermarkets: S[],
  limit: number | ((site: S) => number) = SUPERMARKET_CUSTOMERS,
): Map<S, number[]> {
  const assigned = new Map<S, number[]>(supermarkets.map((s) => [s, []]));
  const limitOf = typeof limit === "function" ? limit : () => limit;
  for (const { id, options } of customers) {
    const target = options.find(
      (option) => assigned.get(option)!.length < limitOf(option),
    );
    if (target) {
      assigned.get(target)!.push(id);
    }
  }
  return assigned;
}

// whether a food source is within the reach of the home (WALK_REACH unless
// the resident has bike reach); false for a resident without a home
export function hasFoodSource(
  home: HexCoordinates | undefined,
  sources: Omit<FoodSource, "type">[],
  reach = WALK_REACH,
): boolean {
  return (
    home !== undefined &&
    sources.some(
      (source) =>
        getAccessDistance(home, source.center, source, reach) <= reach,
    )
  );
}
