import type { PlacedBuilding } from "./board";
import { getExtensionCost } from "./extensions";

// Maintenance (pure): every finished building needs a little work each year.
// The need is a share of the construction labor, spread over the weeks of the
// year. What was not done piles up as arrears of the building
// (`PlacedBuilding.maintenanceArrears`, in worker-weeks); they have no effect
// on the building yet.

export const MAINTENANCE_SHARE = 0.05; // of the construction labor per year
export const WEEKS_PER_YEAR = 52;
export const MAX_ARREARS_YEARS = 5; // arrears never exceed five yearly needs
export const LIMIT_FACTOR = 2; // at most twice the weekly need of the city

// float noise must not cost a worker-week
const EPSILON = 1e-9;

// the construction labor of a finished building: its own and that of its
// finished extensions (ground-floor facilities are entries of their house,
// their labor counts as the extension of the house)
export function getMaintenanceLabor(placed: PlacedBuilding): number {
  let labor = placed.building.cost.labor;
  for (const extension of placed.extensions ?? []) {
    labor += getExtensionCost(extension, placed.building.type)!.labor;
  }
  return labor;
}

// worker-weeks per year that a finished building needs
export function getYearlyNeed(placed: PlacedBuilding): number {
  return getMaintenanceLabor(placed) * MAINTENANCE_SHARE;
}

// the arrears of a building in worker-weeks
export function getArrears(placed: PlacedBuilding): number {
  return placed.maintenanceArrears ?? 0;
}

// whether a finished building needs upkeep of its own
export function needsUpkeep(placed: PlacedBuilding): boolean {
  return !placed.facilityOf && getYearlyNeed(placed) > 0;
}

// The condition in percent: 100 % while the arrears are at most one yearly
// need, then a straight line down to 50 % at five yearly needs.
export function getCondition(placed: PlacedBuilding): number {
  const yearly = getYearlyNeed(placed);
  if (yearly <= 0) {
    return 100;
  }
  const years = Math.min(getArrears(placed) / yearly, MAX_ARREARS_YEARS);
  if (years <= 1 + EPSILON) {
    return 100;
  }
  return 100 - ((years - 1) / (MAX_ARREARS_YEARS - 1)) * 50;
}

export type CityCondition = {
  average: number; // percent, weighted by construction labor
  neglected: number; // buildings below 100 %
};

// the condition of the city; 100 % without buildings that need upkeep
export function getCityCondition(
  finished: readonly PlacedBuilding[],
): CityCondition {
  let weighted = 0;
  let weight = 0;
  let neglected = 0;
  for (const placed of finished) {
    if (!needsUpkeep(placed)) {
      continue;
    }
    const condition = getCondition(placed);
    const labor = getMaintenanceLabor(placed);
    weighted += condition * labor;
    weight += labor;
    if (condition < 100) {
      neglected += 1;
    }
  }
  return { average: weight > 0 ? weighted / weight : 100, neglected };
}

export type MaintenanceResult = {
  workers: number; // worker-weeks done, one per worker
  need: number; // weekly need of the city
  arrears: number; // arrears of the city after the week
};

// one week: the arrears rise by the need, then at most `labor` workers (and
// at most twice the weekly need of the city, rounded up, and only whole
// worker-weeks of the arrears of the city, a worker-week may be shared between
// several buildings) work them off, the buildings with
// the highest arrears relative to their yearly need first, ties to the older
export function maintainBuildings(
  finished: readonly PlacedBuilding[],
  labor: number,
): MaintenanceResult {
  const candidates: PlacedBuilding[] = [];
  const yearlyNeeds: number[] = [];
  let need = 0;
  let total = 0;
  for (const placed of finished) {
    if (placed.facilityOf) {
      continue; // counted with its house
    }
    const yearly = getYearlyNeed(placed);
    if (yearly <= 0) {
      continue;
    }
    const weekly = yearly / WEEKS_PER_YEAR;
    const arrears = Math.min(
      getArrears(placed) + weekly,
      yearly * MAX_ARREARS_YEARS,
    );
    placed.maintenanceArrears = arrears;
    need += weekly;
    total += arrears;
    candidates.push(placed);
    yearlyNeeds.push(yearly);
  }
  let budget = Math.max(
    0,
    Math.min(
      labor,
      Math.ceil(need * LIMIT_FACTOR - EPSILON),
      Math.floor(total + EPSILON),
    ),
  );
  const workers = budget;
  if (budget > 0) {
    // the order only matters if the workers do not reach every building
    let order = candidates.map((_, index) => index);
    if (budget < total - EPSILON) {
      const ratios = candidates.map(
        (placed, index) => getArrears(placed) / yearlyNeeds[index],
      );
      order = order.sort(
        (a, b) =>
          ratios[b] - ratios[a] ||
          candidates[a].sequence - candidates[b].sequence,
      );
    }
    // a worker-week may be shared between several small arrears
    for (const index of order) {
      if (budget <= EPSILON) {
        break;
      }
      const placed = candidates[index];
      const arrears = getArrears(placed);
      const done = Math.min(arrears, budget);
      placed.maintenanceArrears = arrears - done;
      total -= done;
      budget -= done;
    }
  }
  return { workers, need, arrears: total };
}
