import { expect, test } from "vitest";
import { birthTime } from "../../../src/engine/calendar";
import {
  CHILD_SCALE,
  SILVER_HAIR,
  WHITE_HAIR,
  HAIR_COLORS,
  getAppearance,
} from "../../../src/view/3d/settlerAppearance";

const week = 100;
const born = (id: number, age: number) => ({
  id,
  birthDate: birthTime(week, age, 0),
});

test("a child is smaller and has no hair cap, up to the age of 17", () => {
  expect(getAppearance(born(1, 8), week)).toEqual({ scale: CHILD_SCALE });
  expect(getAppearance(born(2, 17), week)).toEqual({ scale: CHILD_SCALE });
  expect(CHILD_SCALE).toBe(0.65);
});

test("an adult has full size and no hair cap, from 18 to 64", () => {
  expect(getAppearance(born(1, 18), week)).toEqual({ scale: 1 });
  expect(getAppearance(born(1, 64), week)).toEqual({ scale: 1 });
});

test("a retiree from 65 on wears a silver cap for an even ID and a white one for an odd ID", () => {
  expect(getAppearance(born(2, 65), week)).toEqual({
    scale: 1,
    hair: "silver",
  });
  expect(getAppearance(born(3, 70), week)).toEqual({
    scale: 1,
    hair: "white",
  });
  expect(HAIR_COLORS).toEqual({ silver: SILVER_HAIR, white: WHITE_HAIR });
  expect(SILVER_HAIR).toBe("#b8b8b8");
  expect(WHITE_HAIR).toBe("#ececec");
});

test("the appearance follows the week of the birthday", () => {
  const resident = born(2, 17);
  expect(getAppearance(resident, week).scale).toBe(CHILD_SCALE);
  expect(getAppearance(resident, week + 60).scale).toBe(1);
});
