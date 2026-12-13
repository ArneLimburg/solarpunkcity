import type { GameState } from "../game/game";
import type { Workforce } from "../engine/productionTick";
import type { FactorReport } from "../population/satisfaction";
import { countSitesByStatus } from "./statistics";

// The tiles of the statistics overview (pure): value, trend and status (traffic
// light) of nine areas, derived from the game state.

export type OverviewStatus = "neutral" | "green" | "yellow" | "red";

export type OverviewTileId =
  | "population"
  | "satisfaction"
  | "food"
  | "housing"
  | "labor"
  | "energy"
  | "construction"
  | "education"
  | "leisure";

// a food stock that lasts fewer weeks than this is critical
export const FOOD_CRITICAL_WEEKS = 4;
// satisfaction in percent below which the tile is red or yellow
export const SATISFACTION_RED = 40;
export const SATISFACTION_YELLOW = 60;
// share of free homes below which the tile is yellow
export const HOUSING_FREE_SHARE = 0.1;
// free labor share in percent: below the minimum or from the maximum on is red
export const LABOR_FREE_MIN = 10;
export const LABOR_FREE_MAX = 75;
// share of the produced energy above which the tile is yellow
export const ENERGY_USED_SHARE = 0.9;

type TileValues =
  | {
      id: "population";
      residents: number;
      change: number | null; // since the previous week; null without one
      possibleGrowth: number;
    }
  | {
      id: "satisfaction";
      percent: number;
      change: number | null; // null without a previous value
      weakestFactor: FactorReport["id"] | null;
    }
  | { id: "food"; balance: number; stock: number; capacity: number }
  | { id: "housing"; residents: number; places: number }
  | {
      id: "labor";
      freeShare: number | null; // percent; null without adults
      workforce: Workforce | undefined;
    }
  | {
      id: "energy";
      produced: number;
      used: number;
      withoutEnergy: number;
    }
  | {
      id: "construction";
      sites: number;
      waitingForMaterials: number;
      waitingForBuilders: number;
    }
  | { id: "education"; children: number; withoutPlace: number }
  | { id: "leisure"; withoutAccess: number; capApplies: boolean };

export type OverviewTile = TileValues & { status: OverviewStatus };

function findFactor(
  state: GameState,
  id: FactorReport["id"],
): FactorReport | undefined {
  return state.satisfactionFactors.find((factor) => factor.id === id);
}

// the factor with the lowest score among those that apply to a resident
function getWeakestFactor(state: GameState): FactorReport["id"] | null {
  let weakest: FactorReport | undefined;
  for (const factor of state.satisfactionFactors) {
    if (
      factor.id !== "leisureCap" &&
      factor.residents > 0 &&
      (!weakest || factor.score < weakest.score)
    ) {
      weakest = factor;
    }
  }
  return weakest?.id ?? null;
}

function judge(red: boolean, yellow: boolean): OverviewStatus {
  return red ? "red" : yellow ? "yellow" : "green";
}

// The nine tiles in display order. `previousSatisfaction` is the satisfaction
// of the week before (from the statistics history); undefined without one.
// In week 0 every tile is neutral.
export function getOverviewTiles(
  state: GameState,
  previousSatisfaction?: number,
): OverviewTile[] {
  const sites = countSitesByStatus(state.siteReport?.sites ?? []);
  const school = findFactor(state, "school");
  const leisure = findFactor(state, "leisure");
  const capApplies = findFactor(state, "leisureCap") !== undefined;
  const previousPopulation = state.previousWeek?.population;
  const populationChange =
    previousPopulation === undefined
      ? null
      : state.population - previousPopulation;
  const satisfactionChange =
    previousSatisfaction === undefined
      ? null
      : state.satisfaction - previousSatisfaction;
  const stock = state.resources.food;
  const balance = state.foodBalance;
  const freePlaces = state.housing - state.population;
  const free = state.freeLaborShare;
  const withoutPlace = school?.withoutPlace ?? 0;
  const withoutAccess = leisure?.withoutAccess ?? 0;
  const { waitingForMaterials, waitingForBuilders } = sites;
  const noConsumers =
    state.energyUsed === 0 && state.buildingsWithoutEnergy === 0;
  const started =
    state.foodReport !== undefined && state.siteReport !== undefined;
  const status = (red: boolean, yellow: boolean): OverviewStatus =>
    started ? judge(red, yellow) : "neutral";

  return [
    {
      id: "population",
      residents: state.population,
      change: populationChange,
      possibleGrowth: state.possibleGrowth,
      status: status(
        populationChange !== null && populationChange < 0,
        populationChange !== null && state.possibleGrowth === 0,
      ),
    },
    {
      id: "satisfaction",
      percent: state.satisfaction,
      change: satisfactionChange,
      weakestFactor: getWeakestFactor(state),
      status: status(
        state.satisfaction < SATISFACTION_RED,
        state.satisfaction < SATISFACTION_YELLOW,
      ),
    },
    {
      id: "food",
      balance,
      stock,
      capacity: state.capacity.food,
      status: status(
        balance < 0 && stock / -balance < FOOD_CRITICAL_WEEKS,
        balance < 0,
      ),
    },
    {
      id: "housing",
      residents: state.population,
      places: state.housing,
      status: status(
        freePlaces <= 0,
        freePlaces < state.housing * HOUSING_FREE_SHARE,
      ),
    },
    {
      id: "labor",
      freeShare: free,
      workforce: state.workforce,
      status: status(
        free !== null && (free < LABOR_FREE_MIN || free >= LABOR_FREE_MAX),
        free !== null && state.laborFactor < 100,
      ),
    },
    {
      id: "energy",
      produced: state.energyProduced,
      used: state.energyUsed,
      withoutEnergy: state.buildingsWithoutEnergy,
      status: status(
        state.buildingsWithoutEnergy > 0,
        !noConsumers &&
          state.energyUsed > state.energyProduced * ENERGY_USED_SHARE,
      ),
    },
    {
      id: "construction",
      sites: sites.working + waitingForBuilders + waitingForMaterials,
      waitingForMaterials,
      waitingForBuilders,
      status: status(waitingForMaterials > 0, waitingForBuilders > 0),
    },
    {
      id: "education",
      children: school?.residents ?? 0,
      withoutPlace,
      status: status(withoutPlace > 0, false),
    },
    {
      id: "leisure",
      withoutAccess,
      capApplies,
      status: status(capApplies, withoutAccess > 0),
    },
  ];
}
