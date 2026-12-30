import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../src/engine/gameDefinitions";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

const MINE = { q: -4, r: 5 };
const QUARRY = { q: -5, r: 5 };
const SITE = { q: -6, r: 5 };
const SCHOOL = { q: 2, r: 0 };
const SUPERMARKET = { q: 3, r: 0 };
const SAWMILL = { q: -5, r: 3 };

// a building of the given type that only needs workers
function staffed(type: "Mine" | "Quarry", labor: number, water = 0): Building {
  const { CommunityGarden } = definitions.BuildingDefinition;
  return {
    ...CommunityGarden,
    type,
    consumes: { ...CommunityGarden.consumes, labor, water },
  };
}

// `adults` adults with food for the week
function settle(adults: number) {
  game.setPopulation(adults);
  for (const { id } of game.getResidents()) {
    game.setResidentAge(id, 30);
  }
  game.grantResources({ food: 100, wood: 50 });
}

const workers = (center: { q: number; r: number }) =>
  game.getBuildingReport(center)?.workers;

test("the start order is the default order and not changed", () => {
  expect(game.getStaffingOrder()[0]).toBe("School");
  expect(game.isStaffingOrderChanged()).toBe(false);
});

test("with workers for only one, the site gets them before the mine until the mine moved up", () => {
  board.setBuilding(MINE, staffed("Mine", 2));
  settle(2);
  game.build("OrganicHomestead", SITE);
  const { workforce } = game.calculateWeek();
  expect(workers(MINE)).toBe(0);
  expect(workforce?.construction).toBe(2);
  game.moveStaffingUp("Mine");
  game.calculateWeek();
  expect(workers(MINE)).toBe(2);
});

test("a quarry older than the mine is staffed after it, and before it once it moved up", () => {
  board.setBuilding(QUARRY, staffed("Quarry", 2));
  board.setBuilding(MINE, staffed("Mine", 2));
  settle(2);
  game.calculateWeek();
  expect(workers(MINE)).toBe(2);
  expect(workers(QUARRY)).toBe(0);
  game.moveStaffingUp("Quarry");
  game.calculateWeek();
  expect(workers(QUARRY)).toBe(2);
  expect(workers(MINE)).toBe(0);
});

// a school with a child, a supermarket and a sawmill with wood and energy
function settleSchool() {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 3, r: 1 }, BuildingDefinition.WoodenHouse);
  board.setBuilding(SUPERMARKET, BuildingDefinition.Supermarket);
  board.setBuilding(SCHOOL, BuildingDefinition.School);
  board.placeBuilding({ q: -4, r: 3 }, BuildingDefinition.HydroPowerPlant);
  board.setBuilding(SAWMILL, BuildingDefinition.Sawmill);
  board.getPlacedBuilding(SAWMILL)!.sawmillWood = 4;
  game.setPopulation(4);
  game
    .getResidents()
    .forEach(({ id }, i) => game.setResidentAge(id, i < 3 ? 30 : 8));
  game.grantResources({ food: 100 });
}

test("with schools at the last place the sawmill is staffed and the school goes without teachers", () => {
  settleSchool();
  // 3 adults: the supermarket takes one, the school or the sawmill the two others
  game.calculateWeek();
  expect(workers(SCHOOL)).toBe(2);
  expect(workers(SAWMILL)).toBe(0);
  for (let i = 0; i < 20; i++) {
    game.moveStaffingDown("School");
  }
  expect(game.getStaffingPosition("School")).toMatchObject({
    position: 3,
    count: 3,
    below: undefined,
  });
  game.calculateWeek();
  expect(workers(SAWMILL)).toBe(2);
  expect(game.getBuildingReport(SCHOOL)).toMatchObject({
    workers: 0,
    status: "no-workers",
  });
});

test("the supermarket is staffed before the schools, whatever the order is", () => {
  settleSchool();
  game.moveStaffingToTop("Sawmill");
  for (let i = 0; i < 20; i++) {
    game.moveStaffingDown("School");
  }
  game.calculateWeek();
  expect(workers(SUPERMARKET)).toBe(1);
  game.resetStaffingOrder();
  game.moveStaffingToTop("School");
  game.calculateWeek();
  expect(workers(SUPERMARKET)).toBe(1);
});

