import type { GameState } from "./game";
import type { LifeStage } from "./lifeStages";
import {
  getAgeBands,
  getLifeStageCounts,
  HISTORY_WEEKS,
  recordWeek,
  type ConstructionWeekReport,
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
};

let siteReports: ConstructionWeekReport[] = [];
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
    foodReports = [
      ...foodReports.filter(({ week }) => week !== state.week),
      state.foodReport,
    ].slice(-HISTORY_WEEKS);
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
  };
}

export function resetStatistics() {
  siteReports = [];
  foodReports = [];
  history = [];
  ageBands = [];
  lifeStageCounts = { Child: 0, Adult: 0, Retired: 0 };
}
