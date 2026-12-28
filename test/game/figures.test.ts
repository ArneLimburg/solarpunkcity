import { beforeEach, expect, test, vi } from "vitest";
import { ageInWeek } from "../../src/engine/calendar";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

// ten apartment buildings along a row, so that the residents live far apart
function addApartments() {
  for (let i = 0; i < 10; i++) {
    board.setBuilding(
      { q: i - 5, r: 6 },
      definitions.BuildingDefinition.AppartmentBuilding,
    );
  }
}

test("with 5,000 residents the weekly lists for the map have at most 1,000 entries", () => {
  addApartments();
  game.setPopulation(5000);
  const figures = game.chooseFigureResidents([], undefined, { x: 0, z: 0 });
  expect(figures).toHaveLength(1000);
  const lists = game.getFigureLists(figures.map(({ id }) => id));
  expect(lists.workerIds.length).toBeGreaterThan(0);
  expect(lists.homes.size).toBeGreaterThan(0);
  expect(lists.workerIds.length).toBeLessThanOrEqual(1000);
  expect(lists.assignments.size).toBeLessThanOrEqual(1000);
  expect(lists.places.size).toBeLessThanOrEqual(1000);
  expect(lists.homes.size).toBeLessThanOrEqual(1000);
  expect(lists.bikes.size).toBeLessThanOrEqual(1000);
});

test("the lists of the figures are those of the full lists restricted to them", () => {
  addApartments();
  game.setPopulation(60);
  const ids = game
    .getResidents()
    .map(({ id }) => id)
    .filter((id) => id % 3 === 0);
  const lists = game.getFigureLists(ids);
  expect(lists.workerIds).toEqual(
    game.getWorkerIds().filter((id) => ids.includes(id)),
  );
  expect(lists.homes).toEqual(
    new Map([...game.getHomeTiles()].filter(([id]) => ids.includes(id))),
  );
  expect(lists.places).toEqual(game.getSchoolPlaces(ids));
  expect(lists.assignments).toEqual(game.getLeisureAssignments(ids));
  expect(lists.bikes).toEqual(game.getBikeResidents(ids));
});

test("the statistics have the age bands and life stages of the residents", async () => {
  const { getStatistics, recordStatistics } = await import(
    "../../src/stats/statisticsStore"
  );
  addApartments();
  game.setPopulation(400);
  const state = game.calculateWeek();
  recordStatistics(state);
  const residents = game.getResidents();
  const bands: number[] = [];
  const stages = { Child: 0, Adult: 0, Retired: 0 };
  let toddlers = 0;
  for (const { birthDate } of residents) {
    const age = ageInWeek(birthDate, state.week);
    const band = Math.floor(age / 5);
    while (bands.length <= band) bands.push(0);
    bands[band]++;
    stages[age < 18 ? "Child" : age < 65 ? "Adult" : "Retired"]++;
    if (age < 6) toddlers++;
  }
  expect(state.ageBands).toEqual(bands);
  expect(state.lifeStageCounts).toEqual(stages);
  expect(state.toddlers).toBe(toddlers);
  expect(getStatistics().ageBands).toEqual(bands);
  expect(getStatistics().lifeStageCounts).toEqual(stages);
  // the state holds copies
  state.ageBands.push(1);
  expect(game.getState().ageBands).toEqual(bands);
});

test("the family of a resident is found by ID", () => {
  const [parent, child] = game.getResidents();
  game.setParents(child.id, [parent.id]);
  expect(game.getFamilyOf(child.id).parents.map(({ id }) => id)).toEqual([
    parent.id,
  ]);
  expect(game.getFamilyOf(parent.id).children.map(({ id }) => id)).toEqual([
    child.id,
  ]);
  expect(game.getResident(child.id)?.parentIds).toEqual([parent.id]);
});
