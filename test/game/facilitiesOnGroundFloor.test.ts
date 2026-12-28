import { beforeEach, expect, test, vi } from "vitest";
import {
  GROUND_FLOOR_FACILITIES,
  type ExtensionType,
} from "../../src/engine/extensions";
import type { BuildingType } from "../../src/engine/gameDefinitions";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let production: typeof import("../../src/engine/productionTick");
let population: typeof import("../../src/population/populationTick");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  production = await import("../../src/engine/productionTick");
  population = await import("../../src/population/populationTick");
});

const HOME = { q: 0, r: 0 };
const NEXT = { q: 1, r: 0 }; // next to the home and the first solar field
const RESIDENTS = 12;

const HOBBY = {
  RetroArcade: "Arcade gaming",
  MusicSchool: "Making music",
  Club: "Dancing",
} as const;
const CAPACITY = { RetroArcade: 10, MusicSchool: 20, Club: 40 } as const;
type Leisure = keyof typeof HOBBY;

// an apartment building with RESIDENTS adult residents of the hobby, and
// energy for everything
function settle(hobby?: string) {
  const { BuildingDefinition } = definitions;
  board.setBuilding(HOME, BuildingDefinition.AppartmentBuilding);
  board.setBuilding({ q: 10, r: 0 }, BuildingDefinition.Supermarket);
  game.setPopulation(RESIDENTS);
  for (const resident of [...game.getResidents()]) {
    if (hobby) {
      game.setHobby(resident.id, hobby as never);
    }
    game.setResidentAge(resident.id, 30);
  }
}

function addPower(fields: number) {
  game.setWeatherOverride({ sun: 1, wind: 0 });
  for (let i = 0; i < fields; i++) {
    board.setBuilding(
      { q: 0, r: 1 + i }, // a row from the home: one power network
      definitions.BuildingDefinition.SolarField,
    );
  }
}

function extend(facility: ExtensionType) {
  game.unlockAll();
  const host = board.getPlacedBuilding(HOME)!;
  expect(game.startExtension(host, facility)).toBe(true);
  game.finishConstruction();
  return host;
}

function tick() {
  game.grantResources({ food: 100 });
  return game.calculateWeek();
}

function sitesOf(type: BuildingType) {
  return tick()
    .leisure.sites.filter((site) => site.type === type)
    .map(({ offer, capacity, center }) => ({ offer, capacity, center }));
}

test("a finished facility is listed as an entry of its own, the house keeps its tile", () => {
  settle();
  const host = extend("Club");
  const entry = board.getPlacedBuildings().find((p) => p.facilityOf === host)!;
  expect(entry.building).toBe(definitions.BuildingDefinition.Club);
  expect(entry.center).toEqual(HOME);
  expect(board.getPlacedBuilding(HOME)).toBe(host);
  expect(board.isStanding(entry)).toBe(true);
  expect(board.isStanding(host)).toBe(true);
  game.removeExtension(host, "Club");
  expect(board.isStanding(entry)).toBe(false);
  expect(board.getPlacedBuildings()).not.toContain(entry);
});

test("the report of the facility is that of its entry, a house without one has none", () => {
  settle();
  const host = board.getPlacedBuilding(HOME)!;
  expect(game.getFacilityReport(host, "Club")).toBeUndefined();
  extend("Club");
  tick();
  expect(game.getFacilityReport(host, "Club")).toBe(
    production.getReport(host.facilities![0]),
  );
  expect(game.getFacilityReport(host, "Club")).toBeDefined();
  expect(game.getFacilityReport(host, "Supermarket")).toBeUndefined();
});

test("a ground-floor supermarket adds 100 food capacity from the finished week on", () => {
  settle();
  const before = game.getCapacity().food;
  game.unlockAll();
  const host = board.getPlacedBuilding(HOME)!;
  game.startExtension(host, "Supermarket");
  expect(game.getCapacity().food).toBe(before);
  game.finishConstruction();
  expect(game.getCapacity().food).toBe(before + 100);
});

