import { expect, test } from "vitest";
import {
  assignPupils,
  assignTasks,
  type WorkSlot,
} from "../../src/engine/tasks";

const slot = (key: string, workers: number): WorkSlot => ({
  key,
  tiles: [],
  workers,
});

test("places go to the residents in order, never more than the slots have", () => {
  const tasks = assignTasks(
    new Map(),
    [1, 2, 3, 4],
    [slot("a", 2), slot("b", 1)],
  );
  expect([...tasks]).toEqual([
    [1, "a"],
    [2, "a"],
    [3, "b"],
  ]);
  expect(assignTasks(new Map(), [1], [slot("a", 5)]).size).toBe(1);
  expect(assignTasks(new Map(), [1, 2], []).size).toBe(0);
});

test("only children with a place go to their school, stable while the place stays", () => {
  const places = new Map([
    [7, "a"],
    [8, "b"],
    [9, "gone"],
  ]);
  const slots = [slot("a", 1), slot("b", 2)];
  const pupils = assignPupils(places, slots);
  // a school without a slot has no pupils; children without a place are missing
  expect([...pupils]).toEqual([
    [7, "a"],
    [8, "b"],
  ]);
  expect([...assignPupils(places, slots)]).toEqual([...pupils]);
  // a changed place moves the child, the others stay
  places.set(7, "b");
  expect(assignPupils(places, slots).get(7)).toBe("b");
  expect(assignPupils(places, slots).get(8)).toBe("b");
});

test("a resident keeps the task while the place is still available", () => {
  const previous = new Map([
    [3, "b"],
    [4, "gone"],
  ]);
  const tasks = assignTasks(
    previous,
    [1, 2, 3, 4],
    [slot("a", 2), slot("b", 1)],
  );
  expect(tasks.get(3)).toBe("b");
  expect(tasks.get(1)).toBe("a");
  expect(tasks.get(2)).toBe("a");
  expect(tasks.has(4)).toBe(false);
  // fewer places than before: the first holders keep theirs
  const fewer = assignTasks(
    new Map([
      [1, "a"],
      [2, "a"],
    ]),
    [1, 2],
    [slot("a", 1)],
  );
  expect([...fewer]).toEqual([[1, "a"]]);
});

test("when a resident dies, the survivors keep their workplaces", () => {
  const slots = [slot("a", 2), slot("b", 2)];
  const before = assignTasks(new Map(), [1, 2, 3, 4], slots);
  const after = assignTasks(before, [1, 3, 4], slots);
  expect(after.has(2)).toBe(false);
  for (const id of [1, 3, 4]) {
    expect(after.get(id)).toBe(before.get(id));
  }
});

test("the work slots of the game are the staffed places of the last week", async () => {
  // imported here, after the setup fixed Math.random: the seed of the game
  // (weather, roster) is drawn when the module loads
  const game = await import("../../src/game/game");
  const { getWorkSlots, toWorkSlot } = game;
  const { getPlacedBuilding } = await import("../../src/engine/board");
  expect(getWorkSlots()).toEqual([]);
  // the farm is built from planks; this test needs a site that takes wood
  const { BuildingDefinition } = await import(
    "../../src/engine/gameDefinitions"
  );
  BuildingDefinition.Farm.cost = {
    ...BuildingDefinition.Farm.cost,
    wood: 25,
    planks: 0,
  };
  game.unlockAll();
  game.grantResources({ wood: 1000 });
  game.build("Farm", { q: 3, r: 3 });
  game.calculateWeek();
  const slots = getWorkSlots();
  const site = getPlacedBuilding({ q: 3, r: 3 })!;
  const siteSlot = slots.find(({ key }) => key === "3,3")!;
  expect(siteSlot.workers).toBeGreaterThan(0);
  expect(siteSlot.tiles).toEqual(toWorkSlot(site, 1).tiles);

  // finished: the staffed places are the workers of the building report
  game.finishConstruction();
  game.calculateWeek();
  const report = game.getBuildingReport({ q: 3, r: 3 })!;
  expect(report.workers).toBeGreaterThan(0);
  const farmSlot = getWorkSlots().find(({ key }) => key === "3,3");
  expect(farmSlot).toEqual(toWorkSlot(site, report.workers));
});
