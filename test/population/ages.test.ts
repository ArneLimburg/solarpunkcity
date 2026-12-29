import { beforeEach, expect, test, vi } from "vitest";

const calls = vi.hoisted(() => ({ ageInWeek: 0 }));

vi.mock("../../src/engine/calendar", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../src/engine/calendar")>();
  return {
    ...original,
    ageInWeek: (...args: Parameters<typeof original.ageInWeek>) => {
      calls.ageInWeek++;
      return original.ageInWeek(...args);
    },
  };
});

import { getAge, getAges, getBirthdaySlots } from "../../src/population/ages";
import { ageInWeek, birthTime } from "../../src/engine/calendar";
import { updateResident, type Resident } from "../../src/population/residents";
import { rosterOf } from "./rosterOf";

function resident(id: number, birthDate: number): Resident {
  return { id, birthDate } as Resident;
}

beforeEach(() => {
  calls.ageInWeek = 0;
});

test("the age of a resident is computed once per week", () => {
  const anna = resident(1, birthTime(0, 30, 10));
  expect(getAge(anna, 500)).toBe(ageInWeek(anna.birthDate, 500));
  calls.ageInWeek = 0;
  getAge(anna, 500);
  getAge(anna, 500);
  expect(calls.ageInWeek).toBe(0);
  getAge(anna, 501);
  expect(calls.ageInWeek).toBe(1);
});

test("a changed birth date is not read from a stale entry", () => {
  const before = resident(7, birthTime(0, 30, 10));
  const age = getAge(before, 600);
  const after = resident(7, birthTime(0, 10, 10));
  expect(getAge(after, 600)).toBe(age - 20);
});

test("only the weeks around the current one are kept", () => {
  const anna = resident(1, birthTime(0, 30, 10));
  getAge(anna, 700);
  getAge(anna, 710);
  calls.ageInWeek = 0;
  getAge(anna, 700);
  expect(calls.ageInWeek).toBe(1);
});

test("birthdays are the residents who are older than in the week before", () => {
  const week = 800;
  const roster = rosterOf([
    resident(1, birthTime(week, 20, 0)),
    resident(2, birthTime(week, 20, 100)),
    resident(3, birthTime(week, 20, 200)),
    resident(4, birthTime(week, 20, 300)),
  ]);
  // every resident has exactly one birthday in the weeks of a year
  const year = Array.from({ length: 53 }, (_, i) => week + i).flatMap((w) =>
    getBirthdaySlots(roster, w).map((slot) => roster.ids[slot]),
  );
  expect(year.sort()).toEqual([1, 2, 3, 4]);
});

test("the age column equals ageInWeek and is computed once per week", () => {
  const roster = rosterOf([
    resident(1, birthTime(0, 30, 10)),
    resident(2, birthTime(0, 70, 200)),
  ]);
  const ages = getAges(roster, 900);
  expect([...roster.order].map((slot) => ages[slot])).toEqual(
    [...roster.order].map((slot) => ageInWeek(roster.birthDates[slot], 900)),
  );
  calls.ageInWeek = 0;
  expect(getAges(roster, 900)).toBe(ages);
  expect(calls.ageInWeek).toBe(0);
  // a changed birth date is not read from the kept column
  updateResident(roster, 1, { birthDate: birthTime(0, 10, 10) });
  expect(getAges(roster, 900)[roster.order[0]]).toBe(
    ages[roster.order[0]] - 20,
  );
  // other weeks far away drop the kept columns
  getAges(roster, 910);
  getAges(roster, 950);
  calls.ageInWeek = 0;
  getAges(roster, 900);
  expect(calls.ageInWeek).toBe(2);
});
