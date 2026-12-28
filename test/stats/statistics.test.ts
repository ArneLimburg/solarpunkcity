import { expect, test } from "vitest";
import {
  HISTORY_WEEKS,
  recordWeek,
  type HistoryPoint,
} from "../../src/stats/statistics";

const point = (week: number): HistoryPoint => ({
  week,
  population: 2,
  satisfaction: 50,
});

test("recordWeek appends a point and keeps the latest HISTORY_WEEKS", () => {
  let history: HistoryPoint[] = [];
  for (let week = 0; week <= HISTORY_WEEKS; week++) {
    history = recordWeek(history, point(week));
  }
  expect(history).toHaveLength(HISTORY_WEEKS);
  expect(history[0].week).toBe(1);
  expect(history.at(-1)!.week).toBe(HISTORY_WEEKS);
});
