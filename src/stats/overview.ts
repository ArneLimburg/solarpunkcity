import type { GameState } from "../game/game";
import { weekToMonth } from "../engine/calendar";
import type { CitySize } from "../engine/achievements";
import type { HexCoordinates } from "../engine/board";
import {
  BuildingDefinition,
  BuildingTypes,
  type BuildingCategory,
  type BuildingType,
} from "../engine/gameDefinitions";
import { getProducerTypes } from "../engine/producers";
import type { SiteMaterial, Workforce } from "../engine/productionTick";
import { emptyResources, type Resources } from "../engine/resources";
import type { LeisureOfferId, OfferReport } from "../population/leisure";
import type { CareReason, GroceryReason } from "../population/populationTick";
import type { FactorReport } from "../population/satisfaction";
import { TYPE_FACTORS, expectedTypeFactor } from "../engine/weather";
import { countSitesByStatus } from "./statistics";
import {
  getBlockedProducers,
  getMissingInput,
  getSchoolGap,
  isWaiting,
  type FarmStatus,
  type HighlightQuery,
  type WaitingStatus,
} from "./highlight";

// the order of the materials in `Resources`
const RESOURCE_ORDER = Object.keys(emptyResources);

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
  | "producerNoWorkers"
  | "producerMissingInput"
  | "buildProducer"
  | "builders"
  | "ecology"
  | "food"
  | "school"
  | "leisure"
  | "leisureNoSite"
  | "leisureFull"
  | "theaterActors"
  | "musicSchoolTeachers"
  | "natureForest"
  | "constructionLabor"
  | "moreResidents"
  | "groceries"
  | "care"
  | "children"
  | "parents"
  | "schoolTeachers"
  | "schoolFull"
  | "noSchoolInReach"
  | "foodLabor"
  | "foodResources"
  | "foodShort"
  | "housing"
  | "homesWaiting"
  | "homesBuilding"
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
  offer?: LeisureOfferId;
  resource?: keyof Resources;
};

// why the food runs short; `short` is too little production
export type FoodReason = FarmStatus | "short";

// the reasons of missing local food, in the order that decides ties
const GROCERY_REASONS: GroceryReason[] = ["noSource", "full", "unstaffed"];
// the reasons of missing care, in the order that decides ties
const CARE_REASONS: CareReason[] = ["noCenter", "full", "unstaffed"];

// the areas of the workforce (without free)
export type WorkArea = Exclude<keyof Workforce, "free" | "atHome">;
const WORK_AREAS: WorkArea[] = [
  "food",
  "construction",
  "maintenance",
  "production",
  "forestry",
  "education",
  "transport",
];

// a yellow or red tile: the cause, what to do and at most one action (the red
// energy tile has a second one); a cause can come without a hint and an action
export type OverviewHint = {
  cause:
    | { kind: "weakestFactor"; factor: FactorReport["id"] }
    | { kind: "waitingSites"; status: WaitingStatus; count: number }
    | { kind: "waitingForMaterial"; material: SiteMaterial; count: number }
    | {
        kind: "schoolPlaces";
        withoutPlace: number;
        waiting: number;
        noReach: number;
      }
    | {
        kind: "food";
        weeks: number; // the stock lasts this many more weeks, rounded down
        reason: FoodReason;
        count: number; // farms of the reason, or the food missing per week
        resource?: keyof Resources; // missing-resources: what most farms lack
      }
    // why residents have no local food and how many
    | { kind: "groceries"; reason: GroceryReason; count: number }
    // why residents who need care get none and how many
    | { kind: "care"; reason: CareReason; count: number }
    | { kind: "hunger"; change: number; count: number }
    | { kind: "deaths"; change: number; count: number }
    // homes: the residential sites under construction, places: their residents
    | { kind: "noHousing"; homes: number; places: number }
    | { kind: "lowSatisfaction" }
    // the leisure offer that most residents lack, and how many
    | { kind: "missingOffer"; offer: LeisureOfferId; count: number }
    | {
        kind: "dailyLife";
        free: number; // percent of free labor
        area: WorkArea; // the largest area except free
        share: number; // percent of the workforce that area takes
      }
    | { kind: "withoutEnergy"; count: number; missing: number }
    | { kind: "energyUsed"; percent: number };
  hint?: HintText;
  values?: HintValues;
  // the producer a hint names and, if it lacks one, its missing input
  producer?: { type: BuildingType; input?: keyof Resources };
  action?: HintAction;
  // a second action: the red energy tile marks the buildings without energy
  extra?: HintAction;
};

