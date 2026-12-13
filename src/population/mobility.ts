import type { HexCoordinates } from "../engine/board";
import { hexDistance } from "../engine/hexGeometry";
import { NEIGHBORHOOD_RADIUS } from "./leisure";

// Bike reach (pure, no React and no Babylon): residents near a staffed bike
// workshop reach local food and leisure within BIKE_RADIUS instead of
// NEIGHBORHOOD_RADIUS tiles.

export const BIKE_RADIUS = 8;
export const BIKE_MIN_AGE = 10;
export const BIKE_MAX_AGE = 74;

// a resident of this age can ride a bike
export function canBike(age: number): boolean {
  return age >= BIKE_MIN_AGE && age <= BIKE_MAX_AGE;
}

// whether a resident who can bike lives within the neighborhood of a workshop
export function hasBikeCustomer(
  center: HexCoordinates,
  residents: { age: number; home: HexCoordinates | undefined }[],
): boolean {
  return residents.some(
    ({ age, home }) =>
      canBike(age) &&
      home !== undefined &&
      hexDistance(home, center) <= NEIGHBORHOOD_RADIUS,
  );
}

// the distance a resident reaches from home: BIKE_RADIUS if they can bike and
// their home is within the neighborhood of a staffed workshop, otherwise
// NEIGHBORHOOD_RADIUS
export function getReach(
  { age, home }: { age: number; home: HexCoordinates | undefined },
  workshops: HexCoordinates[],
): number {
  return home !== undefined &&
    canBike(age) &&
    workshops.some((center) => hexDistance(home, center) <= NEIGHBORHOOD_RADIUS)
    ? BIKE_RADIUS
    : NEIGHBORHOOD_RADIUS;
}
