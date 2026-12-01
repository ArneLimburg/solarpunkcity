import { ageInWeek } from "./calendar";
import type { HexCoordinates } from "./board";
import type { BuildingType } from "./gameDefinitions";
import { getLifeStage, type FoodDemandRow, type LifeStage } from "./lifeStages";
import type { Resident } from "./residents";

// Weekly history and age statistics (pure, no React and no Babylon).

// the number of points the history keeps
export const HISTORY_WEEKS = 260;
// the width of an age band in years
export const AGE_BAND_YEARS = 5;

export type HistoryPoint = {
  week: number; // completed weekly ticks, 0 for the founding population
  population: number;
  satisfaction: number; // 0-100
};

// the history with the point appended; only the latest HISTORY_WEEKS points stay
export function recordWeek(
  history: HistoryPoint[],
  point: HistoryPoint,
): HistoryPoint[] {
  return [...history, point].slice(-HISTORY_WEEKS);
}

// food produced by one building type in the week
export type FoodProduction = { type: BuildingType; amount: number };

// The food of a completed week: opening + production - consumed - lost =
// closing. `consumed.byStage` is only there when everyone was fed; in a hunger
// week the stock is eaten up and only the pooled total is known.
export type FoodReport = {
  week: number; // completed weekly ticks
  opening: number;
  production: FoodProduction[];
  demand: Record<LifeStage, FoodDemandRow>;
  consumed: { total: number; byStage?: Record<LifeStage, number> };
  unmet: number;
  lost: number; // above the storage capacity
  closing: number;
};

export function buildFoodReport(input: {
  week: number;
  opening: number;
  production: FoodProduction[];
  demand: Record<LifeStage, FoodDemandRow>;
  closing: number;
}): FoodReport {
  const { week, opening, production, demand, closing } = input;
  const produced = production.reduce((sum, { amount }) => sum + amount, 0);
  const available = opening + produced;
  const needed =
    demand.Child.demand + demand.Adult.demand + demand.Retired.demand;
  const fed = available >= needed;
  const total = fed ? needed : available;
  return {
    week,
    opening,
    production,
    demand,
    consumed: {
      total,
      ...(fed && {
        byStage: {
          Child: demand.Child.demand,
          Adult: demand.Adult.demand,
          Retired: demand.Retired.demand,
        },
      }),
    },
    unmet: needed - total,
    lost: available - total - closing,
    closing,
  };
}

export type SiteStatus =
  | "working"
  | "waitingForBuilders"
  | "waitingForMaterials"
  | "finished";

// the order of the groups in the construction section
export const SITE_STATUSES: SiteStatus[] = [
  "working",
  "waitingForBuilders",
  "waitingForMaterials",
  "finished",
];

// a construction site in a completed week; the ID is the placement sequence of
// the placed building, which tells two sites of the same type apart
export type SiteReport = {
  id: number;
  type: BuildingType;
  center: HexCoordinates;
  percent: number; // completed work at the end of the week, rounded down
  builders: number;
  status: SiteStatus;
};

// every construction site of a completed week
export type ConstructionWeekReport = { week: number; sites: SiteReport[] };

// the number of sites per status
export function countSitesByStatus(
  sites: SiteReport[],
): Record<SiteStatus, number> {
  const counts: Record<SiteStatus, number> = {
    working: 0,
    waitingForBuilders: 0,
    waitingForMaterials: 0,
    finished: 0,
  };
  for (const { status } of sites) {
    counts[status]++;
  }
  return counts;
}

// the residents per five-year band (index 0: 0-4, 1: 5-9, …) up to the oldest
// resident; empty without residents
export function getAgeBands(roster: Resident[], week: number): number[] {
  const bands: number[] = [];
  for (const { birthDate } of roster) {
    const band = Math.floor(ageInWeek(birthDate, week) / AGE_BAND_YEARS);
    while (bands.length <= band) {
      bands.push(0);
    }
    bands[band]++;
  }
  return bands;
}

export function getLifeStageCounts(
  roster: Resident[],
  week: number,
): Record<LifeStage, number> {
  const counts: Record<LifeStage, number> = { Child: 0, Adult: 0, Retired: 0 };
  for (const { birthDate } of roster) {
    counts[getLifeStage(ageInWeek(birthDate, week))]++;
  }
  return counts;
}