// the hint of a factor row
export type FactorHint = OverviewHint;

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
      citySize: CitySize;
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
  | {
      id: "education";
      children: number;
      toddlers: number;
      withoutPlace: number;
    };

export type OverviewTile = TileValues & {
  status: OverviewStatus;
  hint?: OverviewHint; // only while yellow or red
};

// before the first tick there is no workforce
const NO_WORKFORCE: Workforce = {
  food: 0,
  construction: 0,
  maintenance: 0,
  production: 0,
  forestry: 0,
  education: 0,
  transport: 0,
  atHome: 0,
  free: 0,
};

// the largest workforce area except free and its share of the workforce
function getLargestArea(workforce: Workforce): {
  area: WorkArea;
  share: number;
} {
  let area = WORK_AREAS[0];
  for (const candidate of WORK_AREAS) {
    if (workforce[candidate] > workforce[area]) {
      area = candidate;
    }
  }
  const total = WORK_AREAS.reduce((sum, a) => sum + workforce[a], 0);
  return {
    area,
    share: (workforce[area] / Math.max(1, total + workforce.free)) * 100,
  };
}

// the daily life section of the satisfaction page (undefined before the first
// tick): free labor, the workforce split and the residents without time
export type DailyLifeReport = {
  freeShare: number | null; // percent of the adults; null without adults
  workforce: {
    area: WorkArea | "atHome" | "free";
    count: number;
    share: number;
  }[];
  overloaded: number;
  overloadedParents: number;
  withoutAccess: number;
  partialAccess: number;
  offers: OfferReport[]; // the table per leisure offer
};

export function getDailyLifeReport(
  state: GameState,
): DailyLifeReport | undefined {
  const dailyLife = findFactor(state, "dailyLife");
  const { workforce } = state;
  if (!dailyLife || !workforce) {
    return undefined;
  }
  const areas = [...WORK_AREAS, "atHome", "free"] as const;
  const total = Math.max(
    1,
    areas.reduce((sum, area) => sum + workforce[area], 0),
  );
  return {
    freeShare: state.freeLaborShare,
    workforce: areas.map((area) => ({
      area,
      count: workforce[area],
      share: (workforce[area] / total) * 100,
    })),
    overloaded: dailyLife.overloaded,
    overloadedParents: dailyLife.overloadedParents,
    withoutAccess: dailyLife.withoutAccess,
    partialAccess: dailyLife.partialAccess,
    offers: state.leisure.offers,
  };
}