test("a well works before the first consumer, also when that consumer moved to the top", () => {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: -3, r: 5 }, staffed("Mine", 1, 1));
  board.setBuilding({ q: -3, r: 6 }, BuildingDefinition.Well);
  settle(2);
  game.moveStaffingToTop("Mine");
  game.calculateWeek();
  expect(workers({ q: -3, r: 6 })).toBe(1);
  expect(workers({ q: -3, r: 5 })).toBe(1);
  expect(game.getWaterFigures().used).toBe(1);
  game.moveStaffingDown("Mine");
  game.calculateWeek();
  expect(workers({ q: -3, r: 5 })).toBe(1);
});

test("without a consumer the wells are staffed after the last place", () => {
  board.setBuilding({ q: -3, r: 6 }, definitions.BuildingDefinition.Well);
  settle(2);
  game.calculateWeek();
  expect(workers({ q: -3, r: 6 })).toBe(1);
});

test("the position, the neighbors and the moves count only places in use", () => {
  expect(game.getStaffingPosition("Mine")).toBeUndefined();
  expect(game.getStaffingPosition("WindTurbine")).toBeUndefined();
  expect(game.getStaffingPosition("Construction")).toEqual({
    position: 1,
    count: 1,
    above: undefined,
    below: undefined,
  });
  board.setBuilding(MINE, staffed("Mine", 2));
  board.setBuilding(QUARRY, staffed("Quarry", 2));
  expect(game.getStaffingPosition("Mine")).toEqual({
    position: 2,
    count: 3,
    above: "Construction",
    below: "Quarry",
  });
  // an unused type and a type without a place do not move
  game.moveStaffingUp("Cinema");
  game.moveStaffingToTop("WindTurbine");
  expect(game.isStaffingOrderChanged()).toBe(false);
  game.moveStaffingDown("Construction");
  expect(game.getStaffingPosition("Construction")?.position).toBe(2);
  game.moveStaffingToTop("Quarry");
  expect(game.getStaffingPosition("Quarry")?.position).toBe(1);
  expect(game.isStaffingOrderChanged()).toBe(true);
});

test("the reset restores the start order", () => {
  board.setBuilding(MINE, staffed("Mine", 2));
  board.setBuilding(QUARRY, staffed("Quarry", 2));
  game.moveStaffingToTop("Quarry");
  game.moveStaffingDown("Mine");
  game.moveStaffingUp("Construction");
  expect(game.isStaffingOrderChanged()).toBe(true);
  game.resetStaffingOrder();
  expect(game.isStaffingOrderChanged()).toBe(false);
  expect(game.getStaffingOrder()[0]).toBe("School");
});

test("the workforce rows add up to all adults for the default and the reversed order", () => {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.Supermarket);
  board.setBuilding({ q: 3, r: 1 }, BuildingDefinition.WoodenHouse);
  board.setBuilding(SCHOOL, BuildingDefinition.School);
  board.placeBuilding({ q: -4, r: 3 }, BuildingDefinition.HydroPowerPlant);
  board.setBuilding(SAWMILL, BuildingDefinition.Sawmill);
  board.getPlacedBuilding(SAWMILL)!.sawmillWood = 4;
  board.setBuilding(MINE, staffed("Mine", 2));
  board.setBuilding(QUARRY, staffed("Quarry", 2));
  board.setBuilding({ q: -3, r: 6 }, BuildingDefinition.Well);
  settle(12);
  game.build("OrganicHomestead", SITE);
  const sum = () =>
    Object.values(game.calculateWeek().workforce!).reduce(
      (total, value) => total + value,
      0,
    );
  const adults = game.getResidents().length;
  expect(sum()).toBe(adults);
  // the places in use one after the other to the top: the reversed order
  for (const place of [...game.getStaffingOrder()]) {
    game.moveStaffingToTop(place as never);
  }
  expect(game.getStaffingPosition("School")?.below).toBeUndefined();
  expect(sum()).toBe(game.getResidents().length);
});