test("a ground-floor supermarket supplies the residents with local food like a standalone one", () => {
  settle();
  board.setBuilding(
    { q: 10, r: 0 },
    definitions.BuildingDefinition.ClearedLand,
  );
  extend("Supermarket");
  expect(tick().capacity.food).toBe(100);
  const home = board.getPlacedBuilding(HOME)!;
  const ground = population.getNeighborhoodReport(home).food;
  expect(ground).toMatchObject({ type: "Supermarket" });
  board.setBuilding(
    { q: 0, r: 0 },
    definitions.BuildingDefinition.AppartmentBuilding,
  );
  board.setBuilding(NEXT, definitions.BuildingDefinition.Supermarket);
  tick();
  const standalone = population.getNeighborhoodReport(
    board.getPlacedBuilding(HOME)!,
  ).food;
  expect(standalone).toMatchObject({ type: "Supermarket" });
});

test.each(Object.keys(HOBBY) as Leisure[])(
  "a ground-floor %s offers the same places as the standalone building",
  (type) => {
    settle(HOBBY[type]);
    addPower(4);
    board.setBuilding(NEXT, definitions.BuildingDefinition[type]);
    const standalone = sitesOf(type);
    expect(standalone).toHaveLength(1);
    expect(standalone[0].capacity).toBe(CAPACITY[type]);

    board.setBuilding(NEXT, definitions.BuildingDefinition.ClearedLand);
    extend(type);
    const ground = sitesOf(type);
    expect(ground).toEqual([
      { offer: standalone[0].offer, capacity: CAPACITY[type], center: HOME },
    ]);
    const facility = board.getPlacedBuildings().find((p) => p.facilityOf)!;
    expect(production.getReport(facility)?.status).toBeUndefined();
  },
);

test("workers of a ground-floor facility are those of the standalone building", () => {
  settle("Making music");
  addPower(4);
  extend("MusicSchool");
  tick();
  const facility = board.getPlacedBuildings().find((p) => p.facilityOf)!;
  expect(production.getReport(facility)).toMatchObject({ workers: 2 });
});

test("a ground-floor bike workshop is staffed with one worker", () => {
  settle();
  addPower(4);
  extend("BikeWorkshop");
  tick();
  const facility = board.getPlacedBuildings().find((p) => p.facilityOf)!;
  expect(production.getReport(facility)).toMatchObject({ workers: 1 });
});

test("a ground-floor bike workshop gives the same bike reach as a standalone one", () => {
  settle();
  addPower(4);
  board.setBuilding(NEXT, definitions.BuildingDefinition.BikeWorkshop);
  tick();
  const settled = (ids: Set<number>) =>
    [...ids].filter((id) => id <= RESIDENTS).sort((a, b) => a - b);
  const standalone = settled(population.getBikeResidents());
  expect(standalone.length).toBeGreaterThan(0);

  board.setBuilding(NEXT, definitions.BuildingDefinition.ClearedLand);
  tick();
  expect(population.getBikeResidents().size).toBe(0);
  extend("BikeWorkshop");
  tick();
  expect(settled(population.getBikeResidents())).toEqual(standalone);
});

test("a ground-floor bike workshop without a worker gives no bike reach", () => {
  settle();
  addPower(4);
  for (const resident of [...game.getResidents()]) {
    game.setResidentAge(resident.id, 5);
  }
  extend("BikeWorkshop");
  tick();
  expect(population.getBikeResidents().size).toBe(0);
});

test("a club without a worker is closed, the residents keep their homes and electricity", () => {
  settle("Dancing");
  addPower(4);
  extend("Club");
  // everybody is a child or retiree: nobody works
  for (const resident of [...game.getResidents()]) {
    game.setResidentAge(resident.id, 10);
  }
  const state = tick();
  const facility = board.getPlacedBuildings().find((p) => p.facilityOf)!;
  expect(state.leisure.sites.filter(({ type }) => type === "Club")).toEqual([]);
  expect(production.getReport(facility)?.workers).toBe(0);
  const home = board.getPlacedBuilding(HOME)!;
  expect(game.getOccupants(home)).toHaveLength(RESIDENTS);
  expect(production.getReport(home)?.status).not.toBe("no-energy");
});

