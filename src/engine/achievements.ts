import {
  BuildingDefinition,
  BuildingTypes,
  isInBuildMenu,
  type BuildingType,
} from "./gameDefinitions";
import { emptyResources, type Resources } from "./resources";

export type Resource = keyof Resources;

const RESOURCES = Object.keys(emptyResources) as Resource[];

// the resources a settlement has from the start
export const INITIAL_ACHIEVED: readonly Resource[] = ["wood", "food", "labor"];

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
    getRequiredResources(type).every((resource) => achieved.has(resource)) &&
    isAudienceMet(type, audienceReached)
  );
}

// the building types that the given resource unlocked, in build-menu order;
// `achieved` contains the resource
export function getNewlyUnlocked(
  resource: Resource,
  achieved: ReadonlySet<Resource>,
): BuildingType[] {
  const before = new Set(achieved);
  before.delete(resource);
  return (Object.keys(BuildingTypes) as BuildingType[]).filter(
    (type) =>
      isInBuildMenu(type) &&
      isUnlocked(type, achieved) &&
      !isUnlocked(type, before),
  );
}

// why a building type is locked: the missing resources, each named by what
// produces it (the UI translates `lock.producer.<resource>`, e.g. "Needs a
// sawmill and a power plant"); undefined if it is unlocked
export function getLockReason(
  type: BuildingType,
  achieved: ReadonlySet<Resource>,
): Resource[] | undefined {
  const missing = getRequiredResources(type).filter(
    (resource) => !achieved.has(resource),
  );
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
