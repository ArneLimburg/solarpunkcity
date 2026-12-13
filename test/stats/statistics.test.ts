import { expect, test } from "vitest";
import { birthTime } from "../../src/engine/calendar";
import {
  getAgeBands,
  getLifeStageCounts,
  HISTORY_WEEKS,
  recordWeek,
  type HistoryPoint,
} from "../../src/stats/statistics";
import type { Resident } from "../../src/population/residents";

function resident(id: number, birthDate: number): Resident {
  return {
    id,
    clothing: "#ffffff",
    skin: "#f5deb3",
    hobby: "Gardening",
    name: `Resident ${id}`,
    age: 0,
    birthDate,
    parentIds: [],
    schoolWeeks: 0,
  };
}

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

test("the age bands count per five years up to the oldest resident", () => {
  expect(getAgeBands([], 10)).toEqual([]);
  const roster = [
    resident(1, birthTime(10, 0, 0)),
    resident(2, birthTime(10, 4, 0)),
    resident(3, birthTime(10, 5, 0)),
    resident(4, birthTime(10, 12, 0)),
  ];
  expect(getAgeBands(roster, 10)).toEqual([2, 1, 1]);
});

test("a birthday moves a resident to the next band", () => {
  const roster = [resident(1, birthTime(10, 5, 0))];
  expect(getAgeBands(roster, 9)).toEqual([1]);
  expect(getAgeBands(roster, 10)).toEqual([0, 1]);
});

test("the life stage counts change with the birthdays at 18 and 65", () => {
  const roster = [
    resident(1, birthTime(10, 18, 0)),
    resident(2, birthTime(10, 65, 0)),
    resident(3, birthTime(10, 30, 0)),
  ];
  expect(getLifeStageCounts(roster, 9)).toEqual({
    Child: 1,
    Adult: 2,
    Retired: 0,
  });
  expect(getLifeStageCounts(roster, 10)).toEqual({
    Child: 0,
    Adult: 2,
    Retired: 1,
  });
});
