import { expect, test } from "vitest";
import { getFootprint } from "../../src/engine/board";
import {
  getNoisePenalty,
  getNoisePenaltyAtDistance,
} from "../../src/population/noise";

const home = [{ q: 0, r: 0 }];

test.each([
  [1, 20],
  [2, 20],
  [3, 10],
  [4, 10],
  [5, 0],
  [9, 0],
])("a turbine at distance %i costs %i points", (distance, points) => {
  expect(getNoisePenaltyAtDistance(distance)).toBe(points);
  expect(getNoisePenalty(home, [{ q: distance, r: 0 }])).toBe(points);
});

test("only the nearest turbine counts", () => {
  expect(
    getNoisePenalty(home, [
      { q: 4, r: 0 },
      { q: -2, r: 0 },
      { q: 0, r: 3 },
    ]),
  ).toBe(20);
});

test("without a turbine there is no penalty", () => {
  expect(getNoisePenalty(home, [])).toBe(0);
});

test("the tile of a large building closest to the turbine counts", () => {
  const tiles = getFootprint({ q: 0, r: 0 }, 1);
  // 5 from the center, but 4 from the nearest tile
  expect(getNoisePenalty(tiles, [{ q: 5, r: 0 }])).toBe(10);
  // 3 from the center, but 2 from the nearest tile
  expect(getNoisePenalty(tiles, [{ q: 3, r: 0 }])).toBe(20);
  expect(getNoisePenalty(tiles, [{ q: 6, r: 0 }])).toBe(0);
});
