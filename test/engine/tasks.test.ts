import { expect, test } from "vitest";
import type { HexCoordinates } from "../../src/engine/board";
import {
  assignPupils,
  assignTasks,
  assignWorkplaces,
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

// ways by home key and slot key
const ways =
  (table: Record<string, Record<string, number>>) =>
  (home: string, { key }: WorkSlot) =>
    table[home][key];

test("every staffed place gets exactly one adult and nobody has two", () => {
  const workers = Array.from({ length: 6 }, (_, i) => ({
    id: i + 1,
    age: 30,
    home: "h",
  }));
  const slots = [slot("a", 2), slot("b", 3)];
  const tasks = assignWorkplaces(
    new Map(),
    workers,
    slots,
    ways({ h: { a: 1, b: 2 } }),
  );
  expect(tasks.size).toBe(5);
  const counts = new Map<string, number>();
  for (const key of tasks.values()) {
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  expect([...counts]).toEqual([
    ["a", 2],
    ["b", 3],
  ]);
});

test("a kept workplace stays while it has a place", () => {
  const workers = [
    { id: 1, age: 30, home: "far" },
    { id: 2, age: 30, home: "near" },
  ];
  const slots = [slot("a", 1), slot("b", 1)];
  const table = {
    far: { a: 1, b: 9 },
    near: { a: 1, b: 9 },
  };
  const tasks = assignWorkplaces(
    new Map([[1, "b"]]),
    workers,
    slots,
    ways(table),
  );
  expect(tasks.get(1)).toBe("b");
  expect(tasks.get(2)).toBe("a");
});

test("the nearest free adult gets an open place, ties to the older, unhoused last", () => {
  const workers = [
    { id: 1, age: 20, home: "x" },
    { id: 2, age: 40, home: "x" },
    { id: 3, age: 30, home: "y" },
    { id: 4, age: 90 },
  ];
  const table = { x: { a: 5 }, y: { a: 2 } };
  const one = assignWorkplaces(new Map(), workers, [slot("a", 1)], ways(table));
  expect([...one]).toEqual([[3, "a"]]);
  const two = assignWorkplaces(new Map(), workers, [slot("a", 2)], ways(table));
  expect(two.get(3)).toBe("a");
  expect(two.get(2)).toBe("a");
  const all = assignWorkplaces(new Map(), workers, [slot("a", 4)], ways(table));
  expect(all.get(4)).toBe("a");
  // an unreachable home still ranks before an adult without a home
  const unreachable = assignWorkplaces(
    new Map(),
    [workers[3], { id: 5, age: 20, home: "z" }],
    [slot("a", 1)],
    ways({ z: { a: Infinity } }),
  );
  expect([...unreachable]).toEqual([[5, "a"]]);
});

test("every week the workers with the longest way change to a closer free place", () => {
  const workers = Array.from({ length: 20 }, (_, i) => ({
    id: i + 1,
    age: 30,
    home: i < 2 ? "far" : "near",
  }));
  const slots = [slot("a", 20), slot("b", 3)];
  const table = {
    far: { a: 9, b: 1 },
    near: { a: 1, b: 5 },
  };
  const previous = new Map(workers.map(({ id }) => [id, "a"]));
  const tasks = assignWorkplaces(previous, workers, slots, ways(table));
  // 10 % of 20 workers: the two with the longest way move
  expect(tasks.get(1)).toBe("b");
  expect(tasks.get(2)).toBe("b");
  expect(tasks.get(3)).toBe("a");
  // at least one worker may change, and only to a closer place
  const few = assignWorkplaces(
    new Map([
      [1, "a"],
      [2, "a"],
    ]),
    [
      { id: 1, age: 30, home: "far" },
      { id: 2, age: 30, home: "far" },
    ],
    [slot("a", 2), slot("b", 1)],
    ways(table),
  );
  expect([...few.values()].filter((key) => key === "b")).toHaveLength(1);
  const none = assignWorkplaces(
    new Map([[3, "a"]]),
    [{ id: 3, age: 30, home: "near" }],
    [slot("a", 1), slot("b", 1)],
    ways(table),
  );
  expect(none.get(3)).toBe("a");
});

test("1,000 adults, 100 homes and 200 workplaces are assigned with the real reach distance", async () => {
  const { getReachDistance } = await import("../../src/population/reach");
  const tiles: HexCoordinates[] = [];
  for (let q = -12; q <= 12; q++) {
    for (let r = -12; r <= 12; r++) {
      if (Math.abs(q + r) <= 12) {
        tiles.push({ q, r });
      }
    }
  }
  const homes = tiles.filter((_, i) => i % 3 === 0).slice(0, 100);
  const sites = tiles.filter((_, i) => i % 3 === 1).slice(0, 200);
  const centers = new Map(homes.map((tile) => [`${tile.q},${tile.r}`, tile]));
  const workers = Array.from({ length: 1000 }, (_, i) => ({
    id: i,
    age: 20 + (i % 50),
    home: `${homes[i % 100].q},${homes[i % 100].r}`,
  }));
  const slots = sites.map((tile, i) => ({
    key: `s${i}`,
    tiles: [tile],
    workers: 5,
  }));
  const start = performance.now();
  const tasks = assignWorkplaces(new Map(), workers, slots, (home, { tiles }) =>
    getReachDistance(centers.get(home)!, tiles[0]),
  );
  console.log(`assignWorkplaces: ${(performance.now() - start).toFixed(1)} ms`);
  expect(tasks.size).toBe(slots.length * 5);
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

  // the rules gave every staffed place one adult: as many as the slots hold
  const everyone = game.getResidents().map(({ id }) => id);
  const places = game.getWorkplaces(everyone);
  const slotTotal = getWorkSlots().reduce(
    (sum, { workers }) => sum + workers,
    0,
  );
  const workers = game.getWorkerIds();
  expect(places.size).toBe(Math.min(slotTotal, workers.length));
  for (const [id, key] of places) {
    expect(workers).toContain(id);
    expect(getWorkSlots().some((candidate) => candidate.key === key)).toBe(
      true,
    );
  }
  expect(game.getFigureLists(everyone).workplaces).toEqual(places);
});
