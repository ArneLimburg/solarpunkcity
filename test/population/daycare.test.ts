import { expect, test } from "vitest";
import {
  assignDaycarePlaces,
  getDaycareWorkersNeeded,
  getLookedAfter,
  getParentsAtHome,
  isDaycareAge,
  type DaycareChild,
  type DaycarePlace,
  type SmallChild,
} from "../../src/population/daycare";

test.each([
  [1, 1],
  [8, 1],
  [9, 2],
  [80, 10],
  [81, 10],
])("%i children need %i workers", (children, workers) => {
  expect(getDaycareWorkersNeeded(children, 10)).toBe(workers);
});

test("nobody is needed without children", () => {
  expect(getDaycareWorkersNeeded(0, 10)).toBe(0);
});

test("a worker looks after the first 8 children", () => {
  const ids = Array.from({ length: 20 }, (_, i) => i);
  expect(getLookedAfter(ids, 2)).toEqual(ids.slice(0, 16));
  expect(getLookedAfter(ids, 0)).toEqual([]);
});

test.each([
  [0, false],
  [1, true],
  [5, true],
  [6, false],
])("a child aged %i has a daycare age: %s", (age, result) => {
  expect(isDaycareAge(age)).toBe(result);
});

const child = (id: number, options: string[]): DaycareChild<string> => ({
  id,
  birthDate: -id, // the higher the ID, the older
  options,
});

test("the 81st child has no place without a second daycare", () => {
  const children = Array.from({ length: 81 }, (_, i) => child(i + 1, ["a"]));
  const { assigned, places } = assignDaycarePlaces(
    children,
    new Map(),
    ["a"],
    3,
  );
  expect(assigned.get("a")).toHaveLength(80);
  expect(assigned.get("a")).not.toContain(1); // the youngest
  expect(places.has(1)).toBe(false);
});

test("the children go to the nearest daycare with room, the oldest first", () => {
  const children = Array.from({ length: 81 }, (_, i) =>
    child(i + 1, ["a", "b"]),
  );
  const { assigned } = assignDaycarePlaces(children, new Map(), ["a", "b"], 3);
  expect(assigned.get("a")).toHaveLength(80);
  expect(assigned.get("b")).toEqual([1]);
});

test("a child keeps its place when a nearer daycare opens", () => {
  const kept = new Map<number, DaycarePlace<string>>([
    [1, { site: "far", since: 1 }],
  ]);
  const { assigned, places } = assignDaycarePlaces(
    [child(1, ["near", "far"])],
    kept,
    ["near", "far"],
    5,
  );
  expect(assigned.get("far")).toEqual([1]);
  expect(assigned.get("near")).toEqual([]);
  expect(places.get(1)).toEqual({ site: "far", since: 1 });
});

test("a child loses its place when the daycare is out of reach", () => {
  const kept = new Map<number, DaycarePlace<string>>([
    [1, { site: "far", since: 1 }],
  ]);
  const { places } = assignDaycarePlaces(
    [child(1, ["near"])],
    kept,
    ["near", "far"],
    5,
  );
  expect(places.get(1)).toEqual({ site: "near", since: 5 });
});

test("kept places come first, the longest-held first", () => {
  const kept = new Map<number, DaycarePlace<string>>([
    [2, { site: "a", since: 4 }],
    [3, { site: "a", since: 1 }],
  ]);
  const { assigned } = assignDaycarePlaces(
    [child(1, ["a"]), child(2, ["a"]), child(3, ["a"])],
    kept,
    ["a"],
    6,
  );
  expect(assigned.get("a")).toEqual([3, 2, 1]);
});

const small = (
  id: number,
  age: number,
  parentIds: number[],
  birthDate = -age,
): SmallChild => ({ id, age, parentIds, birthDate });

const adults = (...ids: number[]) => new Map(ids.map((id) => [id, 30]));

test("a child under 1 keeps one parent at home", () => {
  const atHome = getParentsAtHome(
    [small(10, 0, [1, 2])],
    adults(1, 2),
    new Set(),
  );
  expect([...atHome]).toEqual([1]); // even: the lower ID
});

test("the ID of the youngest child decides which parent stays", () => {
  const odd = getParentsAtHome([small(11, 0, [2, 1])], adults(1, 2), new Set());
  expect([...odd]).toEqual([2]);
  // the sort is numeric: 9 comes before 10
  const numeric = getParentsAtHome(
    [small(12, 0, [10, 9])],
    adults(9, 10),
    new Set(),
  );
  expect([...numeric]).toEqual([9]);
});

test.each([
  [0, false, true],
  [1, false, true],
  [1, true, false],
  [5, false, true],
  [5, true, false],
  [6, false, false],
])(
  "a child aged %i, looked after: %s, keeps a parent at home: %s",
  (age, looked, home) => {
    const atHome = getParentsAtHome(
      [small(10, age, [1, 2])],
      adults(1, 2),
      new Set(looked ? [10] : []),
    );
    expect(atHome.size).toBe(home ? 1 : 0);
  },
);

test("two small children keep one parent at home, not two", () => {
  const atHome = getParentsAtHome(
    [small(10, 0, [1, 2]), small(11, 3, [1, 2], -3)],
    adults(1, 2),
    new Set(),
  );
  expect([...atHome]).toEqual([1]); // child 10 is the youngest: even
  const swapped = getParentsAtHome(
    [small(11, 3, [1, 2], -3), small(10, 0, [1, 2])],
    adults(1, 2),
    new Set(),
  );
  expect([...swapped]).toEqual([1]);
});

test("of twins the lower ID counts", () => {
  const atHome = getParentsAtHome(
    [small(11, 0, [1, 2], -5), small(10, 0, [1, 2], -5)],
    adults(1, 2),
    new Set(),
  );
  expect([...atHome]).toEqual([1]);
  const reversed = getParentsAtHome(
    [small(10, 0, [1, 2], -5), small(11, 0, [1, 2], -5)],
    adults(1, 2),
    new Set(),
  );
  expect([...reversed]).toEqual([1]);
});

test("a single parent stays at home", () => {
  const atHome = getParentsAtHome([small(11, 0, [7])], adults(7), new Set());
  expect([...atHome]).toEqual([7]);
});

test("a parent who left is not counted", () => {
  const atHome = getParentsAtHome([small(11, 0, [7, 8])], adults(8), new Set());
  expect([...atHome]).toEqual([8]);
});

test("nobody stays at home if one parent is retired", () => {
  const ages = new Map([
    [1, 30],
    [2, 65],
  ]);
  expect(getParentsAtHome([small(10, 0, [1, 2])], ages, new Set()).size).toBe(
    0,
  );
});

test("nobody stays at home for a child without parents in the settlement", () => {
  expect(getParentsAtHome([small(10, 0, [])], adults(), new Set()).size).toBe(
    0,
  );
  expect(
    getParentsAtHome([small(10, 0, [4, 5])], adults(1), new Set()).size,
  ).toBe(0);
});
