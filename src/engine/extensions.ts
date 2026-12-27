import {
  BuildingDefinition,
  type Building,
  type BuildingType,
} from "./gameDefinitions";
import { emptyResources, type Resources } from "./resources";

// extensions of finished buildings, built like a construction site while the
// building keeps working; a new extension adds a definition here
export type ExtensionType = "FieldSolar";

// what an extension costs on one building type; labor is the construction work
// in worker-weeks
export type ExtensionCost = {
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
        Farm: { planks: 12, steel: 0, labor: 192, maxBuilders: 6 },
        AgroIndustrial: { planks: 24, steel: 6, labor: 384, maxBuilders: 10 },
      },
      // 1 energy per field, scaled by the sun like a solar field
      solarEnergy: { Farm: 6, AgroIndustrial: 12 },
      // the panels shade the crops a little
      foodFactor: 0.9,
    },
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
  return (
    cost &&
    (Object.keys(cost) as (keyof ExtensionCost)[]).filter(
      (resource): resource is "planks" | "steel" | "labor" =>
        resource !== "maxBuilders" && cost[resource] > 0,
    )
  );
}

// the building of an extension site: the footprint and ecology of the host with
// the cost and builders of the extension, so the site follows the rules of a
// construction site
export function getExtensionSiteBuilding(
  extension: ExtensionType,
  host: BuildingType,
): Building {
  const { planks, steel, labor, maxBuilders } = getExtensionCost(
    extension,
    host,
  )!;
  return {
    ...BuildingDefinition[host],
    cost: { ...emptyResources, planks, steel, labor },
    maxBuilders,
  };
}
