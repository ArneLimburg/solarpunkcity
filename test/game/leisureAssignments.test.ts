import { beforeEach, expect, test, vi } from "vitest";
import { birthTime } from "../../src/engine/calendar";
import { getStadiumEvent } from "../../src/population/stadium";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let population: typeof import("../../src/population/populationTick");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  population = await import("../../src/population/populationTick");
  definitions = await import("../../src/engine/gameDefinitions");
});

// two adults live in a wooden house at the camp's place, food is plenty
function settle() {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 0, r: 0 }, BuildingDefinition.WoodenHouse);
  board.setBuilding({ q: 10, r: 0 }, BuildingDefinition.Supermarket);
  game.grantResources({ food: 100 });
  const week = game.getState().week + 1;
  [...game.getResidents()].forEach((resident) => {
    population.setResidentBirthDate(resident.id, birthTime(week, 30, 0));
  });
  return [...game.getResidents()];
}

test("nobody is assigned before the first tick", () => {
  expect(game.getLeisureAssignments().size).toBe(0);
});

test("every gardener with access maps to the center of their garden, others are absent", () => {
  const [gardener, watcher] = settle();
  game.setHobby(gardener.id, "Gardening");
  game.setHobby(watcher.id, "Nature watching");
  const garden = definitions.BuildingDefinition.CommunityGarden;
  board.setBuilding({ q: 3, r: 0 }, garden);
  board.setBuilding({ q: -2, r: 0 }, garden);
  game.calculateWeek();
  const assignments = game.getLeisureAssignments();
  // the nearer garden (distance 2)
  expect(assignments.get(gardener.id)).toEqual({ q: -2, r: 0 });
  expect(assignments.has(watcher.id)).toBe(false);
});

test("the state reports the offers and the standing sites of the last tick", () => {
  const [gardener, watcher] = settle();
  game.setHobby(gardener.id, "Gardening");
  game.setHobby(watcher.id, "Nature watching");
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.CommunityGarden);
  board.setBuilding({ q: -3, r: 0 }, BuildingDefinition.CommunityGarden);
  game.calculateWeek();
  const { leisure } = game.getState();
  expect(leisure.offers.map(({ offer }) => offer)).toContain("Gardening");
  expect(
    leisure.offers.find(({ offer }) => offer === "Gardening"),
  ).toMatchObject({ capacity: 20 });
  expect(leisure.sites).toHaveLength(2);
  expect(leisure.sites[0]).toMatchObject({
    offer: "Gardening",
    type: "CommunityGarden",
    center: { q: 3, r: 0 },
    capacity: 10,
  });
  // a demolished garden is gone from the state
  board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.ClearedLand);
  expect(game.getState().leisure.sites).toHaveLength(1);
});

test("a gardener without a garden nearby is not assigned", () => {
  const [gardener] = settle();
  game.setHobby(gardener.id, "Gardening");
  board.setBuilding(
    { q: 9, r: 0 },
    definitions.BuildingDefinition.CommunityGarden,
  );
  game.calculateWeek();
  expect(game.getLeisureAssignments().has(gardener.id)).toBe(false);
});

test("a sports fan from 6 years on is assigned to the sports field, a younger child is not", () => {
  const [first, second] = settle();
  game.setHobby(first.id, "Sports");
  game.setHobby(second.id, "Sports");
  // the leisure access of the tick counts the age in the current week
  game.setResidentAge(first.id, 6);
  game.setResidentAge(second.id, 5);
  board.placeBuilding(
    { q: 2, r: 0 },
    definitions.BuildingDefinition.SportsField,
  );
  game.calculateWeek();
  const assignments = game.getLeisureAssignments();
  expect(assignments.get(first.id)).toEqual({ q: 2, r: 0 });
  expect(assignments.has(second.id)).toBe(false);
});

test("a film fan from 6 years on is assigned to a running cinema", () => {
  const [first] = settle();
  game.setHobby(first.id, "Cinema");
  game.setWeatherOverride({ sun: 1, wind: 1 });
  board.setBuilding({ q: 3, r: 0 }, definitions.BuildingDefinition.SolarField);
  board.setBuilding({ q: 2, r: 0 }, definitions.BuildingDefinition.Cinema);
  game.calculateWeek();
  expect(game.getLeisureAssignments().get(first.id)).toEqual({ q: 2, r: 0 });
});

