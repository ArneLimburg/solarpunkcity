import { expect, test } from "vitest";
import { FOREST_FLOOR_RGB } from "../src/groundColors";
import { getForestSeasonLook } from "../src/seasons";

const CONIFER = [0.1, 0.4, 0.2];
const DECIDUOUS = [0.45, 0.75, 0.3];
const SNOWY = [0.75, 0.85, 0.8];
const AUTUMN = [0.35, 0.3, 0.15];

test.each([0, 1, 11])("month %i is winter: bare, snowy conifers, snow", (m) => {
  const look = getForestSeasonLook(m);
  expect(look.deciduous).toBeNull();
  expect(look.conifer).toEqual(SNOWY);
  expect(look.snow).toBe(true);
});

test("March is bare with an early spring floor", () => {
  expect(getForestSeasonLook(2)).toEqual({
    deciduous: null,
    conifer: CONIFER,
    floor: [0.28, 0.38, 0.18],
    snow: false,
  });
});

test("April has light green crowns", () => {
  expect(getForestSeasonLook(3)).toEqual({
    deciduous: [0.6, 0.85, 0.4],
    conifer: CONIFER,
    floor: FOREST_FLOOR_RGB,
    snow: false,
  });
});

test.each([4, 5, 6, 7])("month %i is summer", (m) => {
  expect(getForestSeasonLook(m)).toEqual({
    deciduous: DECIDUOUS,
    conifer: CONIFER,
    floor: FOREST_FLOOR_RGB,
    snow: false,
  });
});

test("September has yellow-green crowns", () => {
  expect(getForestSeasonLook(8)).toEqual({
    deciduous: [0.7, 0.72, 0.25],
    conifer: CONIFER,
    floor: FOREST_FLOOR_RGB,
    snow: false,
  });
});

test("October is orange with an autumn floor", () => {
  expect(getForestSeasonLook(9)).toEqual({
    deciduous: [0.85, 0.5, 0.15],
    conifer: CONIFER,
    floor: AUTUMN,
    snow: false,
  });
});

test("November is brown with an autumn floor", () => {
  expect(getForestSeasonLook(10)).toEqual({
    deciduous: [0.55, 0.35, 0.15],
    conifer: CONIFER,
    floor: AUTUMN,
    snow: false,
  });
});
