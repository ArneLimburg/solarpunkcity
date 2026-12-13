import { ageInWeek } from "../engine/calendar";
import { getLifeStage, type LifeStage } from "../population/lifeStages";
import type { Resident } from "../population/residents";

// Weekly history and age statistics (pure, no React and no Babylon).

// the reports of a week are built by the tick in `game/weekReports.ts`
export * from "../game/weekReports";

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