// ten adults live next to the venue, the forests leave their labor to it
function settleForVenue(
  hobby: "Rock music" | "Classical music" | "Sports" | "Dancing",
) {
  const { BuildingDefinition } = definitions;
  BuildingDefinition.Forest.consumes.labor = 0;
  board.setBuilding(
    { q: 0, r: 0 },
    { ...BuildingDefinition.WoodenHouse, resident: 20 },
  );
  board.setBuilding({ q: 10, r: 0 }, BuildingDefinition.Supermarket);
  game.grantResources({ food: 1000 });
  game.setPopulation(10);
  const week = game.getState().week + 1;
  const residents = [...game.getResidents()];
  residents.forEach((resident) => {
    population.setResidentBirthDate(resident.id, birthTime(week, 30, 0));
    game.setHobby(resident.id, hobby);
  });
  return residents;
}

test("a rock fan is assigned to a running open-air stage", () => {
  const [first] = settleForVenue("Rock music");
  game.setWeatherOverride({ sun: 1, wind: 1 });
  // a row of fields next to the venue: one power network
  for (const q of [3, 4, 5]) {
    board.setBuilding({ q, r: 0 }, definitions.BuildingDefinition.SolarField);
  }
  board.setBuilding(
    { q: 2, r: 0 },
    definitions.BuildingDefinition.OpenAirStage,
  );
  game.calculateWeek();
  expect(game.getLeisureAssignments().get(first.id)).toEqual({ q: 2, r: 0 });
});

test("a classical music fan is assigned to a running concert hall", () => {
  const [first] = settleForVenue("Classical music");
  board.setBuilding({ q: 2, r: 0 }, definitions.BuildingDefinition.ConcertHall);
  game.calculateWeek();
  expect(game.getLeisureAssignments().get(first.id)).toEqual({ q: 2, r: 0 });
});

test("a dancer is assigned to a running club", () => {
  const [first] = settleForVenue("Dancing");
  game.setWeatherOverride({ sun: 1, wind: 1 });
  for (const q of [3, 4, 5]) {
    board.setBuilding({ q, r: 0 }, definitions.BuildingDefinition.SolarField);
  }
  board.setBuilding({ q: 2, r: 0 }, definitions.BuildingDefinition.Club);
  game.calculateWeek();
  expect(game.getLeisureAssignments().get(first.id)).toEqual({ q: 2, r: 0 });
});

test("a sports fan and a rock fan are assigned to a running stadium in the weeks of their event only", () => {
  const [sports, rock] = settleForVenue("Sports");
  game.setHobby(rock.id, "Rock music");
  game.setWeatherOverride({ sun: 1, wind: 1 });
  // next to the stadium, which covers the tiles up to q = 6
  for (const q of [7, 8, 9]) {
    board.setBuilding({ q, r: 0 }, definitions.BuildingDefinition.SolarField);
  }
  // the two settlers staff the stadium; its 22 workers are not the point here
  definitions.BuildingDefinition.Stadium.consumes.labor = 2;
  board.setBuilding({ q: 4, r: 0 }, definitions.BuildingDefinition.Stadium);
  const seen = { match: 0, concert: 0 };
  for (let i = 0; i < 8; i++) {
    game.calculateWeek();
    // the tick ran in the week before the one the state shows now
    const event = getStadiumEvent(game.getState().week - 1);
    const assignments = game.getLeisureAssignments();
    // access outlasts the event, the audience of the other event stays home
    expect(assignments.has(sports.id)).toBe(event === "match");
    expect(assignments.has(rock.id)).toBe(event === "concert");
    seen[event]++;
  }
  expect(seen.match).toBeGreaterThan(0);
  expect(seen.concert).toBeGreaterThan(0);
});

test("a theater goer is assigned to a staffed theater", () => {
  const [first] = settle();
  game.setHobby(first.id, "Theater");
  board.placeBuilding({ q: 2, r: 0 }, definitions.BuildingDefinition.Theater);
  game.calculateWeek();
  expect(game.getLeisureAssignments().get(first.id)).toEqual({ q: 2, r: 0 });
});

test("a child with a playground is assigned to it, a garden wins for a gardening child", () => {
  const [first, second] = settle();
  game.setHobby(first.id, "Gardening");
  game.setHobby(second.id, "Nature watching");
  const week = game.getState().week + 1;
  population.setResidentBirthDate(first.id, birthTime(week, 10, 0));
  population.setResidentBirthDate(second.id, birthTime(week, 10, 0));
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.Playground);
  board.setBuilding({ q: -2, r: 0 }, BuildingDefinition.CommunityGarden);
  game.calculateWeek();
  const assignments = game.getLeisureAssignments();
  expect(assignments.get(first.id)).toEqual({ q: -2, r: 0 });
  expect(assignments.get(second.id)).toEqual({ q: 3, r: 0 });
});
