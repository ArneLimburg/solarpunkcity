import type { HexCoordinates } from "../engine/board";
import type { BuildingType } from "../engine/gameDefinitions";
import { hexDistance } from "../engine/hexGeometry";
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

// a finished food source; the sources are given in the order they were placed
export type FoodSource = { type: BuildingType; center: HexCoordinates };

// the nearest food source within the reach of the home; ties go to the
// source that comes first
export function getNearestFoodSource(
  home: HexCoordinates,
  sources: FoodSource[],
  reach?: number,
): { type: BuildingType; distance: number } | undefined {
  let nearest: { type: BuildingType; distance: number } | undefined;
  for (const { type, center } of sources) {
    const distance = hexDistance(home, center);
    if (
      isInNeighborhood(home, center, reach) &&
      (!nearest || distance < nearest.distance)
    ) {
      nearest = { type, distance };
    }
  }
  return nearest;
}

// whether the center of a food source is within the reach of the home (the
// neighborhood unless the resident has bike reach); false for a resident
// without a home
export function hasFoodSource(
  home: HexCoordinates | undefined,
  sources: HexCoordinates[],
  reach?: number,
): boolean {
  return sources.some((center) => isInNeighborhood(home, center, reach));
}
