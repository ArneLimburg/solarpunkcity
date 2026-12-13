import type { GameState } from "../game/game";
import type { HexCoordinates } from "../engine/board";
import type { BuildingCategory } from "../engine/gameDefinitions";
import type { FactorReport } from "../population/satisfaction";
import { countSitesByStatus } from "./statistics";
import type { HighlightQuery, WaitingStatus } from "./highlight";

// The tiles of the statistics overview (pure): value, trend and status (traffic
// light) of nine areas, derived from the game state.

export type OverviewStatus = "neutral" | "green" | "yellow" | "red";

export type OverviewTileId =
  | "population"
  | "satisfaction"
  | "food"
  | "energy"
  | "construction"
  | "education";

// the detail pages of the statistics a hint can lead to
export type OverviewDetailPage =
  | "population"
  | "satisfaction"
  | "food"
  | "construction";

// what the button of a hint does
export type HintAction =
  | { kind: "build"; category: BuildingCategory }
  | { kind: "site"; center: HexCoordinates }
  | { kind: "highlight"; query: HighlightQuery }
  | { kind: "detail"; page: OverviewDetailPage };

export type HintText =
  | "materials"
  | "builders"
  | "ecology"
  | "food"
  | "school"
  | "leisure"
  | "labor"
  | "groceries"
  | "children"
  | "parents";

// a yellow or red tile: the cause, what to do and at most one action
export type OverviewHint = {
  cause:
    | { kind: "weakestFactor"; factor: FactorReport["id"] }
    | { kind: "waitingSites"; status: WaitingStatus; count: number };
  hint: HintText;
  action: HintAction;
};

// a food stock that lasts fewer weeks than this is critical
export const FOOD_CRITICAL_WEEKS = 4;
// satisfaction in percent below which the tile is red or yellow
export const SATISFACTION_RED = 40;
export const SATISFACTION_YELLOW = 60;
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
  | { id: "education"; children: number; withoutPlace: number };

export type OverviewTile = TileValues & {
  status: OverviewStatus;
  hint?: OverviewHint; // only while yellow or red
};

// the hint of the satisfaction tile for its weakest factor
function getSatisfactionHint(
  state: GameState,
  factor: FactorReport["id"] | null,
): OverviewHint | undefined {
  if (factor === null) {
    return undefined;
  }
  const dailyLife = findFactor(state, "dailyLife");
  const build = (hint: HintText, category: BuildingCategory): OverviewHint => ({
    cause: { kind: "weakestFactor", factor },
    hint,
    action: { kind: "build", category },
  });
  const detail = (hint: HintText, page: OverviewDetailPage): OverviewHint => ({
    cause: { kind: "weakestFactor", factor },
    hint,
    action: { kind: "detail", page },
  });
  switch (factor) {
    case "ecology":
      return detail("ecology", "satisfaction");
    case "food":
      return detail("food", "food");
    case "school":
      return build("school", "EDUCATION");
    case "dailyLife":
      return dailyLife!.withoutAccess > dailyLife!.overloaded
        ? build("leisure", "LEISURE")
        : detail("labor", "satisfaction");
    case "groceries":
      return build("groceries", "STORAGE");
    case "childrenWellBeing":
      return detail("children", "satisfaction");
    case "retiredParentsWellBeing":
      return detail("parents", "satisfaction");
  }
}

// the hint of the construction tile: mark the sites of its status on the map
function getConstructionHint(
  status: WaitingStatus,
  count: number,
): OverviewHint {
  return {
    cause: { kind: "waitingSites", status, count },
    hint: status === "waitingForMaterials" ? "materials" : "builders",
    action: { kind: "highlight", query: { kind: "constructionSites", status } },
  };
}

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
    if (factor.residents > 0 && (!weakest || factor.score < weakest.score)) {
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
  const withoutPlace = school?.withoutPlace ?? 0;
  const { waitingForMaterials, waitingForBuilders } = sites;
  const noConsumers =
    state.energyUsed === 0 && state.buildingsWithoutEnergy === 0;
  const started =
    state.foodReport !== undefined && state.siteReport !== undefined;
  const status = (red: boolean, yellow: boolean): OverviewStatus =>
    started ? judge(red, yellow) : "neutral";
  const weakestFactor = getWeakestFactor(state);
  const satisfactionStatus = status(
    state.satisfaction < SATISFACTION_RED,
    state.satisfaction < SATISFACTION_YELLOW,
  );

  const constructionStatus = status(
    waitingForMaterials > 0,
    waitingForBuilders > 0,
  );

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
      weakestFactor,
      status: satisfactionStatus,
      ...(satisfactionStatus === "yellow" || satisfactionStatus === "red"
        ? { hint: getSatisfactionHint(state, weakestFactor) }
        : {}),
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
      status: constructionStatus,
      ...(constructionStatus === "red"
        ? {
            hint: getConstructionHint(
              "waitingForMaterials",
              waitingForMaterials,
            ),
          }
        : constructionStatus === "yellow"
          ? {
              hint: getConstructionHint(
                "waitingForBuilders",
                waitingForBuilders,
              ),
            }
          : {}),
    },
    {
      id: "education",
      children: school?.residents ?? 0,
      withoutPlace,
      status: status(withoutPlace > 0, false),
    },
  ];
}