// the hint of the daily life factor when leisure is what lacks: the offer with
// the most residents without leisure (ties: order of the offers) and the first
// matching reason; undefined if no offer lacks residents
function getLeisureHint(state: GameState): FactorHint | undefined {
  let missing: OfferReport | undefined;
  for (const report of state.leisure.offers) {
    if (report.without > (missing?.without ?? 0)) {
      missing = report;
    }
  }
  if (!missing) {
    return undefined;
  }
  const { offer, without, noSite, full, unstaffed } = missing;
  const result = (
    hint: HintText,
    count: number,
    action?: HintAction,
  ): FactorHint => ({
    cause: { kind: "missingOffer", offer, count: without },
    hint,
    values: { offer, count },
    ...(action && { action }),
  });
  if (offer === "Nature watching") {
    return result("natureForest", without);
  }
  if (noSite > full + unstaffed) {
    return result("leisureNoSite", noSite, {
      kind: "build",
      category:
        offer === "Gardening" || offer === "Sports" || offer === "Playground"
          ? "SPORTS"
          : "CULTURE",
    });
  }
  if (full > 0) {
    return result("leisureFull", full, {
      kind: "highlight",
      query: { kind: "leisureSites", offer, gap: "full" },
    });
  }
  // without a full site and with at most as many without a site as without a
  // staffed theater, the rest lacks actors
  return result(
    offer === "Making music" ? "musicSchoolTeachers" : "theaterActors",
    unstaffed,
    {
      kind: "highlight",
      query: { kind: "leisureSites", offer, gap: "unstaffed" },
    },
  );
}

