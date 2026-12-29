import { beforeEach, expect, test } from "vitest";
import { birthTime } from "../../src/engine/calendar";
import type { GameState } from "../../src/game/game";
import { getAgeProfile } from "../../src/population/ageProfile";
import type { Resident } from "../../src/population/residents";
import { rosterOf } from "../population/rosterOf";
import { HISTORY_WEEKS } from "../../src/stats/statistics";
import {
  getStatistics,
  recordStatistics,
  resetStatistics,
} from "../../src/stats/statisticsStore";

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

function stateOf(
  week: number,
  satisfaction = 50,
  residents: Resident[] = [],
): GameState {
  return {
    week,
    population: residents.length,
    satisfaction,
    ...getAgeProfile(rosterOf(residents), week),
  } as GameState;
}

beforeEach(() => {
  resetStatistics();
});

test("nothing is recorded at the start", () => {
  expect(getStatistics()).toEqual({
    history: [],
    ageBands: [],
    lifeStageCounts: { Child: 0, Adult: 0, Retired: 0 },
    foodReports: [],
    siteReports: [],
    ecologyReports: [],
    satisfactionReports: [],
  });
});

test("site reports are kept per week and replaced", () => {
  const withSites = (week: number, sites: number) =>
    ({
      ...stateOf(week),
      siteReport: { week, sites: Array(sites).fill({}) },
    }) as GameState;
  recordStatistics(stateOf(0));
  expect(getStatistics().siteReports).toEqual([]);
  recordStatistics(withSites(1, 1));
  recordStatistics(withSites(1, 2));
  const { siteReports } = getStatistics();
  expect(siteReports).toHaveLength(1);
  expect(siteReports[0].sites).toHaveLength(2);
});

test("the ecology and satisfaction of a week are recorded and replaced per week", () => {
  const factors = [
    {
      id: "ecology",
      score: 80,
      contribution: 30,
      residents: 1,
      withoutPlace: 0,
      withoutAccess: 0,
      overloaded: 0,
      partialAccess: 0,
    },
  ] as GameState["satisfactionFactors"];
  const week = (n: number, satisfaction: number) =>
    ({
      ...stateOf(n, satisfaction),
      ecologyReport: { week: n, opening: 90, closing: 80, change: -10 },
      satisfactionFactors: factors,
    }) as unknown as GameState;
  recordStatistics(stateOf(0));
  expect(getStatistics().ecologyReports).toEqual([]);
  recordStatistics(week(1, 70));
  recordStatistics(week(1, 75));
  const { ecologyReports, satisfactionReports } = getStatistics();
  expect(ecologyReports).toHaveLength(1);
  expect(satisfactionReports).toEqual([{ week: 1, satisfaction: 75, factors }]);
  // later changes of the live factors do not reach the record
  factors[0].contribution = 0;
  expect(getStatistics().satisfactionReports[0].factors[0].contribution).toBe(
    30,
  );
});

test("food reports are kept per week, replaced and limited", () => {
  const withReport = (week: number, opening: number) =>
    ({
      ...stateOf(week),
      foodReport: { week, opening },
    }) as GameState;
  recordStatistics(stateOf(0));
  expect(getStatistics().foodReports).toEqual([]);
  recordStatistics(withReport(1, 5));
  recordStatistics(withReport(1, 6));
  expect(getStatistics().foodReports).toEqual([{ week: 1, opening: 6 }]);
  for (let week = 2; week <= HISTORY_WEEKS + 1; week++) {
    recordStatistics(withReport(week, 0));
  }
  const { foodReports } = getStatistics();
  expect(foodReports).toHaveLength(HISTORY_WEEKS);
  expect(foodReports[0].week).toBe(2);
});

test("the first record gives one history point", () => {
  recordStatistics(stateOf(0, 60, [resident(1, birthTime(0, 30, 0))]));
  expect(getStatistics().history).toEqual([
    { week: 0, population: 1, satisfaction: 60 },
  ]);
});

test("weeks 0 to 3 give four points in order", () => {
  for (let week = 0; week <= 3; week++) {
    recordStatistics(stateOf(week));
  }
  expect(getStatistics().history.map(({ week }) => week)).toEqual([0, 1, 2, 3]);
});

test("the same week twice keeps one point with the later values", () => {
  recordStatistics(stateOf(0, 40));
  recordStatistics(stateOf(1, 50));
  recordStatistics(stateOf(1, 70));
  expect(getStatistics().history).toEqual([
    { week: 0, population: 0, satisfaction: 40 },
    { week: 1, population: 0, satisfaction: 70 },
  ]);
});

test("the oldest point is dropped after HISTORY_WEEKS + 1 records", () => {
  for (let week = 0; week <= HISTORY_WEEKS; week++) {
    recordStatistics(stateOf(week));
  }
  const { history } = getStatistics();
  expect(history).toHaveLength(HISTORY_WEEKS);
  expect(history[0].week).toBe(1);
  expect(history.at(-1)!.week).toBe(HISTORY_WEEKS);
});

test("the history is a copy", () => {
  recordStatistics(stateOf(0));
  getStatistics().history.pop();
  expect(getStatistics().history).toHaveLength(1);
});

test("the age bands and life stages follow the last recorded state", () => {
  recordStatistics(
    stateOf(10, 50, [
      resident(1, birthTime(10, 2, 0)),
      resident(2, birthTime(10, 30, 0)),
      resident(3, birthTime(10, 70, 0)),
    ]),
  );
  expect(getStatistics().lifeStageCounts).toEqual({
    Child: 1,
    Adult: 1,
    Retired: 1,
  });
  expect(getStatistics().ageBands.reduce((a, b) => a + b, 0)).toBe(3);
  recordStatistics(stateOf(11, 50, [resident(4, birthTime(11, 7, 0))]));
  expect(getStatistics().ageBands).toEqual([0, 1]);
  expect(getStatistics().lifeStageCounts).toEqual({
    Child: 1,
    Adult: 0,
    Retired: 0,
  });
});
