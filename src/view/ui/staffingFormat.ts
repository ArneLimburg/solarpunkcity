import {
  buildingKey,
  type Building,
  type BuildingType,
} from "../../engine/gameDefinitions";
import { getPlaceOf, type StaffingPlace } from "../../engine/staffingOrder";

// what the "Workers first" section of a panel shows
export type StaffingKind =
  | { kind: "none" }
  | { kind: "always" } // staffed before the adjustable order
  | { kind: "water" } // staffed before the first building that needs water
  | { kind: "order"; type: BuildingType | "Construction" };

// the section of a finished building (or, with `site`, of a construction site)
export function getStaffingKind(
  building: Building,
  site: boolean,
): StaffingKind {
  if (site) {
    return { kind: "order", type: "Construction" };
  }
  if (getPlaceOf(building.type)) {
    return { kind: "order", type: building.type };
  }
  if (building.consumes.labor <= 0) {
    return { kind: "none" };
  }
  if (building.type === "Well" || building.type === "Waterworks") {
    return { kind: "water" };
  }
  // the other buildings with workers (energy storages, hydrogen power plant,
  // food producers, supermarkets) are staffed before the order
  return { kind: "always" };
}

// the translation key of the name of a place
export function getPlaceNameKey(place: StaffingPlace | "Construction"): string {
  if (place === "School") {
    return "staffing.schools";
  }
  if (place === "Construction") {
    return "staffing.sites";
  }
  return buildingKey(place, "name");
}