test("a club without energy is closed, the residents keep their homes and electricity", () => {
  settle("Dancing");
  addPower(4);
  const used = tick().energyUsed;
  expect(used).toBeGreaterThan(0);
  extend("Club");
  // the sun gives the homes what they use and half an energy more: not enough
  // for the club (2)
  const perField = definitions.BuildingDefinition.SolarField.produces.energy;
  game.setWeatherOverride({ sun: (used + 0.5) / (4 * perField), wind: 0 });
  const state = tick();
  const home = board.getPlacedBuilding(HOME)!;
  const facility = board.getPlacedBuildings().find((p) => p.facilityOf)!;
  expect(state.leisure.sites.filter(({ type }) => type === "Club")).toEqual([]);
  expect(production.getReport(facility)?.workers).toBe(0);
  expect(production.getReport(facility)?.status).toBe("missing-resources");
  expect(production.getHomeReport(home)?.unmet).toBe(0);
  expect(state.buildingsWithoutEnergy).toBe(1);
  expect(game.getOccupants(home)).toHaveLength(RESIDENTS);
});

test("an unfinished facility has no effect and needs no workers beyond its builders", () => {
  settle("Dancing");
  addPower(4);
  game.unlockAll();
  const host = board.getPlacedBuilding(HOME)!;
  game.grantResources({ planks: 100 });
  game.startExtension(host, "Club");
  const state = tick();
  expect(state.leisure.sites.filter(({ type }) => type === "Club")).toEqual([]);
  expect(board.getPlacedBuildings().some((p) => p.facilityOf)).toBe(false);
  expect(state.workforce?.production ?? 0).toBe(0);
});

test("facilities and standalone buildings are served in the order they were ordered", () => {
  settle("Dancing");
  addPower(4);
  game.unlockAll();
  const host = board.getPlacedBuilding(HOME)!;
  game.startExtension(host, "Club");
  board.setBuilding(NEXT, definitions.BuildingDefinition.Club);
  const standalone = board.getPlacedBuilding(NEXT)!;
  game.finishConstruction();
  const entry = board.getPlacedBuildings().find((p) => p.facilityOf)!;
  expect(entry.sequence).toBeLessThan(standalone.sequence);
  const clubs = board
    .getPlacedBuildings()
    .filter(({ building }) => building.type === "Club")
    .sort((a, b) => a.sequence - b.sequence);
  expect(clubs[0]).toBe(entry);
});

test("removing a ground-floor supermarket with a full stock loses the food above the remaining capacity", () => {
  settle();
  board.setBuilding(
    { q: 10, r: 0 },
    definitions.BuildingDefinition.ClearedLand,
  );
  const host = extend("Supermarket");
  game.grantResources({ food: 100 });
  expect(game.getState().resources.food).toBe(100);
  const preview = game.getRemoveExtensionPreview(host, "Supermarket");
  expect(preview.capacity.food).toBe(0);
  expect(preview.lost.food).toBe(100);
  expect(game.removeExtension(host, "Supermarket")).toBe(true);
  expect(game.getState().resources.food).toBe(0);
  expect(game.getCapacity().food).toBe(0);
});

test("removing another extension loses nothing, and demolishing the house takes the supermarket storage", () => {
  settle();
  board.setBuilding(
    { q: 10, r: 0 },
    definitions.BuildingDefinition.ClearedLand,
  );
  const host = extend("Supermarket");
  game.grantResources({ food: 100 });
  expect(game.getRemoveExtensionPreview(host, "Club").lost.food).toBe(0);
  expect(game.getDemolitionPreview(host).lost.food).toBe(100);
  expect(game.demolish(host)).toBe(true);
  expect(game.getState().resources.food).toBe(0);
});

test("the ecology of the apartment building does not change", () => {
  settle();
  const before = board.getTileEcologies(0);
  extend("Supermarket");
  expect(board.getTileEcologies(0)).toEqual(before);
});

test("every facility has a standalone definition", () => {
  for (const facility of GROUND_FLOOR_FACILITIES) {
    expect(definitions.BuildingDefinition[facility].size).toBe(1);
  }
});
