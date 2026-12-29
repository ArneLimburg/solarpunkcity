import {
  BuildingDefinition,
  type BuildingType,
} from "../../engine/gameDefinitions";
import type {
  BuildingReport,
  BuildingStatus,
  FarmLimit,
  MissingResource,
} from "../../engine/productionTick";
import type { Resources } from "../../engine/resources";

// the translation keys of the status of a building in the last week
export const statusKeys: Record<BuildingStatus, string> = {
  "not-needed": "buildingInfo.statusNotNeeded",
  "no-workers": "buildingInfo.statusNoWorkers",
  "missing-resources": "buildingInfo.statusMissingResources",
};

// "5 wood, 2 energy": the amounts rounded up to one decimal, so that a missing
// resource never shows as 0; entries of 0 are left out, undefined if none is left
export function formatMissing(
  missing: MissingResource[] | undefined,
  name: (resource: keyof Resources) => string,
): string | undefined {
  const entries = (missing ?? [])
    .map(({ resource, amount }) => ({
      resource,
      amount: Math.ceil(amount * 10 - 1e-9) / 10,
    }))
    .filter(({ amount }) => amount > 0)
    .map(({ resource, amount }) => `${amount} ${name(resource)}`);
  return entries.length > 0 ? entries.join(", ") : undefined;
}

// formatMissing with the resource names of the translation `t`
export function formatMissingNamed(
  missing: MissingResource[] | undefined,
  t: (key: string) => string,
): string | undefined {
  return formatMissing(missing, (resource) =>
    t(`demolish.resources.${resource}`),
  );
}

const farmLimitKeys: Record<FarmLimit, string> = {
  energy: "buildingInfo.farmLimitEnergy",
  water: "buildingInfo.farmLimitWater",
  workers: "buildingInfo.farmLimitWorkers",
};

// the translation key of what held a vertical farm back last week: its limit,
// "not needed" if the other farms covered the demand, otherwise undefined
export function getFarmLimitKey(
  report: Pick<BuildingReport, "farmLimit" | "status">,
): string | undefined {
  if (report.farmLimit) return farmLimitKeys[report.farmLimit];
  return report.status === "not-needed"
    ? "buildingInfo.farmNotNeeded"
    : undefined;
}

function maxRecycling(resource: keyof Resources): number {
  return Math.max(
    0,
    ...Object.values(BuildingDefinition).map(
      (building) => building.recycling?.[resource] ?? 0,
    ),
  );
}

/**
 * Cost resources that cannot be paid even if every tile recycles the most.
 * Labor is construction work done over several weeks, so it is never missing;
 * the wood, planks, steel or concrete of a construction site are delivered
 * week by week, so they are not missing either.
 */
export function unaffordableCosts(
  type: BuildingType,
  available: Resources,
): Set<keyof Resources> {
  const { cost, size } = BuildingDefinition[type];
  return new Set(
    nonZeroResources(cost)
      .filter(
        ([name, value]) =>
          name !== "labor" &&
          // delivered during construction
          !(
            (name === "wood" ||
              name === "planks" ||
              name === "steel" ||
              name === "concrete") &&
            cost.labor > 0
          ) &&
          available[name] + size * maxRecycling(name) < value,
      )
      .map(([name]) => name),
  );
}

// wood a builder uses per week of work; 0 for buildings without construction work
export function woodPerBuilderWeek(type: BuildingType): number {
  const { cost } = BuildingDefinition[type];
  return cost.labor > 0 ? cost.wood / cost.labor : 0;
}

// planks a builder uses per week of work; 0 for buildings without construction work
export function planksPerBuilderWeek(type: BuildingType): number {
  const { cost } = BuildingDefinition[type];
  return cost.labor > 0 ? cost.planks / cost.labor : 0;
}

export function nonZeroResources(
  resources: Resources,
): [keyof Resources, number][] {
  return (Object.entries(resources) as [keyof Resources, number][]).filter(
    ([, value]) => value !== 0,
  );
}

export function formatEcology(ecology: number): string {
  if (ecology === 0) return "0";
  return (ecology > 0 ? "+" : "−") + Math.abs(ecology);
}

export function chipClassName(error: boolean | undefined): string {
  return error ? "chip no-margin error" : "chip no-margin";
}

// energy with three decimals, e.g. 0.335
export function formatEnergy(energy: number): string {
  return energy.toFixed(3);
}
