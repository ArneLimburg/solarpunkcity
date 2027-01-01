import { beforeEach, expect, test, vi } from "vitest";
import type { HexCoordinates } from "../../src/engine/board";
import { birthTime } from "../../src/engine/calendar";
import type { Resident } from "../../src/population/residents";
import { rosterOf } from "./rosterOf";

let board: typeof import("../../src/engine/board");
let definitions: typeof import("../../src/engine/gameDefinitions");
let meals: typeof import("../../src/population/meals");
let lifeStages: typeof import("../../src/population/lifeStages");
let reach: typeof import("../../src/population/reach");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  definitions = await import("../../src/engine/gameDefinitions");
  meals = await import("../../src/population/meals");
  lifeStages = await import("../../src/population/lifeStages");
  reach = await import("../../src/population/reach");
});

const HOME = { q: 0, r: 0 };
// open land: a tile k hexes away on this line is 2k steps away
const at = (k: number): HexCoordinates => ({ q: k, r: -k });

function home(
  id: number,
  amount: number,
  extra: Partial<import("../../src/population/meals").MealHome> = {},
): import("../../src/population/meals").MealHome {
  return {
    id,
    center: id === 1 ? HOME : { q: -id, r: 0 },
    demands: [{ reach: reach.WALK_REACH, amount }],
    ...extra,
  };
}

function source(
  id: number,
  type: import("../../src/engine/gameDefinitions").BuildingType,
  center: HexCoordinates,
  stock: number,
): import("../../src/population/meals").MealSource {
  return { id, type, center, stock };
}

function plan(input: Partial<import("../../src/population/meals").MealInput>) {
  return meals.planMeals({
    homes: [],
    sources: [],
    remainder: 0,
    homeless: 0,
    ...input,
  });
}

test("a farm within reach feeds before a supermarket", () => {
  const result = plan({
    homes: [home(1, 3)],
    sources: [
      source(10, "Supermarket", at(1), 100),
      source(11, "Farm", at(3), 100),
    ],
  });
  expect(result.taken.get(11)).toBe(3);
  expect(result.taken.has(10)).toBe(false);
  expect(result.total).toBe(3);
  expect(result.unfed.size).toBe(0);
});

test("a camp feeds its own home first, then the nearest farm", () => {
  const result = plan({
    homes: [home(1, 5, { campId: 12 })],
    sources: [
      source(11, "OrganicHomestead", at(1), 100),
      source(12, "SettlersCamp", at(2), 2),
      source(13, "Farm", at(4), 100),
    ],
  });
  expect(result.taken.get(12)).toBe(2);
  expect(result.taken.get(11)).toBe(3);
  expect(result.taken.has(13)).toBe(false);
});

test("a farm that is too small leaves the rest to the supermarket", () => {
  const result = plan({
    homes: [home(1, 5)],
    sources: [
      source(10, "Supermarket", at(1), 100),
      source(11, "Farm", at(2), 2),
    ],
  });
  expect(result.taken.get(11)).toBe(2);
  expect(result.taken.get(10)).toBe(3);
  // only what the farm did not cover counts for the supermarket
  expect(result.supermarketDemand.get(10)).toBe(3);
});

test("ties go to the older building", () => {
  const result = plan({
    homes: [home(1, 1)],
    sources: [
      source(10, "Supermarket", at(2), 100),
      source(11, "Supermarket", { q: 2, r: 0 }, 100),
    ],
  });
  // both are 4 steps away, the older one feeds
  expect(result.taken.get(10)).toBe(1);
});

test("a far source feeds if nothing is near", () => {
  const result = plan({
    homes: [home(1, 2)],
    sources: [source(10, "Farm", at(7), 100)],
  });
  expect(result.taken.get(10)).toBe(2);
  expect(result.unfed.size).toBe(0);
});

test("far sources at the same distance: the older one feeds first", () => {
  const result = plan({
    homes: [home(1, 1)],
    sources: [source(10, "Farm", at(7), 100), source(11, "Farm", at(7), 100)],
  });
  expect(result.taken.get(10)).toBe(1);
  expect(result.taken.has(11)).toBe(false);
});

test("the remainder feeds before a far source", () => {
  const result = plan({
    homes: [home(1, 3)],
    sources: [source(10, "Farm", at(7), 100)],
    remainder: 2,
  });
  expect(result.remainderTaken).toBe(2);
  expect(result.taken.get(10)).toBe(1);
});

test("all homes finish steps 1 and 2 before any home takes the remainder", () => {
  const result = plan({
    homes: [home(1, 2), home(2, 2)],
    sources: [source(10, "Supermarket", { q: -6, r: 0 }, 2)],
    remainder: 2,
  });
  // the first home is too far from the supermarket, the second is not
  expect(result.taken.get(10)).toBe(2);
  expect(result.remainderTaken).toBe(2);
  expect(result.unfed.size).toBe(0);
});

