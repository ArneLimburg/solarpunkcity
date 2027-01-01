import {
  BuildingDefinition,
  type Building,
  type BuildingType,
} from "./gameDefinitions";

type EnergyStorage = NonNullable<Building["energyStorage"]>;
import { getRequiredResources } from "./achievements";
import { weekToSeason, type Season } from "./calendar";
import { emptyResources, type Resources } from "./resources";
import { DROUGHT_FACTOR } from "./weather";

// the facilities that fit into the ground floor of an apartment building and of
// a high-rise
export const GROUND_FLOOR_FACILITIES = [
  "Supermarket",
  "RetroArcade",
  "MusicSchool",
  "Club",
  "BikeWorkshop",
] as const satisfies readonly BuildingType[];

// the cinema is the facility the apartment building does not accept
type GroundFloorFacility = (typeof GROUND_FLOOR_FACILITIES)[number] | "Cinema";

// extensions of finished buildings, built like a construction site while the
// building keeps working; a new extension adds a definition here
export type ExtensionType =
  | "FieldSolar"
  | "LargeBasin"
  | "ExtraFloors"
  | GroundFloorFacility;

// the ring (distance from the center tile) of the field tiles that carry panels:
// the 6 fields of the farm and the 12 fields of the outer ring of the
// agro-industrial farm; other building types have no fields. The index of a
// field is its place in the ring, sorted by the angle of the tile center.
export const FIELD_SOLAR_RING: Partial<Record<BuildingType, number>> = {
  Farm: 1,
  AgroIndustrial: 2,
};

// how many fields a building type has (0 if none)
export function getFieldCount(building: BuildingType): number {
  return (FIELD_SOLAR_RING[building] ?? 0) * 6;
}

// the tile offsets (axial) of the fields of a building type, by field index:
// the tiles of its ring sorted by the angle of the tile center (the order of
// the field centers of the models)
export function getFieldOffsets(
  building: BuildingType,
): { dq: number; dr: number }[] {
  const distance = FIELD_SOLAR_RING[building];
  if (distance === undefined) {
    return [];
  }
  const tiles: { dq: number; dr: number; angle: number }[] = [];
  for (let dq = -distance; dq <= distance; dq++) {
    for (let dr = -distance; dr <= distance; dr++) {
      if (
        Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr)) === distance
      ) {
        tiles.push({
          dq,
          dr,
          angle: Math.atan2(
            1.5 * dr,
            Math.sqrt(3) * dq + (Math.sqrt(3) / 2) * dr,
          ),
        });
      }
    }
  }
  return tiles
    .sort((a, b) => a.angle - b.angle)
    .map(({ dq, dr }) => ({ dq, dr }));
}

// the index of the field a tile is on relative to the center of a building of
// the type, undefined if the tile is no field (the center, the inner tiles)
export function getFieldIndex(
  building: BuildingType,
  dq: number,
  dr: number,
): number | undefined {
  const index = getFieldOffsets(building).findIndex(
    (offset) => offset.dq === dq && offset.dr === dr,
  );
  return index < 0 ? undefined : index;
}

// the building types of the build menu that are placed on a tile of an existing
// building as its extension instead of a building of their own: the solar
// field on a farm and the ground-floor facilities on a house
export const EXTENSION_OF_BUILDING: Partial<
  Record<BuildingType, ExtensionType>
> = {
  SolarField: "FieldSolar",
  Supermarket: "Supermarket",
  RetroArcade: "RetroArcade",
  MusicSchool: "MusicSchool",
  Club: "Club",
  BikeWorkshop: "BikeWorkshop",
  Cinema: "Cinema",
};

// whether the extension is a facility in the ground floor of a building
export function isGroundFloorExtension(extension: ExtensionType): boolean {
  return (
    extension !== "FieldSolar" &&
    extension !== "LargeBasin" &&
    extension !== "ExtraFloors"
  );
}

// how many ground-floor facilities a building holds at most (each type once)
export const GROUND_FLOOR_LIMIT: Partial<Record<BuildingType, number>> = {
  AppartmentBuilding: 1,
  HighRise: 6,
  Skyscraper: 6,
  ResidentialTower: 3,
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
    concrete: Math.ceil(cost.concrete * 1.5),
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
      Skyscraper: cost,
      ResidentialTower: cost,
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
  concrete: number;
  steel: number;
  labor: number;
  maxBuilders: number;
};

export type ExtensionDefinition = {
  type: ExtensionType;
  // the building types it fits, with the cost on each
  fits: Partial<Record<BuildingType, ExtensionCost>>;
  // the energy storage the finished extension gives a building type instead of
  // its own
  energyStorage?: Partial<Record<BuildingType, EnergyStorage>>;
  // energy per week and sun factor 1 the finished extension adds, per building type
  solarEnergy: Partial<Record<BuildingType, number>>;
  // factor on the food output of the building
  foodFactor: number;
  // instead of foodFactor: a factor per season (of all fields together)
  seasonalFoodFactor?: Record<Season, number>;
  // factor on all weekly maximums of a building type (food, workers, energy,
  // water, teachers); 1 if missing
  capacityFactor?: Partial<Record<BuildingType, number>>;
  // harvest factor of a drought when all fields of the building hold it
  // (instead of DROUGHT_FACTOR); each field gives its share
  droughtFactor?: number;
};

