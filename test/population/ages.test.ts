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

import { getAge, getBirthdays } from "../../src/population/ages";
import { ageInWeek, birthTime } from "../../src/engine/calendar";
import type { Resident } from "../../src/population/residents";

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
  const residents = [
    resident(1, birthTime(week, 20, 0)),
    resident(2, birthTime(week, 20, 100)),
    resident(3, birthTime(week, 20, 200)),
    resident(4, birthTime(week, 20, 300)),
  ];
  // every resident has exactly one birthday in the weeks of a year
  const year = Array.from({ length: 53 }, (_, i) => week + i).flatMap((w) =>
    getBirthdays(residents, w).map(({ id }) => id),
  );
  expect(year.sort()).toEqual([1, 2, 3, 4]);
});
