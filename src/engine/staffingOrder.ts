import type { BuildingType } from "./gameDefinitions";

// The places in which the workers are shared out when they are short. Several
// building types may share one place (schools, all construction sites).
export type StaffingPlace =
  | "School"
  | "Daycare"
  | "CareCenter"
  | "Sawmill"
  | "Woodcutter"
  | "Construction"
  | "Mine"
  | "Quarry"
  | "RecyclingYard"
  | "ConcretePlant"
  | "Steelworks"
  | "BikeWorkshop"
  | "Cinema"
  | "Electrolyzer"
  | "OpenAirStage"
  | "ConcertHall"
  | "Club"
  | "Stadium"
  | "Theater"
  | "MusicSchool";

// the order at the start of a game (and after a reset)
export const DEFAULT_STAFFING_ORDER: readonly StaffingPlace[] = [
  "School",
  "Daycare",
  "CareCenter",
  "Sawmill",
  "Woodcutter",
  "Construction",
  "Mine",
  "Quarry",
  "RecyclingYard",
  "ConcretePlant",
  "Steelworks",
  "BikeWorkshop",
  "Cinema",
  "Electrolyzer",
  "OpenAirStage",
  "ConcertHall",
  "Club",
  "Stadium",
  "Theater",
  "MusicSchool",
];

// the building types of a place (the construction sites have no type of their
// own: they are the sites of every type)
export function getPlaceTypes(place: StaffingPlace): BuildingType[] {
  if (place === "School") {
    return ["School", "LargeSchool"];
  }
  return place === "Construction" ? [] : [place];
}

// the place of a finished building type (undefined: it has none)
export function getPlaceOf(type: BuildingType): StaffingPlace | undefined {
  if (type === "LargeSchool") {
    return "School";
  }
  return DEFAULT_STAFFING_ORDER.find((place) => place === type);
}

export type InUse = (place: StaffingPlace) => boolean;

// the place moves directly before the next place in use above it; unused
// places are jumped over, at the top nothing happens
export function moveUp(
  order: readonly StaffingPlace[],
  place: StaffingPlace,
  inUse: InUse,
): StaffingPlace[] {
  const index = order.indexOf(place);
  for (let target = index - 1; target >= 0; target--) {
    if (inUse(order[target])) {
      return moveTo(order, index, target);
    }
  }
  return [...order];
}

// the place moves directly after the next place in use below it
export function moveDown(
  order: readonly StaffingPlace[],
  place: StaffingPlace,
  inUse: InUse,
): StaffingPlace[] {
  const index = order.indexOf(place);
  for (let target = index + 1; target < order.length; target++) {
    if (inUse(order[target])) {
      return moveTo(order, index, target);
    }
  }
  return [...order];
}

// the place moves directly before the first place in use
export function moveToTop(
  order: readonly StaffingPlace[],
  place: StaffingPlace,
  inUse: InUse,
): StaffingPlace[] {
  const index = order.indexOf(place);
  const first = order.findIndex(inUse);
  return first < index ? moveTo(order, index, first) : [...order];
}

function moveTo(
  order: readonly StaffingPlace[],
  from: number,
  to: number,
): StaffingPlace[] {
  const result = [...order];
  result.splice(from, 1);
  result.splice(to, 0, order[from]);
  return result;
}

// the places in use in their order
export function getPlacesInUse(
  order: readonly StaffingPlace[],
  inUse: InUse,
): StaffingPlace[] {
  return order.filter(inUse);
}

export function isDefaultOrder(order: readonly StaffingPlace[]): boolean {
  return order.every((place, index) => place === DEFAULT_STAFFING_ORDER[index]);
}