export const ExtensionDefinitions: Record<ExtensionType, ExtensionDefinition> =
  {
    // solar panels over one field of the two larger farms; the cost, the energy
    // and the shade are those of one field, the shade (foodFactor) is the one of
    // all fields together
    FieldSolar: {
      type: "FieldSolar",
      fits: {
        Farm: {
          wood: 0,
          planks: 2,
          concrete: 0,
          steel: 0,
          labor: 32,
          maxBuilders: 1,
        },
        AgroIndustrial: {
          wood: 0,
          planks: 2,
          concrete: 0,
          steel: 0,
          labor: 32,
          maxBuilders: 1,
        },
      },
      // 1 energy per field, scaled by the sun like a solar field
      solarEnergy: { Farm: 1, AgroIndustrial: 1 },
      // the shade helps the crops in the strong summer sun and costs light in
      // the darker months; the yearly mean stays about 0.90 (a game assumption)
      foodFactor: 1,
      seasonalFoodFactor: {
        spring: 0.85,
        summer: 1.1,
        autumn: 0.85,
        winter: 0.8,
      },
      // the shade keeps the soil moist: 0.7 without panels, 0.85 with all fields
      droughtFactor: 0.85,
    },
    // a large upper basin: the pumped storage plant holds and moves far more
    // (the plant in Goldisthal stores 8,500 MWh)
    LargeBasin: {
      type: "LargeBasin",
      fits: {
        PumpedStorage: {
          wood: 0,
          planks: 0,
          concrete: 2000,
          steel: 200,
          labor: 10000,
          maxBuilders: 200,
        },
      },
      energyStorage: {
        PumpedStorage: {
          capacity: 8500,
          charge: 10900,
          discharge: 8500,
          efficiency: 0.78,
        },
      },
      solarEnergy: {},
      foodFactor: 1,
    },
    // twice the floors: the vertical farm doubles all its weekly maximums
    ExtraFloors: {
      type: "ExtraFloors",
      fits: {
        VerticalFarm: {
          wood: 0,
          planks: 0,
          concrete: 500,
          steel: 300,
          labor: 4000,
          maxBuilders: 100,
        },
        // two more floors on the school campus: three times the classes
        LargeSchool: {
          wood: 0,
          planks: 60,
          concrete: 120,
          steel: 30,
          labor: 360,
          maxBuilders: 12,
        },
      },
      solarEnergy: {},
      foodFactor: 1,
      capacityFactor: { VerticalFarm: 2, LargeSchool: 3 },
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

// the energy storage of a building with the given finished extensions: its own
// values, or those of an extension that replaces them
export function getExtendedEnergyStorage(
  own: EnergyStorage | undefined,
  extensions: ExtensionType[] | undefined,
  building: BuildingType,
): EnergyStorage | undefined {
  return (extensions ?? []).reduce<EnergyStorage | undefined>(
    (storage, extension) =>
      ExtensionDefinitions[extension].energyStorage?.[building] ?? storage,
    own,
  );
}

// the factor the finished extensions of a building put on all its weekly maximums
export function getExtensionCapacityFactor(
  extensions: ExtensionType[] | undefined,
  building: BuildingType,
): number {
  return (extensions ?? []).reduce(
    (factor, extension) =>
      factor *
      (ExtensionDefinitions[extension].capacityFactor?.[building] ?? 1),
    1,
  );
}

// the factor of an extension with all its fields on the food output in a week
export function getExtensionFoodFactorOf(
  extension: ExtensionType,
  week: number,
): number {
  const { foodFactor, seasonalFoodFactor } = ExtensionDefinitions[extension];
  return seasonalFoodFactor?.[weekToSeason(week)] ?? foodFactor;
}

// the factor the finished extensions of a building put on its food output in a
// week; the effect of a field is its share of the effect of all fields
export function getExtensionFoodFactor(
  extensions: ExtensionType[] | undefined,
  building: BuildingType,
  week: number,
): number {
  return (extensions ?? []).reduce(
    (factor, extension) =>
      factor +
      (getExtensionFoodFactorOf(extension, week) - 1) /
        (extension === "FieldSolar" ? getFieldCount(building) : 1),
    1,
  );
}

// the harvest factor of a building in a drought: DROUGHT_FACTOR, raised by the
// share of each finished field extension
export function getExtensionDroughtFactor(
  extensions: ExtensionType[] | undefined,
  building: BuildingType,
): number {
  return (extensions ?? []).reduce((factor, extension) => {
    const { droughtFactor } = ExtensionDefinitions[extension];
    return droughtFactor === undefined
      ? factor
      : factor + (droughtFactor - DROUGHT_FACTOR) / getFieldCount(building);
  }, DROUGHT_FACTOR);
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
    (
      resource,
    ): resource is "wood" | "planks" | "concrete" | "steel" | "labor" =>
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
  const { wood, planks, concrete, steel, labor, maxBuilders } =
    getExtensionCost(extension, host)!;
  return {
    ...BuildingDefinition[host],
    cost: { ...emptyResources, wood, planks, concrete, steel, labor },
    maxBuilders,
  };
}
