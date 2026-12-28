import {
  BuildingDefinition,
  type Building,
  type BuildingType,
} from "./gameDefinitions";
import { getRequiredResources } from "./achievements";
import { emptyResources, type Resources } from "./resources";

// the facilities that fit into the ground floor of an apartment building and of
// a high-rise
export const GROUND_FLOOR_FACILITIES = [
  "Supermarket",
  "RetroArcade",
  "MusicSchool",
  "Club",
  "BikeWorkshop",
] as const satisfies readonly BuildingType[];

// the cinema is the facility only the high-rise accepts
type GroundFloorFacility = (typeof GROUND_FLOOR_FACILITIES)[number] | "Cinema";

// extensions of finished buildings, built like a construction site while the
// building keeps working; a new extension adds a definition here
export type ExtensionType = "FieldSolar" | GroundFloorFacility;

// whether the extension is a facility in the ground floor of a building
export function isGroundFloorExtension(extension: ExtensionType): boolean {
  return extension !== "FieldSolar";
}

// whether the panel offers the extension on a building type (the high-rise
// facilities are not offered yet)
export function isOfferedInPanel(
  extension: ExtensionType,
  building: BuildingType,
): boolean {
  return (
    !isGroundFloorExtension(extension) || building === "AppartmentBuilding"
  );
}

// how many ground-floor facilities a building holds at most (each type once)
const GROUND_FLOOR_LIMIT: Partial<Record<BuildingType, number>> = {
  AppartmentBuilding: 1,
  HighRise: 6,
};

// whether a building with the given finished or ordered extensions has room
// for one more ground-floor facility
export function hasGroundFloorRoom(
  building: BuildingType,
  extensions: ExtensionType[],
): boolean {
  return (
    extensions.filter(isGroundFloorExtension).length <
    GROUND_FLOOR_LIMIT[building]!
  );
}

// the places of an apartment building with a finished ground-floor extension
export const GROUND_FLOOR_RESIDENT = 12;

// the places of a building with the given finished extensions: a ground-floor
// facility takes room from the homes of an apartment building (the high-rise
// has no homes on the ground floor)
export function getResidentPlaces(
  resident: number,
  extensions: ExtensionType[] | undefined,
  building: BuildingType,
): number {
  return building === "AppartmentBuilding" &&
    (extensions ?? []).some(isGroundFloorExtension)
    ? Math.min(resident, GROUND_FLOOR_RESIDENT)
    : resident;
}

// 1.5 times the cost and labor of the standalone building, rounded up
function getGroundFloorCost(facility: BuildingType): ExtensionCost {
  const { cost, maxBuilders } = BuildingDefinition[facility];
  return {
    wood: Math.ceil(cost.wood * 1.5),
    planks: Math.ceil(cost.planks * 1.5),
    steel: 0,
    labor: Math.ceil(cost.labor * 1.5),
    maxBuilders,
  };
}

function getGroundFloorDefinition(
  type: GroundFloorFacility,
): ExtensionDefinition {
  const cost = getGroundFloorCost(type);
  return {
    type,
    fits: {
      // the cinema is too big for the apartment building
      ...(type !== "Cinema" && { AppartmentBuilding: cost }),
      HighRise: cost,
    },
    solarEnergy: {},
    foodFactor: 1,
  };
}

// what an extension costs on one building type; labor is the construction work
// in worker-weeks
export type ExtensionCost = {
  wood: number;
  planks: number;
  steel: number;
  labor: number;
  maxBuilders: number;
};

export type ExtensionDefinition = {
  type: ExtensionType;
  // the building types it fits, with the cost on each
  fits: Partial<Record<BuildingType, ExtensionCost>>;
  // energy per week and sun factor 1 the finished extension adds, per building type
  solarEnergy: Partial<Record<BuildingType, number>>;
  // factor on the food output of the building
  foodFactor: number;
};

export const ExtensionDefinitions: Record<ExtensionType, ExtensionDefinition> =
  {
    // solar panels over the fields of the two larger farms
    FieldSolar: {
      type: "FieldSolar",
      fits: {
        Farm: { wood: 0, planks: 12, steel: 0, labor: 192, maxBuilders: 6 },
        AgroIndustrial: {
          wood: 0,
          planks: 24,
          steel: 6,
          labor: 384,
          maxBuilders: 10,
        },
      },
      // 1 energy per field, scaled by the sun like a solar field
      solarEnergy: { Farm: 6, AgroIndustrial: 12 },
      // the panels shade the crops a little
      foodFactor: 0.9,
    },
    Supermarket: getGroundFloorDefinition("Supermarket"),
    RetroArcade: getGroundFloorDefinition("RetroArcade"),
    MusicSchool: getGroundFloorDefinition("MusicSchool"),
    Club: getGroundFloorDefinition("Club"),
    BikeWorkshop: getGroundFloorDefinition("BikeWorkshop"),
    Cinema: getGroundFloorDefinition("Cinema"),
  };

// the energy the finished extensions of a building add at sun factor 1
export function getExtensionSolarEnergy(
  extensions: ExtensionType[] | undefined,
  building: BuildingType,
): number {
  return (extensions ?? []).reduce(
    (sum, extension) =>
      sum + (ExtensionDefinitions[extension].solarEnergy[building] ?? 0),
    0,
  );
}

// the factor the finished extensions of a building put on its food output
export function getExtensionFoodFactor(
  extensions: ExtensionType[] | undefined,
): number {
  return (extensions ?? []).reduce(
    (factor, extension) => factor * ExtensionDefinitions[extension].foodFactor,
    1,
  );
}

// the cost of an extension on a building type; undefined if it does not fit
export function getExtensionCost(
  extension: ExtensionType,
  building: BuildingType,
): ExtensionCost | undefined {
  return ExtensionDefinitions[extension].fits[building];
}

// the resources an extension needs on a building type (those of its cost); they
// unlock it like the resources of a building; undefined if it does not fit
export function getExtensionRequiredResources(
  extension: ExtensionType,
  building: BuildingType,
): (keyof Resources)[] | undefined {
  const cost = getExtensionCost(extension, building);
  if (!cost) {
    return undefined;
  }
  // a ground-floor facility is unlocked with the standalone building
  if (isGroundFloorExtension(extension)) {
    return getRequiredResources(extension as BuildingType);
  }
  return (Object.keys(cost) as (keyof ExtensionCost)[]).filter(
    (resource): resource is "wood" | "planks" | "steel" | "labor" =>
      resource !== "maxBuilders" && cost[resource] > 0,
  );
}

// the building of an extension site: the footprint and ecology of the host with
// the cost and builders of the extension, so the site follows the rules of a
// construction site
export function getExtensionSiteBuilding(
  extension: ExtensionType,
  host: BuildingType,
): Building {
  const { wood, planks, steel, labor, maxBuilders } = getExtensionCost(
    extension,
    host,
  )!;
  return {
    ...BuildingDefinition[host],
    cost: { ...emptyResources, wood, planks, steel, labor },
    maxBuilders,
  };
}
