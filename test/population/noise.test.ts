import { expect, test } from "vitest";
import { getFootprint } from "../../src/engine/board";
import {
  getNoisePenalty,
  getNoisePenaltyAtDistance,
  getWorkNoise,
  getWorkNoisePenalty,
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

test.each([
  [1, 10],
  [2, 10],
  [3, 5],
  [4, 5],
  [5, 0],
])(
  "a workplace at distance %i costs %i points per worker",
  (distance, points) => {
    expect(getWorkNoisePenalty(home, [{ q: distance, r: 0 }])).toBe(points);
    expect(
      getWorkNoise([{ tiles: home, workers: 4 }], [{ q: distance, r: 0 }]),
    ).toEqual({ workers: points > 0 ? 4 : 0, points: 4 * points });
  },
);

test("work noise sums workers times penalty and ignores empty workplaces", () => {
  const slots = [
    { tiles: [{ q: 1, r: 0 }], workers: 10 },
    { tiles: [{ q: 3, r: 0 }], workers: 2 },
    { tiles: [{ q: 1, r: 1 }], workers: 0 },
    { tiles: [{ q: 8, r: 0 }], workers: 5 },
  ];
  expect(getWorkNoise(slots, [{ q: 0, r: 0 }])).toEqual({
    workers: 12,
    points: 110,
  });
  expect(getWorkNoise(slots, [])).toEqual({ workers: 0, points: 0 });
});

test("the tile of a large workplace closest to the turbine counts", () => {
  const tiles = getFootprint({ q: 0, r: 0 }, 1);
  expect(getWorkNoisePenalty(tiles, [{ q: 3, r: 0 }])).toBe(10);
});