// the hint and action of one factor (the satisfaction tile for its weakest
// factor, the row of a factor below 50); the family factors take those of the
// weakest factor of the affected group
export function getFactorHint(
  state: GameState,
  factor: FactorReport["id"],
): FactorHint {
  const dailyLife = findFactor(state, "dailyLife");
  const build = (hint: HintText, category: BuildingCategory): FactorHint => ({
    cause: { kind: "weakestFactor", factor },
    hint,
    action: { kind: "build", category },
  });
  const detail = (hint: HintText, page: OverviewDetailPage): FactorHint => ({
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
    case "dailyLife": {
      if (dailyLife!.withoutAccess > dailyLife!.overloaded) {
        // the factor and the offers count leisure time a bit differently, so
        // the offers may lack nobody
        return getLeisureHint(state) ?? build("leisure", "SPORTS");
      }
      const { area, share } = getLargestArea(state.workforce ?? NO_WORKFORCE);
      return {
        cause: {
          kind: "dailyLife",
          free: Math.round(state.freeLaborShare ?? 0),
          area,
          share: Math.round(share),
        },
        hint: area === "construction" ? "constructionLabor" : "moreResidents",
        action: {
          kind: "detail",
          page: area === "construction" ? "construction" : "population",
        },
      };
    }
    case "groceries": {
      // the reason that most residents have (ties: no source, full, no workers)
      const gaps = state.groceryGaps;
      const reason = GROCERY_REASONS.reduce((most, candidate) =>
        gaps[candidate] > gaps[most] ? candidate : most,
      );
      const cause = { kind: "groceries", reason, count: gaps[reason] } as const;
      // workers are not built: only the first two reasons advise a supermarket
      return reason === "unstaffed"
        ? { cause }
        : { ...build("groceries", "SUPPLIES"), cause };
    }
    case "care": {
      // the reason that most residents have (ties: no center, full, no workers)
      const gaps = state.careGaps;
      const reason = CARE_REASONS.reduce((most, candidate) =>
        gaps[candidate] > gaps[most] ? candidate : most,
      );
      const cause = { kind: "care", reason, count: gaps[reason] } as const;
      // workers are not built: only the first two reasons advise a care center
      return reason === "unstaffed"
        ? { cause }
        : { ...build("care", "EDUCATION"), cause };
    }
    case "windNoise":
    case "workNoise":
    case "homeCondition":
    case "commute":
      return { cause: { kind: "weakestFactor", factor } };
    case "childrenWellBeing":
    case "retiredParentsWellBeing": {
      const weakest = findFactor(state, factor)!.weakestFactor;
      if (weakest === undefined) {
        return detail(
          factor === "childrenWellBeing" ? "children" : "parents",
          "satisfaction",
        );
      }
      const inner = getFactorHint(state, weakest);
      return inner.cause.kind === "dailyLife" ||
        inner.cause.kind === "missingOffer"
        ? inner
        : { ...inner, cause: { kind: "weakestFactor", factor } };
    }
  }
}

// the hint of the yellow construction tile: no free labor for the builders
function getBuildersHint(count: number): OverviewHint {
  return {
    cause: { kind: "waitingSites", status: "waitingForBuilders", count },
    hint: "builders",
    action: { kind: "detail", page: "satisfaction" },
  };
}

// The hint of the red construction tile: the material that most sites wait for
// (ties: order of `Resources`) and its producer: the producers that do not
// work are marked on the map, without one the build menu opens.
function getMaterialsHint(state: GameState): OverviewHint {
  const counts = new Map<SiteMaterial, number>();
  for (const { missing } of state.siteReport!.sites) {
    if (missing) {
      counts.set(missing, (counts.get(missing) ?? 0) + 1);
    }
  }
  const [material, count] = [...counts].sort(
    ([a, countA], [b, countB]) =>
      countB - countA || RESOURCE_ORDER.indexOf(a) - RESOURCE_ORDER.indexOf(b),
  )[0];
  const cause = { kind: "waitingForMaterial", material, count } as const;
  const [blocked] = getBlockedProducers(material);
  if (blocked) {
    const type = blocked.placed.building.type;
    const input =
      blocked.status === "missing-resources"
        ? getMissingInput(type, state.resources)
        : undefined;
    return {
      cause,
      hint: input ? "producerMissingInput" : "producerNoWorkers",
      producer: { type, ...(input && { input }) },
      action: {
        kind: "highlight",
        query: { kind: "producers", material },
      },
    };
  }
  const type = getProducerTypes(material)[0];
  return {
    cause,
    hint: "buildProducer",
    producer: { type },
    action: { kind: "build", category: BuildingTypes[type].category },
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

// the resource that most of the farms missing resources lack (ties: order of
// `Resources`) and the number of farms that lack it
function getMostMissingFarmResource(
  state: GameState,
): { resource: keyof Resources; count: number } | undefined {
  let best: { resource: keyof Resources; count: number } | undefined;
  for (const resource of Object.keys(emptyResources) as (keyof Resources)[]) {
    const count = state.foodProducers.filter(
      (farm) =>
        farm.status === "missing-resources" && farm.missing?.includes(resource),
    ).length;
    if (count > (best?.count ?? 0)) {
      best = { resource, count };
    }
  }
  return best;
}

// the hint of the food tile: how long the stock lasts and the first matching
// reason (farms without workers, farms missing resources, too little production)
function getFoodHint(state: GameState): OverviewHint {
  const balance = state.foodBalance;
  const weeks = Math.floor(state.resources.food / -balance);
  const count = (status: FarmStatus) =>
    state.foodProducers.filter((farm) => farm.status === status).length;
  if (count("no-workers") > 0) {
    return {
      cause: {
        kind: "food",
        weeks,
        reason: "no-workers",
        count: count("no-workers"),
      },
      hint: "foodLabor",
      action: {
        kind: "highlight",
        query: { kind: "foodProducers", status: "no-workers" },
      },
    };
  }
  const resource = getMostMissingFarmResource(state);
  if (resource) {
    return {
      cause: {
        kind: "food",
        weeks,
        reason: "missing-resources",
        count: resource.count,
        resource: resource.resource,
      },
      hint: "foodResources",
      values: { resource: resource.resource },
      action: {
        kind: "highlight",
        query: {
          kind: "foodProducers",
          status: "missing-resources",
          resource: resource.resource,
        },
      },
    };
  }
  return {
    cause: { kind: "food", weeks, reason: "short", count: Math.ceil(-balance) },
    hint: "foodShort",
    action: { kind: "build", category: "SUPPLIES" },
  };
}

// the hint of the yellow or red population tile
function getPopulationHint(state: GameState, change: number): OverviewHint {
  const { deaths, leavers } = state.populationChanges;
  if (change < 0) {
    return leavers > 0
      ? {
          cause: { kind: "hunger", change, count: leavers },
          hint: "food",
          action: { kind: "detail", page: "food" },
        }
      : { cause: { kind: "deaths", change, count: deaths } };
  }
  // yellow without a shrink: no growth is possible
  if (state.housing - state.population > 0) {
    return {
      cause: { kind: "lowSatisfaction" },
      action: { kind: "detail", page: "satisfaction" },
    };
  }
  // the tile is neutral without a site report, so it exists here
  const homes = state.siteReport!.sites.filter(
    ({ type, status }) =>
      BuildingDefinition[type].resident > 0 && status !== "finished",
  );
  const cause = {
    kind: "noHousing" as const,
    homes: homes.length,
    places: homes.reduce(
      (sum, { type }) => sum + BuildingDefinition[type].resident,
      0,
    ),
  };
  if (homes.some(({ status }) => isWaiting(status))) {
    return {
      cause,
      hint: "homesWaiting",
      action: { kind: "highlight", query: { kind: "residentialSites" } },
    };
  }
  return homes.length > 0
    ? { cause, hint: "homesBuilding" }
    : {
        cause,
        hint: "housing",
        action: { kind: "build", category: "RESIDENTIAL" },
      };
}

// the hints of the factors below 50, by factor ID
export function getFactorHints(
  state: GameState,
): Partial<Record<FactorReport["id"], FactorHint>> {
  const hints: Partial<Record<FactorReport["id"], FactorHint>> = {};
  for (const { id, score } of state.satisfactionFactors) {
    if (score < 50) {
      hints[id] = getFactorHint(state, id);
    }
  }
  return hints;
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
  const shrank = populationChange !== null && populationChange < 0;
  const populationStatus = status(
    shrank && state.populationChanges.leavers > 0,
    shrank || (populationChange !== null && state.possibleGrowth === 0),
  );
  const weakestFactor = getWeakestFactor(state);
  const satisfactionStatus = status(
    state.satisfaction < SATISFACTION_RED,
    state.satisfaction < SATISFACTION_YELLOW,
  );

  const constructionStatus = status(
    waitingForMaterials > 0,
    waitingForBuilders > 0,
  );

  const foodStatus = status(
    balance < 0 && stock / -balance < FOOD_CRITICAL_WEEKS,
    balance < 0,
  );

  const energyStatus = status(
    state.buildingsWithoutEnergy > 0,
    !noConsumers && state.energyUsed > state.energyProduced * ENERGY_USED_SHARE,
  );

  return [
    {
      id: "population",
      residents: state.population,
      citySize: state.citySize,
      change: populationChange,
      possibleGrowth: state.possibleGrowth,
      status: populationStatus,
      ...(populationStatus === "yellow" || populationStatus === "red"
        ? { hint: getPopulationHint(state, populationChange!) }
        : {}),
    },
    {
      id: "satisfaction",
      percent: state.satisfaction,
      change: satisfactionChange,
      weakestFactor,
      status: satisfactionStatus,
      ...(satisfactionStatus === "yellow" || satisfactionStatus === "red"
        ? {
            hint:
              weakestFactor === null
                ? undefined
                : getFactorHint(state, weakestFactor),
          }
        : {}),
    },
    {
      id: "food",
      balance,
      stock,
      capacity: state.capacity.food,
      status: foodStatus,
      ...(foodStatus === "yellow" || foodStatus === "red"
        ? { hint: getFoodHint(state) }
        : {}),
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
        ? { hint: getMaterialsHint(state) }
        : constructionStatus === "yellow"
          ? { hint: getBuildersHint(waitingForBuilders) }
          : {}),
    },
    {
      id: "education",
      children: school?.residents ?? 0,
      toddlers: state.toddlers,
      withoutPlace,
      status: status(withoutPlace > 0, false),
      ...(started && withoutPlace > 0
        ? { hint: getEducationHint(state, withoutPlace) }
        : {}),
    },
  ];
}
