import {
  getPlacedBuilding,
  type HexCoordinates,
  type PlacedBuilding,
} from "../engine/board";
import { BIKE_REACH, getReachDistance, type Shape, WALK_REACH } from "./reach";

// Bike reach (pure, no React and no Babylon): residents near a staffed bike
// workshop reach local food and leisure within BIKE_REACH steps instead of
// WALK_REACH steps.

export const BIKE_MIN_AGE = 10;
export const BIKE_MAX_AGE = 74;

// a resident of this age can ride a bike
export function canBike(age: number): boolean {
  return age >= BIKE_MIN_AGE && age <= BIKE_MAX_AGE;
}

// whether a resident who can bike lives within WALK_REACH steps of a workshop
// (a single tile)
export function hasBikeCustomer(
  center: HexCoordinates,
  residents: { age: number; home: HexCoordinates | undefined }[],
): boolean {
  return hasBikeCustomerIn(center, {
    count: residents.length,
    ages: residents.map(({ age }) => age),
    homes: residents.map(({ home }) => home),
  });
}

// the same for residents in columns
export function hasBikeCustomerIn(
  center: HexCoordinates,
  {
    count,
    ages,
    homes,
  }: {
    count: number;
    ages: ArrayLike<number>;
    homes: ArrayLike<HexCoordinates | undefined>;
  },
): boolean {
  const shape = getHouseShape(center);
  for (let i = 0; i < count; i++) {
    const home = homes[i];
    if (
      canBike(ages[i]) &&
      home !== undefined &&
      getReachDistance(home, center, shape) <= WALK_REACH
    ) {
      return true;
    }
  }
  return false;
}

// the steps a resident reaches from home: BIKE_REACH if they can bike and
// their home is within WALK_REACH steps of a staffed workshop, otherwise
// WALK_REACH
export function getReach(
  { age, home }: { age: number; home: HexCoordinates | undefined },
  workshops: HexCoordinates[],
): number {
  return home !== undefined && canBike(age) && isNearWorkshop(home, workshops)
    ? BIKE_REACH
    : WALK_REACH;
}

// whether a home is within WALK_REACH steps of one of the workshops (decided
// per home, independent of the resident)
export function isNearWorkshop(
  home: HexCoordinates,
  workshops: HexCoordinates[],
): boolean {
  return workshops.some(
    (center) =>
      getReachDistance(home, center, getHouseShape(center)) <= WALK_REACH,
  );
}

// the shape of the house at `center`, so that a workshop in the ground floor
// of a high-rise is measured to the boundary of the house (every tile of the
// board holds a building, at least forest)
function getHouseShape(center: HexCoordinates): Shape {
  const placed = getPlacedBuilding(center);
  return placed && placed.building.size >= 7
    ? { size: placed.building.size, orientation: placed.orientation }
    : {};
}

// the shape for the reach of a placed building: a ground-floor facility of a
// house of 7 or more tiles (high-rise, skyscraper) has the shape of its house,
// because its center tile is enclosed by the footprint; in smaller houses it
// keeps its own shape (its tile lies on the outer boundary)
export function getFacilityShape(placed: PlacedBuilding): Shape {
  const house = placed.facilityOf;
  const { building, orientation } =
    house && house.building.size >= 7 ? house : placed;
  return { size: building.size, orientation };
}

// the reach of a resident when the workshop check of their home is known
export function getReachNear(age: number, near: boolean): number {
  return near && canBike(age) ? BIKE_REACH : WALK_REACH;
}
