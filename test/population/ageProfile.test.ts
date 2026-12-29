import { expect, test } from "vitest";
import { birthTime } from "../../src/engine/calendar";
import { getAgeProfile as columnProfile } from "../../src/population/ageProfile";
import type { Resident } from "../../src/population/residents";
import { rosterOf } from "./rosterOf";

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

const getAgeProfile = (residents: Resident[], week: number) =>
  columnProfile(rosterOf(residents), week);

test("the age bands count per five years up to the oldest resident", () => {
  expect(getAgeProfile([], 10).ageBands).toEqual([]);
  const roster = [
    resident(1, birthTime(10, 0, 0)),
    resident(2, birthTime(10, 4, 0)),
    resident(3, birthTime(10, 5, 0)),
    resident(4, birthTime(10, 12, 0)),
  ];
  expect(getAgeProfile(roster, 10).ageBands).toEqual([2, 1, 1]);
});

test("a birthday moves a resident to the next band", () => {
  const roster = [resident(1, birthTime(10, 5, 0))];
  expect(getAgeProfile(roster, 9).ageBands).toEqual([1]);
  expect(getAgeProfile(roster, 10).ageBands).toEqual([0, 1]);
});

test("the life stage counts change with the birthdays at 18 and 65", () => {
  const roster = [
    resident(1, birthTime(10, 18, 0)),
    resident(2, birthTime(10, 65, 0)),
    resident(3, birthTime(10, 30, 0)),
  ];
  expect(getAgeProfile(roster, 9).lifeStageCounts).toEqual({
    Child: 1,
    Adult: 2,
    Retired: 0,
  });
  expect(getAgeProfile(roster, 10).lifeStageCounts).toEqual({
    Child: 0,
    Adult: 2,
    Retired: 1,
  });
});

test("the toddlers are the residents below school age", () => {
  const roster = [
    resident(1, birthTime(10, 0, 0)),
    resident(2, birthTime(10, 5, 0)),
    resident(3, birthTime(10, 6, 0)),
    resident(4, birthTime(10, 40, 0)),
  ];
  expect(getAgeProfile(roster, 10).toddlers).toBe(2);
});
