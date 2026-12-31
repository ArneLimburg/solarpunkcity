import { beforeEach, expect, test, vi } from "vitest";
import type { ExtensionType } from "../../src/engine/extensions";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let extensions: typeof import("../../src/engine/extensions");
let production: typeof import("../../src/engine/productionTick");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  extensions = await import("../../src/engine/extensions");
  production = await import("../../src/engine/productionTick");
});

const CENTER = { q: 0, r: 0 };
const SIX: ExtensionType[] = [
  "Supermarket",
  "RetroArcade",
  "MusicSchool",
  "Club",
  "BikeWorkshop",
  "Cinema",
];

function highRise() {
  board.setBuilding(CENTER, definitions.BuildingDefinition.HighRise);
  game.unlockAll();
  return board.getPlacedBuilding(CENTER)!;
}

function apartment() {
  board.setBuilding(CENTER, definitions.BuildingDefinition.AppartmentBuilding);
  game.unlockAll();
  return board.getPlacedBuilding(CENTER)!;
}

function finishAll(host: ReturnType<typeof highRise>) {
  for (const facility of SIX) {
    expect(game.startExtension(host, facility)).toBe(true);
  }
  game.finishConstruction();
}

function addPower(fields: number) {
  game.setWeatherOverride({ sun: 1, wind: 0 });
  for (let i = 0; i < fields; i++) {
    board.setBuilding(
      { q: 0, r: 2 + i }, // a row from the high-rise: one power network
      definitions.BuildingDefinition.SolarField,
    );
  }
}

function tick() {
  game.grantResources({ food: 100 });
  return game.calculateWeek();
}

function reportOf(host: ReturnType<typeof highRise>, facility: ExtensionType) {
  return production.getReport(
    host.facilities!.find(({ building }) => building.type === facility)!,
  )!;
}

test("all six facilities are accepted together, each type only once", () => {
  const host = highRise();
  for (const facility of SIX) {
    expect(game.canStartExtension(host, facility)).toBe(true);
  }
  for (const facility of SIX) {
    expect(game.startExtension(host, facility)).toBe(true);
    // under construction
    expect(game.startExtension(host, facility)).toBe(false);
  }
  expect(board.getExtensionSites()).toHaveLength(6);
  game.finishConstruction();
  expect(host.extensions).toEqual(SIX);
  expect(host.facilities).toHaveLength(6);
  for (const facility of SIX) {
    // finished
    expect(game.canStartExtension(host, facility)).toBe(false);
  }
  // removed: accepted again
  expect(game.removeExtension(host, "Club")).toBe(true);
  expect(host.facilities).toHaveLength(5);
  expect(game.canStartExtension(host, "Club")).toBe(true);
  expect(game.startExtension(host, "Club")).toBe(true);
  expect(game.canStartExtension(host, "Club")).toBe(false);
});

test("the high-rise keeps its 300 places with six facilities", () => {
  const host = highRise();
  finishAll(host);
  expect(board.getPlacedResident(host)).toBe(300);
  game.removeExtension(host, "Supermarket");
  expect(board.getPlacedResident(host)).toBe(300);
  expect(extensions.getResidentPlaces(300, undefined, "HighRise")).toBe(300);
});

test("the cinema costs 1.5 times the standalone one and only fits the high-rise", () => {
  expect(extensions.getExtensionCost("Cinema", "HighRise")).toEqual({
    wood: 0,
    planks: 18,
    concrete: 30,
    steel: 0,
    labor: 36,
    maxBuilders: 2,
  });
  expect(extensions.getExtensionCost("Cinema", "AppartmentBuilding")).toBe(
    undefined,
  );
  const house = apartment();
  expect(game.canStartExtension(house, "Cinema")).toBe(false);
  expect(game.startExtension(house, "Cinema")).toBe(false);
});

test("the cinema site on a ground floor uses its planks and concrete", () => {
  const host = highRise();
  game.grantResources({ planks: 100, concrete: 100 });
  expect(game.startExtension(host, "Cinema")).toBe(true);
  game.setPopulation(60);
  for (let week = 0; week < 200; week++) {
    if (board.getExtensionSites().length === 0) {
      break;
    }
    tick();
  }
  expect(board.getPlacedBuilding(CENTER)!.extensions).toContain("Cinema");
  const { resources } = game.getState();
  expect(resources.planks).toBeCloseTo(82);
  expect(resources.concrete).toBeCloseTo(70);
});

test("the facilities of the high-rise cost the same as in the apartment building", () => {
  for (const facility of SIX.filter((type) => type !== "Cinema")) {
    expect(extensions.getExtensionCost(facility, "HighRise")).toEqual(
      extensions.getExtensionCost(facility, "AppartmentBuilding"),
    );
  }
});

test("the cinema has the effect of the standalone one", () => {
  const host = highRise();
  addPower(4);
  game.setPopulation(60);
  for (const resident of [...game.getResidents()]) {
    game.setResidentAge(resident.id, 30);
  }
  game.startExtension(host, "Cinema");
  game.finishConstruction();
  const state = tick();
  expect(reportOf(host, "Cinema")).toMatchObject({ workers: 1 });
  expect(reportOf(host, "Cinema").status).toBeUndefined();
  const [site] = state.leisure.sites.filter(({ type }) => type === "Cinema");
  expect(site.capacity).toBe(50);
  expect(site.center).toEqual(CENTER);
  expect(definitions.BuildingDefinition.Cinema.consumes).toMatchObject({
    labor: 1,
    energy: 1,
  });
});

