import { getExtensionCost, type ExtensionType } from "./extensions";
import type { BuildingType } from "./gameDefinitions";
import { emptyResources, type Resources } from "./resources";

// rubble per 100 concrete: 70 % come back, 2.3 t of stone in each unit
const RUBBLE_PER_100_CONCRETE = 161;
// scrap per 100 steel
const SCRAP_PER_100_STEEL = 90;

// the rubble and the scrap of a demolished finished building: 70 % of its
// concrete as rubble (2.3 t per concrete) and 90 % of its steel as scrap
export function getDemolitionMaterial(
  concrete: number,
  steel: number,
): Resources {
  return {
    ...emptyResources,
    rubble: (concrete * RUBBLE_PER_100_CONCRETE) / 100,
    scrap: (steel * SCRAP_PER_100_STEEL) / 100,
  };
}

// the same for the finished extensions of a building: they are removed with
// it or alone
export function getExtensionDemolitionMaterial(
  extensions: ExtensionType[],
  host: BuildingType,
): Resources {
  const costs = extensions.map(
    (extension) => getExtensionCost(extension, host)!,
  );
  return getDemolitionMaterial(
    costs.reduce((sum, cost) => sum + cost.concrete, 0),
    costs.reduce((sum, cost) => sum + cost.steel, 0),
  );
}
