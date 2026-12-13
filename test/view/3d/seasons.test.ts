import { expect, test } from "vitest";
import { FOREST_FLOOR_RGB } from "../../../src/view/3d/groundColors";
import { GRID_RADIUS, isOnBoard } from "../../../src/engine/board";
import {
  getForestSeasonLook,
  getSeasonGroup,
  getTileSeasonMonth,
} from "../../../src/view/3d/seasons";

const BOARD_TILES = Array.from(
  { length: 2 * GRID_RADIUS + 1 },
  (_, i) => i - GRID_RADIUS,
).flatMap((q) =>
  Array.from({ length: 2 * GRID_RADIUS + 1 }, (_, i) => ({
    q,
    r: i - GRID_RADIUS,
  })).filter((tile) => isOnBoard(tile)),
);

test("the season group is deterministic and between 0 and 3", () => {
  for (const { q, r } of BOARD_TILES) {
    const group = getSeasonGroup(q, r);
    expect(group).toBe(getSeasonGroup(q, r));
    expect([0, 1, 2, 3]).toContain(group);
  }
});

test("each season group has about a quarter of the board", () => {
  for (let group = 0; group < 4; group++) {
    const share =
      BOARD_TILES.filter(({ q, r }) => getSeasonGroup(q, r) === group).length /
      BOARD_TILES.length;
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.3);
  }
});

test("a month change spreads over four weeks, group by group", () => {
  const tileOf = (group: number) =>
    BOARD_TILES.find(({ q, r }) => getSeasonGroup(q, r) === group)!;
  const month = (week: number, group: number) => {
    const { q, r } = tileOf(group);
    return getTileSeasonMonth(week, q, r);
  };
  // week 9 is 5 March 2030, the first March week
  expect(month(9, 0)).toBe(2);
  for (const group of [1, 2, 3]) expect(month(9, group)).toBe(1);
  expect(month(10, 1)).toBe(2);
  expect(month(10, 2)).toBe(1);
  for (const group of [0, 1, 2, 3]) expect(month(12, group)).toBe(2);
  // week -1 is in December 2029
  expect(month(-1, 0)).toBe(11);
});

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