test("a cinema viewer is assigned to the cinema of the high-rise with its type", () => {
  const host = highRise();
  addPower(4);
  game.setPopulation(60);
  for (const resident of [...game.getResidents()]) {
    game.setResidentAge(resident.id, 30);
    game.setHobby(resident.id, "Cinema");
  }
  game.startExtension(host, "Cinema");
  game.finishConstruction();
  tick();
  const targets = [...game.getLeisureAssignments().values()];
  expect(targets.length).toBeGreaterThan(0);
  expect(targets[0]).toEqual({ ...CENTER, facility: "Cinema" });
});

test("six facilities work at the same time and a closed one does not affect the others", () => {
  const host = highRise();
  addPower(8);
  game.setPopulation(150);
  // every hobby that one of the facilities serves, nobody is a child
  const hobbies = [
    "Arcade gaming",
    "Making music",
    "Dancing",
    "Cinema",
  ] as const;
  [...game.getResidents()].forEach((resident, index) => {
    game.setHobby(resident.id, hobbies[index % hobbies.length]);
    game.setResidentAge(resident.id, 30);
  });
  finishAll(host);
  const state = tick();
  // the supermarket and the arcade need no workers
  const staffed = SIX.filter(
    (facility) => facility !== "Supermarket" && facility !== "RetroArcade",
  );
  expect(
    staffed.filter((facility) => reportOf(host, facility).workers > 0),
  ).toEqual(staffed);
  expect(reportOf(host, "Supermarket").status).toBeUndefined();
  expect(state.buildingsWithoutEnergy).toBe(0);

  // the sun gives the homes and facilities all but half an energy
  const used = state.energyUsed;
  const perField = definitions.BuildingDefinition.SolarField.produces.energy;
  game.setWeatherOverride({ sun: (used - 0.5) / (8 * perField), wind: 0 });
  tick();
  const closed = staffed.filter(
    (facility) => reportOf(host, facility).workers === 0,
  );
  // the last one in the order of the orders is closed
  expect(closed).toEqual(["Cinema"]);
  for (const facility of staffed.filter((type) => type !== closed[0])) {
    expect(reportOf(host, facility).workers).toBeGreaterThan(0);
  }
  expect(host.facilities).toHaveLength(6);
});

test("the staffed facilities of a high-rise have distinct work slot keys", () => {
  const host = highRise();
  addPower(8);
  game.setPopulation(150);
  const hobbies = [
    "Arcade gaming",
    "Making music",
    "Dancing",
    "Cinema",
  ] as const;
  [...game.getResidents()].forEach((resident, index) => {
    game.setHobby(resident.id, hobbies[index % hobbies.length]);
    game.setResidentAge(resident.id, 30);
  });
  finishAll(host);
  tick();
  const slots = production.getWorkSlots();
  const keys = slots.map(({ key }) => key);
  expect(new Set(keys).size).toBe(keys.length);
  const facilitySlots = slots.filter(({ key }) => key.startsWith("0,0:"));
  const staffed = SIX.filter(
    (facility) => reportOf(host, facility).workers > 0,
  );
  expect(facilitySlots).toHaveLength(staffed.length);
  expect(staffed.length).toBeGreaterThan(1);
  expect(facilitySlots.reduce((sum, { workers }) => sum + workers, 0)).toBe(
    staffed.reduce(
      (sum, facility) => sum + reportOf(host, facility).workers,
      0,
    ),
  );
  // the noise lookup still finds the slots of the center
  expect(game.getWorkNoisePenaltyAt(CENTER)).toBe(0);
});

test("demolishing the high-rise gives back the material of an unfinished facility", () => {
  const host = highRise();
  // a sawmill gives room for planks
  board.setBuilding({ q: 10, r: 0 }, definitions.BuildingDefinition.Sawmill);
  game.startExtension(host, "Club");
  game.finishConstruction();
  game.startExtension(host, "RetroArcade");
  const site = board.getExtensionSites()[0];
  site.remainingWood = 6;
  site.siteWood = 6;
  const planks = game.getState().resources.planks;
  const preview = game.getDemolitionPreview(host);
  // the Club is finished (no recycling for the high-rise); the arcade site
  // received 12 - 6 + 6 = 12 planks
  expect(preview.recycling.planks).toBe(12);
  expect(game.demolish(host)).toBe(true);
  expect(game.getState().resources.planks).toBe(planks + 12);
  expect(board.getPlacedBuilding(CENTER)?.building.type).not.toBe("HighRise");
  expect(board.getExtensionSites()).toEqual([]);
});

test("the apartment building still accepts only one facility and then has 12 places", () => {
  const host = apartment();
  expect(game.startExtension(host, "Club")).toBe(true);
  expect(game.canStartExtension(host, "Supermarket")).toBe(false);
  game.finishConstruction();
  expect(game.canStartExtension(host, "BikeWorkshop")).toBe(false);
  expect(board.getPlacedResident(host)).toBe(12);
  expect(host.facilities).toHaveLength(1);
});
