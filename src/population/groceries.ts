import type { HexCoordinates } from "../engine/board";
import type { BuildingType } from "../engine/gameDefinitions";
import { getReachDistance, WALK_REACH, type Shape } from "./reach";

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
    const distance = getReachDistance(home, center, source);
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
  sources: Omit<FoodSource, "type">[],
  reach = WALK_REACH,
): boolean {
  return (
    home !== undefined &&
    sources.some(
      (source) => getReachDistance(home, source.center, source) <= reach,
    )
  );
}