test("no route means no food", () => {
  const { qMax } = board.getBoardBounds();
  for (let r = -100; r <= 100; r++) {
    if (board.isOnBoard({ q: 2, r })) {
      board.setBuilding({ q: 2, r }, definitions.BuildingDefinition.River);
    }
  }
  expect(qMax).toBeGreaterThan(3);
  const result = plan({
    homes: [home(1, 2)],
    sources: [
      source(10, "Supermarket", { q: 4, r: 0 }, 100),
      source(11, "Farm", { q: 4, r: 1 }, 100),
    ],
  });
  expect(result.total).toBe(0);
  expect(result.unfed.get(1)).toBe(2);
  expect(result.supermarketDemand.get(10)).toBe(0);
});

test("a full agro-industrial farm or vertical farm feeds nobody", () => {
  const result = plan({
    homes: [home(1, 2)],
    sources: [
      source(10, "AgroIndustrial", at(1), 100),
      source(11, "VerticalFarm", at(1), 100),
    ],
  });
  expect(result.total).toBe(0);
  expect(result.unfed.get(1)).toBe(2);
});

test("an empty supermarket still has the demand of its neighborhood", () => {
  const result = plan({
    homes: [home(1, 3)],
    sources: [source(10, "Supermarket", at(1), 0)],
  });
  expect(result.supermarketDemand.get(10)).toBe(3);
  expect(result.unfed.get(1)).toBe(3);
});

test("a home without a supermarket in reach counts for the nearest one with a route", () => {
  const result = plan({
    homes: [home(1, 3)],
    sources: [
      source(10, "Supermarket", at(7), 0),
      source(11, "Supermarket", at(5), 0),
    ],
  });
  expect(result.supermarketDemand.get(11)).toBe(3);
  expect(result.supermarketDemand.get(10)).toBe(0);
});

test("a demand without any supermarket is only unfed", () => {
  const result = plan({ homes: [home(1, 1)] });
  expect(result.supermarketDemand.size).toBe(0);
  expect(result.unfed.get(1)).toBe(1);
});

test("residents without a home come last and count for the oldest supermarket", () => {
  const result = plan({
    homes: [home(1, 2)],
    sources: [
      source(10, "Supermarket", at(1), 3),
      source(11, "Supermarket", at(2), 3),
    ],
    remainder: 1,
    homeless: 6,
  });
  expect(result.supermarketDemand.get(10)).toBe(8);
  expect(result.taken.get(10)).toBe(3);
  expect(result.taken.get(11)).toBe(3);
  expect(result.remainderTaken).toBe(1);
  expect(result.homelessUnfed).toBe(1);
});

test("residents without a home are fed completely", () => {
  const result = plan({
    sources: [source(10, "Farm", at(1), 3)],
    homeless: 2,
  });
  expect(result.homelessUnfed).toBe(0);
  expect(result.total).toBe(2);
});

test("a demand by rail reach is served over the rails", () => {
  const result = plan({
    homes: [home(1, 2, { demands: [{ reach: reach.withRail(8), amount: 2 }] })],
    sources: [source(10, "Farm", at(2), 100)],
  });
  expect(result.taken.get(10)).toBe(2);
});

function resident(id: number, age: number): Resident {
  return {
    id,
    clothing: "#ffffff",
    skin: "#ffffff",
    hobby: "Gardening",
    name: `Resident ${id}`,
    age,
    birthDate: birthTime(0, age, 0),
    parentIds: [],
    schoolWeeks: 0,
  };
}

test("if everything is in reach and there is food, the food taken equals the demand", () => {
  const residents = [
    resident(1, 30),
    resident(2, 5),
    resident(3, 70),
    resident(4, 40),
  ];
  const roster = rosterOf(residents);
  const demand = lifeStages.getFoodDemand(roster, 0);
  const result = plan({
    homes: [home(1, 1.5), home(2, demand - 1.5)],
    sources: [source(10, "Supermarket", at(1), 100)],
  });
  expect(result.total).toBe(demand);
  expect(result.unfed.size).toBe(0);
});

test("with unfed demand in one home only residents of that home leave", () => {
  const roster = rosterOf([
    resident(1, 30),
    resident(2, 30),
    resident(3, 30),
    resident(4, 30),
  ]);
  const result = plan({
    homes: [home(2, 2), home(1, 2)],
    remainder: 2,
  });
  expect(result.unfed.has(1)).toBe(true);
  expect(result.unfed.has(2)).toBe(false);
  const leavers = meals.getMealLeavers(roster, 0, result, [
    { id: 2, residents: [3, 4], demand: 2 },
    { id: 1, residents: [1, 2], demand: 2 },
  ]);
  // the city has other residents, so both of the hungry home leave
  expect(leavers).toEqual([2, 1]);
});

test("if every home is hungry the city keeps its last unit", () => {
  const roster = rosterOf([resident(1, 30), resident(2, 30)]);
  const result = plan({ homes: [home(1, 2)], remainder: 0 });
  const leavers = meals.getMealLeavers(roster, 0, result, [
    { id: 1, residents: [1, 2], demand: 2 },
  ]);
  expect(leavers).toEqual([2]);
});
