import { expect, test } from "vitest";
import { getPlace, type PlaceSources } from "../../../src/view/walking/places";

const SCHOOL = [{ q: 1, r: 1 }];
const FARM = [{ q: 2, r: 2 }];
const HOME = [{ q: 0, r: 0 }];
const sources: PlaceSources = {
  pupils: new Map([[1, "1,1"]]),
  tasks: new Map([
    [1, "2,2"],
    [2, "2,2"],
  ]),
  slots: new Map([
    ["1,1", SCHOOL],
    ["2,2", FARM],
  ]),
  assignments: new Map([
    [1, { q: 5, r: 5 }],
    [2, { q: 5, r: 5 }],
    [3, { q: 5, r: 5 }],
  ]),
  homes: new Map([
    [1, HOME],
    [2, HOME],
    [3, HOME],
    [4, HOME],
  ]),
};

test("the place is the first that applies: school, work, leisure, home, nowhere", () => {
  expect(getPlace(1, sources)).toEqual({
    kind: "school",
    key: "1,1",
    tiles: SCHOOL,
  });
  expect(getPlace(2, sources)).toEqual({
    kind: "work",
    key: "2,2",
    tiles: FARM,
  });
  expect(getPlace(3, sources)).toEqual({
    kind: "leisure",
    key: "5,5",
    tiles: [{ q: 5, r: 5 }],
  });
  expect(getPlace(4, sources)).toEqual({ kind: "home", tiles: HOME });
  expect(getPlace(5, sources)).toEqual({ kind: "none", tiles: [] });
});
