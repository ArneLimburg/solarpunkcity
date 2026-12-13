import { expect, test } from "vitest";
import {
  REGROWTH_WEEKS,
  SAPLING_WEEKS,
  STANDS_PER_TILE,
  cutStands,
  freshlyCut,
  getForestEcology,
  getMatureStands,
  getStandState,
  type StandTile,
} from "../../src/engine/forestStands";

test("an untouched tile has three mature stands", () => {
  const tile: StandTile = {};
  expect(STANDS_PER_TILE).toBe(3);
  expect(getMatureStands(tile, 0)).toBe(3);
  expect(getStandState(tile, 5)).toEqual({
    mature: 3,
    saplings: 0,
    timers: [],
  });
});

test("a cut stand is a sapling at week 8 and mature at week 26", () => {
  const tile: StandTile = {};
  expect(cutStands(tile, 10, 1)).toBe(1);
  expect(tile.cutWeeks).toEqual([10]);
  expect(getStandState(tile, 10)).toEqual({
    mature: 2,
    saplings: 0,
    timers: [26],
  });
  expect(getStandState(tile, 10 + SAPLING_WEEKS - 1).saplings).toBe(0);
  expect(getStandState(tile, 10 + SAPLING_WEEKS)).toEqual({
    mature: 2,
    saplings: 1,
    timers: [18],
  });
  expect(getMatureStands(tile, 10 + REGROWTH_WEEKS - 1)).toBe(2);
  expect(getMatureStands(tile, 10 + REGROWTH_WEEKS)).toBe(3);
});

test("stands of one tile cut in different weeks mature independently", () => {
  const tile: StandTile = {};
  cutStands(tile, 0, 1);
  cutStands(tile, 5, 1);
  expect(getStandState(tile, 20)).toEqual({
    mature: 1,
    saplings: 2,
    timers: [6, 11],
  });
  expect(getMatureStands(tile, 26)).toBe(2);
  expect(getMatureStands(tile, 30)).toBe(2);
  expect(getMatureStands(tile, 31)).toBe(3);
});

test("only mature stands are cut and regrown stands can be cut again", () => {
  const tile: StandTile = {};
  expect(cutStands(tile, 0, 5)).toBe(3);
  expect(cutStands(tile, 1, 1)).toBe(0);
  expect(cutStands(tile, 26, 2)).toBe(2);
  expect(tile.cutWeeks).toEqual([26, 26]);
  expect(getMatureStands(tile, 26)).toBe(1);
});

test("freshly cut stands and the ecology of a forest tile", () => {
  expect(freshlyCut(7)).toEqual([7, 7, 7]);
  expect(getForestEcology(0)).toBe(0.5);
  expect(getForestEcology(3)).toBe(1);
  expect(getForestEcology(1.5)).toBe(0.75);
});
