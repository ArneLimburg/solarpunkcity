import type { HexCoordinates } from "./board";
import type { BuildingType } from "./gameDefinitions";
import { isInNeighborhood } from "./leisure";

// Local food access (pure, no React and no Babylon): a resident is supplied
// when a finished food source is within the neighborhood of their home.

// the building types that supply their neighborhood with food
export const FOOD_SOURCE_TYPES: BuildingType[] = [
  "Supermarket",
  "OrganicHomestead",
  "Farm",
];

export function isFoodSource(type: BuildingType): boolean {
  return FOOD_SOURCE_TYPES.includes(type);
}

// whether the center of a food source is within the neighborhood of the home;
// false for a resident without a home
export function hasFoodSource(
  home: HexCoordinates | undefined,
  sources: HexCoordinates[],
): boolean {
  return sources.some((center) => isInNeighborhood(home, center));
}
