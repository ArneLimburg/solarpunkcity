// Weekly history (pure, no React and no Babylon); the age statistics come from
// the game state (`population/ageProfile.ts`).

// the reports of a week are built by the tick in `game/weekReports.ts`
export * from "../game/weekReports";
export { AGE_BAND_YEARS } from "../population/ageProfile";

// the number of points the history keeps
export const HISTORY_WEEKS = 260;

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
