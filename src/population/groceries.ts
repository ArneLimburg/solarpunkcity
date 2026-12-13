import type { HexCoordinates } from "../engine/board";
import type { BuildingType } from "../engine/gameDefinitions";
import { getReachDistance, WALK_REACH } from "./reach";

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
export type FoodSource = {
  type: BuildingType;
  center: HexCoordinates;
  radius?: number; // footprint radius around the center, 0 if omitted
};

// the nearest food source within the reach of the home, its distance in steps;
// ties go to the source that comes first
export function getNearestFoodSource(
  home: HexCoordinates,
  sources: FoodSource[],
  reach = WALK_REACH,
): { type: BuildingType; distance: number } | undefined {
  let nearest: { type: BuildingType; distance: number } | undefined;
  for (const { type, center, radius } of sources) {
    const distance = getReachDistance(home, center, radius);
    if (distance <= reach && (!nearest || distance < nearest.distance)) {
      nearest = { type, distance };
    }
  }
  return nearest;
}

// whether a food source is within the reach of the home (WALK_REACH unless
// the resident has bike reach); false for a resident without a home
export function hasFoodSource(
  home: HexCoordinates | undefined,
  sources: Pick<FoodSource, "center" | "radius">[],
  reach = WALK_REACH,
): boolean {
  return (
    home !== undefined &&
    sources.some(
      ({ center, radius }) => getReachDistance(home, center, radius) <= reach,
    )
  );
}
