import type { GameState } from "../game/game";
import type { HexCoordinates } from "../engine/board";
import type { BuildingCategory, BuildingType } from "../engine/gameDefinitions";
import type { FactorReport } from "../population/satisfaction";
import { weekToMonth } from "../engine/calendar";
import { TYPE_FACTORS, expectedTypeFactor } from "../engine/weather";
import { countSitesByStatus } from "./statistics";
import {
  getSchoolGap,
  type HighlightQuery,
  type WaitingStatus,
} from "./highlight";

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
  | "construction"
  | "education";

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
  | "parents"
  | "schoolTeachers"
  | "schoolFull"
  | "noSchoolInReach"
  | "weakSun"
  | "weakWind"
  | "storagesEmpty"
  | "generation";

// the numbers and the school a hint text names
export type HintValues = {
  type?: BuildingType;
  teachers?: number;
  maxTeachers?: number;
  count?: number;
};

// a yellow or red tile: the cause, what to do and one action; the red energy
// tile has a second one that marks the buildings without energy
export type OverviewHint = {
  cause:
    | { kind: "weakestFactor"; factor: FactorReport["id"] }
    | { kind: "waitingSites"; status: WaitingStatus; count: number }
    | {
        kind: "schoolPlaces";
        withoutPlace: number;
        waiting: number;
        noReach: number;
      }
    | { kind: "withoutEnergy"; count: number; missing: number }
    | { kind: "energyUsed"; percent: number };
  hint: HintText;
  values?: HintValues;
  action: HintAction;
  extra?: HintAction;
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

// the hint of the education tile: the first matching reason why children have
// no place
function getEducationHint(
  state: GameState,
  withoutPlace: number,
): OverviewHint | undefined {
  const cause = {
    kind: "schoolPlaces",
    withoutPlace,
    waiting: state.schoolGaps.waiting,
    noReach: state.schoolGaps.withoutSchool,
  } as const;
  const short = state.schools.find(
    (school) => getSchoolGap(school) === "tooFewTeachers",
  );
  if (short) {
    return {
      cause,
      hint: "schoolTeachers",
      values: {
        type: short.type,
        teachers: short.teachers,
        maxTeachers: short.maxTeachers,
      },
      action: {
        kind: "highlight",
        query: { kind: "schools", gap: "tooFewTeachers" },
      },
    };
  }
  if (state.schools.some((school) => getSchoolGap(school) === "full")) {
    return {
      cause,
      hint: "schoolFull",
      action: { kind: "build", category: "EDUCATION" },
    };
  }
  if (cause.noReach > 0) {
    return {
      cause,
      hint: "noSchoolInReach",
      values: { count: cause.noReach },
      action: { kind: "highlight", query: { kind: "homesWithoutSchool" } },
    };
  }
  return undefined;
}

// the sums of the education detail page
export type EducationSummary = {
  schools: number;
  teachers: number;
  maxTeachers: number;
  used: number;
  places: number;
  waiting: number;
  withoutSchool: number;
};

export function getEducationSummary(state: GameState): EducationSummary {
  const sum = (pick: (school: GameState["schools"][number]) => number) =>
    state.schools.reduce((total, school) => total + pick(school), 0);
  return {
    schools: state.schools.length,
    teachers: sum((school) => school.teachers),
    maxTeachers: sum((school) => school.maxTeachers),
    used: sum((school) => school.used),
    places: sum((school) => school.places),
    waiting: state.schoolGaps.waiting,
    withoutSchool: state.schoolGaps.withoutSchool,
  };
}

// a source type that generates at least this share of the energy is weather-
// dependent enough to explain a shortage; its weather factor must be below
// WEAK_WEATHER of the expected one
export const WEATHER_SOURCE_SHARE = 1 / 3;
export const WEAK_WEATHER = 0.75;

// the source ("sun" or "wind") whose weather made the week weak, if any
function getWeakWeather(state: GameState): "sun" | "wind" | undefined {
  const report = state.energyReport;
  if (!report) {
    return undefined;
  }
  const { solar, wind, hydrogen, pumpedStorage, other } = report.sources;
  const total = solar + wind + hydrogen + pumpedStorage + other;
  // the energy of the last tick was generated in the week before the state's
  const month = weekToMonth(Math.max(0, state.week - 1));
  const generated = { sun: solar, wind };
  return (["sun", "wind"] as const).find(
    (kind) =>
      total > 0 &&
      generated[kind] >= total * WEATHER_SOURCE_SHARE &&
      TYPE_FACTORS[report.weather.type][kind] <
        WEAK_WEATHER * expectedTypeFactor(month, kind),
  );
}

// the hint of the red energy tile: the buildings without energy and the
// first matching reason
function getRedEnergyHint(state: GameState): OverviewHint {
  const report = state.energyReport;
  const weak = getWeakWeather(state);
  const storages = report?.storages ?? [];
  const storagesEmpty =
    storages.length > 0 && storages.every((storage) => storage.stored <= 0);
  return {
    cause: {
      kind: "withoutEnergy",
      count: state.buildingsWithoutEnergy,
      missing: Math.ceil(report?.deficit ?? 0),
    },
    hint: weak
      ? weak === "sun"
        ? "weakSun"
        : "weakWind"
      : storagesEmpty
        ? "storagesEmpty"
        : "generation",
    action: { kind: "build", category: "ENERGY" },
    extra: { kind: "highlight", query: { kind: "withoutEnergy" } },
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

  const energyStatus = status(
    state.buildingsWithoutEnergy > 0,
    !noConsumers && state.energyUsed > state.energyProduced * ENERGY_USED_SHARE,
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
      status: energyStatus,
      ...(energyStatus === "red"
        ? { hint: getRedEnergyHint(state) }
        : energyStatus === "yellow"
          ? {
              hint: {
                cause: {
                  kind: "energyUsed" as const,
                  percent: Math.round(
                    (state.energyUsed / state.energyProduced) * 100,
                  ),
                },
                hint: "generation" as const,
                action: { kind: "build" as const, category: "ENERGY" as const },
              },
            }
          : {}),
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
      ...(started && withoutPlace > 0
        ? { hint: getEducationHint(state, withoutPlace) }
        : {}),
    },
  ];
}
