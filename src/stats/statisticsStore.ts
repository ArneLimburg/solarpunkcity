import type { GameState } from "../game/game";
import type { LifeStage } from "../population/lifeStages";
import type { FactorReport } from "../population/satisfaction";
import {
  getAgeBands,
  getLifeStageCounts,
  HISTORY_WEEKS,
  recordWeek,
  type ConstructionWeekReport,
  type EcologyReport,
  type FoodReport,
  type HistoryPoint,
} from "./statistics";

// Records what the weekly tick produced and keeps the history (pure, no React
// and no Babylon); the game rules know nothing about it.

export type Statistics = {
  history: HistoryPoint[]; // latest weeks, oldest first, week 0 = founding
  ageBands: number[]; // residents per five-year band of the last recorded state
  lifeStageCounts: Record<LifeStage, number>;
  foodReports: FoodReport[]; // latest weeks, oldest first, recorded values
  siteReports: ConstructionWeekReport[]; // latest weeks, oldest first
  ecologyReports: EcologyReport[]; // latest weeks, oldest first
  satisfactionReports: SatisfactionWeek[]; // latest weeks, oldest first
};

// the satisfaction of a completed week with its factors as computed then
export type SatisfactionWeek = {
  week: number;
  satisfaction: number;
  factors: FactorReport[];
};

// the report of the week appended; the same week again replaces it
function keepWeek<T extends { week: number }>(reports: T[], report: T): T[] {
  return [...reports.filter(({ week }) => week !== report.week), report].slice(
    -HISTORY_WEEKS,
  );
}

let siteReports: ConstructionWeekReport[] = [];
let ecologyReports: EcologyReport[] = [];
let satisfactionReports: SatisfactionWeek[] = [];
let foodReports: FoodReport[] = [];
let history: HistoryPoint[] = [];
let ageBands: number[] = [];
let lifeStageCounts: Record<LifeStage, number> = {
  Child: 0,
  Adult: 0,
  Retired: 0,
};

// records the state of a completed week; the same week again replaces its point
export function recordStatistics(state: GameState) {
  const point: HistoryPoint = {
    week: state.week,
    population: state.population,
    satisfaction: state.satisfaction,
  };
  const kept = history.filter(({ week }) => week !== state.week);
  history = recordWeek(kept, point);
  if (state.siteReport) {
    siteReports = [
      ...siteReports.filter(({ week }) => week !== state.week),
      state.siteReport,
    ].slice(-HISTORY_WEEKS);
  }
  if (state.foodReport) {
    foodReports = keepWeek(foodReports, state.foodReport);
  }
  if (state.ecologyReport) {
    ecologyReports = keepWeek(ecologyReports, state.ecologyReport);
    satisfactionReports = keepWeek(satisfactionReports, {
      week: state.week,
      satisfaction: state.satisfaction,
      factors: state.satisfactionFactors.map((factor) => ({ ...factor })),
    });
  }
  ageBands = getAgeBands(state.residents, state.week);
  lifeStageCounts = getLifeStageCounts(state.residents, state.week);
}

export function getStatistics(): Statistics {
  return {
    history: [...history],
    ageBands: [...ageBands],
    lifeStageCounts: { ...lifeStageCounts },
    foodReports: [...foodReports],
    siteReports: [...siteReports],
    ecologyReports: [...ecologyReports],
    satisfactionReports: [...satisfactionReports],
  };
}

export function resetStatistics() {
  siteReports = [];
  ecologyReports = [];
  satisfactionReports = [];
  foodReports = [];
  history = [];
  ageBands = [];
  lifeStageCounts = { Child: 0, Adult: 0, Retired: 0 };
}
