import { beforeEach, expect, test, vi } from "vitest";
import { birthTime } from "../src/calendar";
import { formatFreeRow } from "../src/hudFormat";
import {
  FOOD_PER_ADULT,
  FOOD_PER_CHILD,
  FOOD_PER_RETIREE,
  getFedCount,
  getFoodDemand,
  getWorkingResidentIds,
} from "../src/lifeStages";
import type { Resident } from "../src/settlers";

let board: typeof import("../src/board");
let game: typeof import("../src/game");
let definitions: typeof import("../src/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../src/board");
  game = await import("../src/game");
  definitions = await import("../src/gameDefinitions");
});

function resident(id: number, age: number, week = 0): Resident {
  return {
    id,
    clothing: "#ffffff",
    skin: "#ffffff",
    hobby: "Gardening",
    name: `Resident ${id}`,
    age,
    birthDate: birthTime(week, age, 0),
  };
}

// the residents of the game at the moment; the objects are the roster's own
function setAges(...ages: number[]) {
  const week = game.getState().week + 1; // the week the next tick starts
  game.getState().residents.forEach((r, i) => {
    r.birthDate = birthTime(week, ages[i], 0);
  });
}

// five residents, no production, no housing, 100 food capacity
function settle() {
  board.setBuilding(
    { q: 10, r: 0 },
    definitions.BuildingDefinition.Supermarket,
  );
  board.setBuilding(
    { q: 1, r: 0 },
    definitions.BuildingDefinition.OrganicHomestead,
  );
  game.grantResources({ food: 100 });
  for (let i = 0; game.getState().population < 5 && i < 10; i++) {
    setAges(30, 30, 30, 30, 30);
    game.calculateWeek();
  }
  expect(game.getState().population).toBe(5);
  const forest = definitions.BuildingDefinition.Forest;
  board.setBuilding({ q: 0, r: 0 }, forest);
  board.setBuilding({ q: 1, r: 0 }, forest);
}

function setFood(food: number) {
  game.grantResources({ food: food - game.getState().resources.food });
}

test("the food rates are 1 per adult, 0.5 per child and 0.75 per retiree", () => {
  expect(FOOD_PER_ADULT).toBe(1);
  expect(FOOD_PER_CHILD).toBe(0.5);
  expect(FOOD_PER_RETIREE).toBe(0.75);
  const residents = [
    resident(1, 30),
    resident(2, 40),
    resident(3, 5),
    resident(4, 17),
    resident(5, 70),
  ];
  expect(getFoodDemand(residents, 0)).toBe(3.75);
});

test("2 adults, 2 children and 1 retiree eat 3.75 food a week", () => {
  settle();
  setAges(30, 40, 5, 10, 70);
  setFood(5);
  const state = game.calculateWeek();
  expect(state.population).toBe(5);
  expect(state.resources.food).toBe(1.25);
  expect(state.foodBalance).toBe(-3.75);
});

test("food equal to the demand is enough, less removes the newest residents", () => {
  settle();
  setAges(30, 40, 5, 10, 70);
  setFood(3.75);
  expect(game.calculateWeek().population).toBe(5);

  setFood(3.74);
  const state = game.calculateWeek();
  // 1 + 1 + 0.5 + 0.5 fits into 3.74, the retiree (0.75) does not
  expect(state.population).toBe(4);
  expect(state.resources.food).toBe(0);
});

test("an all-adult settlement loses residents like floor(food)", () => {
  settle();
  setAges(30, 30, 30, 30, 30);
  setFood(3.5);
  const state = game.calculateWeek();
  expect(state.population).toBe(3);
  expect(state.resources.food).toBe(0);
});

test("at least one resident stays and the fed count follows the roster order", () => {
  const residents = [resident(1, 30), resident(2, 70), resident(3, 5)];
  expect(getFedCount(residents, 0, 0)).toBe(1);
  expect(getFedCount(residents, 0, 1.8)).toBe(2);
  expect(getFedCount(residents, 0, 2.25)).toBe(3);
});

test("only adults are labor; one who turns 65 stops, one who turns 18 starts", () => {
  const residents = [
    resident(1, 30),
    resident(2, 18, 1), // turns 18 in week 1
    resident(3, 65, 1), // turns 65 in week 1
    resident(4, 5),
  ];
  expect(getWorkingResidentIds(residents, 0)).toEqual([1, 3]);
  expect(getWorkingResidentIds(residents, 1)).toEqual([1, 2]);
});

test("a weekly tick counts the adults of the week that starts as labor", () => {
  setAges(18, 65); // the first is an adult, the second a retiree in week 1
  const state = game.calculateWeek();
  expect(state.population).toBe(2);
  expect(state.resources.labor).toBe(1);
  expect(state.freeLaborShare).toBe(100);
  expect(game.getWorkerIds()).toEqual([game.getState().residents[0].id]);
});

test("without adults the free labor share is null and nobody is penalized", () => {
  setAges(10, 70);
  const state = game.calculateWeek();
  expect(state.freeLaborShare).toBeNull();
  expect(state.laborFactor).toBe(100);
  expect(state.resources.labor).toBe(0);
  expect(formatFreeRow(state, state.workforce!)).toBe("0 (–)");
});
