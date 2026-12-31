import {
  BuildingDefinition,
  BuildingTypes,
  isInBuildMenu,
  type BuildingCategory,
  type BuildingType,
} from "./gameDefinitions";
import { getCategoryOrder, sortByMenuOrder } from "./menuOrder";
import { emptyResources, type Resources } from "./resources";

export type Resource = keyof Resources;

const RESOURCES = Object.keys(emptyResources) as Resource[];

// the resources a settlement has from the start
export const INITIAL_ACHIEVED: readonly Resource[] = ["wood", "food", "labor"];

// the sizes of the city by residents, smallest first
export const CITY_SIZES = [
  { id: "camp", from: 0 },
  { id: "settlement", from: 100 },
  { id: "village", from: 1000 },
  { id: "town", from: 10000 },
  { id: "city", from: 100000 },
  { id: "metropolis", from: 1000000 },
] as const;
export type CitySize = (typeof CITY_SIZES)[number]["id"];

// the index in CITY_SIZES of the largest size the population reaches
export function getCitySizeLevel(population: number): number {
  return CITY_SIZES.filter(({ from }) => population >= from).length - 1;
}

// the sizes above `reachedLevel` that the population reaches, smallest first
export function getNewCitySizes(
  population: number,
  reachedLevel: number,
): CitySize[] {
  return CITY_SIZES.slice(
    reachedLevel + 1,
    getCitySizeLevel(population) + 1,
  ).map(({ id }) => id);
}

// the resources a finished building produces
export function getProducedResources(type: BuildingType): Resource[] {
  const { produces } = BuildingDefinition[type];
  return RESOURCES.filter((resource) => produces[resource] > 0);
}

// the resources a building type needs: those of its cost and consumption, and
// energy for the pylon, which neither costs nor consumes it
export function getRequiredResources(type: BuildingType): Resource[] {
  const { cost, consumes } = BuildingDefinition[type];
  return RESOURCES.filter(
    (resource) =>
      cost[resource] + consumes[resource] > 0 ||
      (type === "Pylon" && resource === "energy"),
  );
}

// building types that also need an audience (a permanent achievement)
function needsAudience(type: BuildingType): boolean {
  return type === "Stadium";
}

// whether the audience condition of the type (if it has one) is met
export function isAudienceMet(
  type: BuildingType,
  audienceReached: boolean,
): boolean {
  return audienceReached || !needsAudience(type);
}

// a building type is unlocked once all resources it needs are achieved and,
// for types with an audience condition, the audience is reached
export function isUnlocked(
  type: BuildingType,
  achieved: ReadonlySet<Resource>,
  audienceReached = true,
): boolean {
  return (
    getLockReason(type, achieved) === undefined &&
    isAudienceMet(type, audienceReached)
  );
}

// the recycling yard needs something to recycle: concrete or steel
function lacksDemolitionMaterial(
  type: BuildingType,
  achieved: ReadonlySet<Resource>,
): boolean {
  return (
    type === "RecyclingYard" &&
    !achieved.has("concrete") &&
    !achieved.has("steel")
  );
}

// the building types that the given resource unlocked, in build-menu order;
// `achieved` contains the resource; a type with an audience condition is listed only
// if the audience is reached
export function getNewlyUnlocked(
  resource: Resource,
  achieved: ReadonlySet<Resource>,
  audienceReached = true,
): BuildingType[] {
  const before = new Set(achieved);
  before.delete(resource);
  return sortByMenuOrder(
    (Object.keys(BuildingTypes) as BuildingType[]).filter(
      (type) =>
        isInBuildMenu(type) &&
        isUnlocked(type, achieved, audienceReached) &&
        !isUnlocked(type, before, audienceReached),
    ),
  );
}

// the rows of a category in the build menu: the unlocked types first, then the locked ones,
// each group in the fixed order; a type that is only too expensive counts as unlocked
export function getMenuRows(
  category: BuildingCategory,
  achieved: ReadonlySet<Resource>,
  audienceReached: boolean,
  order?: Parameters<typeof getCategoryOrder>[1],
): BuildingType[] {
  const rows = getCategoryOrder(category, order).filter(isInBuildMenu);
  const open = (type: BuildingType) =>
    isUnlocked(type, achieved, audienceReached);
  return [...rows.filter(open), ...rows.filter((type) => !open(type))];
}

// why a building type is locked: the missing resources, each named by what
// produces it (the UI translates `lock.producer.<resource>`, e.g. "Needs a
// sawmill and energy"); undefined if it is unlocked
export function getLockReason(
  type: BuildingType,
  achieved: ReadonlySet<Resource>,
): Resource[] | undefined {
  const missing = getRequiredResources(type).filter(
    (resource) => !achieved.has(resource),
  );
  if (lacksDemolitionMaterial(type, achieved)) {
    missing.push("concrete");
  }
  return missing.length > 0 ? missing : undefined;
}

export type Lock = {
  resources: Resource[]; // missing resources
  audience: boolean; // the audience condition is missing
};

// the complete lock of a building type, undefined if it is unlocked
export function getLock(
  type: BuildingType,
  achieved: ReadonlySet<Resource>,
  audienceReached: boolean,
): Lock | undefined {
  const resources = getLockReason(type, achieved) ?? [];
  const audience = !isAudienceMet(type, audienceReached);
  return resources.length > 0 || audience ? { resources, audience } : undefined;
}
