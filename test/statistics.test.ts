import { beforeEach, expect, test, vi } from "vitest";
import { birthTime } from "../src/calendar";
import {
  getAgeBands,
  getLifeStageCounts,
  HISTORY_WEEKS,
  recordWeek,
  type HistoryPoint,
} from "../src/statistics";
import type { Resident } from "../src/settlers";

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

beforeEach(() => {
  vi.resetModules();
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

test("a new game starts with week 0 only; reading adds no points", async () => {
  const game = await import("../src/game");
  const state = game.getState();
  expect(state.history).toEqual([
    {
      week: 0,
      population: state.population,
      satisfaction: state.satisfaction,
    },
  ]);
  game.getState();
  expect(game.getState().history).toHaveLength(1);
});

test("one point per completed week; week 0 drops after 261 weeks", async () => {
  const game = await import("../src/game");
  game.calculateWeek();
  expect(game.getState().history.map(({ week }) => week)).toEqual([0, 1]);
  for (let week = 2; week <= HISTORY_WEEKS + 1; week++) {
    game.calculateWeek();
  }
  const { history, ageBands, lifeStageCounts, population } = game.getState();
  expect(history).toHaveLength(HISTORY_WEEKS);
  expect(history[0].week).toBe(2);
  expect(history.at(-1)!.week).toBe(HISTORY_WEEKS + 1);
  expect(ageBands.reduce((sum, count) => sum + count, 0)).toBe(population);
  expect(Object.values(lifeStageCounts).reduce((a, b) => a + b, 0)).toBe(
    population,
  );
}, 60000);
