import { beforeEach, expect, test, vi } from "vitest";
import { birthTime } from "../../src/engine/calendar";
import { BuildingDefinition } from "../../src/engine/gameDefinitions";
import { hexToPixel } from "../../src/engine/hexGeometry";

let board: typeof import("../../src/engine/board");
let population: typeof import("../../src/population/populationTick");

const unlocked = () => true;
const origin = { x: 0, z: 0 };

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  population = await import("../../src/population/populationTick");
  population.startPopulation(1, 0);
});

// houses on a line of tiles, one tile apart; returns their centers
function addHouses(count: number) {
  const centers = Array.from({ length: count }, (_, i) => ({
    q: 2 + i,
    r: 5,
  }));
  for (const center of centers) {
    board.setBuilding(center, BuildingDefinition.WoodenHouse);
  }
  return centers;
}

test("getResident finds a resident by ID, unknown IDs and an empty roster give none", () => {
  const [first, second] = population.getResidents();
  expect(population.getResident(second.id)).toBe(second);
  expect(population.getResident(first.id)).toBe(first);
  expect(population.getResident(-1)).toBeUndefined();
  expect(population.getResident(second.id + 100)).toBeUndefined();
  population.setPopulation(0, 0, unlocked);
  expect(population.getResident(first.id)).toBeUndefined();
});

test("the age profile is kept until the roster or the week changes", () => {
  const [first] = population.getResidents();
  population.setResidentBirthDate(first.id, birthTime(0, 70, 0));
  const profile = population.getPopulationProfile(0);
  expect(profile.lifeStageCounts.Retired).toBe(1);
  expect(population.getPopulationProfile(0)).toBe(profile);
  expect(population.getPopulationProfile(1)).not.toBe(profile);
  population.setResidentBirthDate(first.id, birthTime(0, 1, 0));
  const changed = population.getPopulationProfile(1);
  expect(changed.toddlers).toBe(1);
  expect(changed.lifeStageCounts.Retired).toBe(0);
});

test("the home tiles, workers, bikes and leisure sites of given residents are those of the full lists", () => {
  addHouses(1);
  board.placeBuilding({ q: 3, r: 0 }, BuildingDefinition.BikeWorkshop);
  board.placeBuilding({ q: 2, r: 1 }, BuildingDefinition.CommunityGarden);
  population.setPopulation(6, 0, unlocked); // the camp holds 2, the house 5
  const residents = population.getResidents();
  for (const { id } of residents) {
    population.setResidentBirthDate(id, birthTime(0, 30, 0));
    population.setResidentHobby(id, "Gardening");
  }
  population.updateLeisureAccess(
    0,
    () => true,
    () => true,
  );
  const ids = [residents[0].id, residents[3].id, -1];
  const only = (ofAll: Map<number, unknown>) =>
    new Map([...ofAll].filter(([id]) => ids.includes(id)));
  const homes = population.getHomeTiles();
  expect(homes.size).toBe(6);
  expect(population.getHomeTiles(ids)).toEqual(only(homes));
  expect(population.getHomeTiles(ids).size).toBe(2);
  const leisure = population.getLeisureAssignments();
  expect(leisure.size).toBeGreaterThan(0);
  const visitors = [[...leisure.keys()][0], residents[5].id, -1];
  expect(population.getLeisureAssignments(visitors)).toEqual(
    new Map([...leisure].filter(([id]) => visitors.includes(id))),
  );
  expect(population.getLeisureAssignments(visitors).size).toBeGreaterThan(0);
  expect(population.getLeisureAssignments([-1]).size).toBe(0);
  const bikes = population.getBikeResidents();
  expect(bikes.size).toBeGreaterThan(0);
  expect(population.getBikeResidents(ids)).toEqual(
    new Set([...bikes].filter((id) => ids.includes(id))),
  );
  const workers = population.getWorkerIds(0);
  expect(workers).toHaveLength(6);
  expect(population.getWorkerIds(0, ids)).toEqual([
    residents[0].id,
    residents[3].id,
  ]);
  population.setResidentBirthDate(residents[0].id, birthTime(0, 10, 0));
  expect(population.getWorkerIds(0, ids)).toEqual([residents[3].id]);
});

test("a resident without a home has no home tiles and no bike reach", () => {
  const [first] = population.getResidents();
  population.setPopulation(4, 0, unlocked); // two of them have no home
  const unhoused = population.getResidents().at(-1)!;
  expect(population.getHome(unhoused.id)).toBeUndefined();
  expect(population.getHomeTiles([unhoused.id, first.id]).size).toBe(1);
  expect(population.getBikeResidents([unhoused.id]).size).toBe(0);
});

test("up to the limit everybody has a figure", () => {
  expect(population.chooseFigureResidents([], undefined, origin)).toEqual(
    population.getResidents(),
  );
  const all = population.chooseFigureResidents([], undefined, origin, 2);
  expect(all).toEqual(population.getResidents());
  expect(all).not.toBe(population.getResidents()); // a copy
});

test("above the limit the figures are chosen from the homes nearest to the camera", () => {
  const [near, far] = addHouses(2).map(({ q, r }) => hexToPixel(q, r));
  population.setPopulation(10, 0, unlocked); // camp 2, houses 5 + 3
  const livingIn = (home: { q: number; r: number }) =>
    population.getOccupants(board.getPlacedBuilding(home)!).map(({ id }) => id);
  const nearHome = livingIn({ q: 2, r: 5 });
  const farHome = livingIn({ q: 3, r: 5 });
  expect(nearHome).toHaveLength(5);
  expect(farHome).toHaveLength(3);
  const ids = (list: { id: number }[]) => list.map(({ id }) => id);
  // camera at the second house: its residents first, then the first house
  const atFar = population.chooseFigureResidents([], undefined, far, 5);
  expect(ids(atFar)).toEqual(
    [...farHome, ...nearHome.slice(0, 2)].sort((a, b) => a - b),
  );
  // the same city, the camera at the first house
  const atNear = population.chooseFigureResidents([], undefined, near, 5);
  expect(ids(atNear)).toEqual([...nearHome].sort((a, b) => a - b));
  // the choice is kept until the population changes, then it follows
  population.setPopulation(11, 0, unlocked);
  expect(population.chooseFigureResidents([], undefined, near, 5)).toHaveLength(
    5,
  );
});

test("the selected resident and the residents of their home come first, the unhoused wait at the origin", () => {
  const centers = addHouses(2);
  population.setPopulation(10, 0, unlocked);
  const homeOf = (center: { q: number; r: number }) =>
    population
      .getOccupants(board.getPlacedBuilding(center)!)
      .map(({ id }) => id);
  const selectedId = homeOf(centers[1])[0];
  const camera = hexToPixel(centers[0].q, centers[0].r);
  const chosen = population
    .chooseFigureResidents([], selectedId, camera, 4)
    .map(({ id }) => id);
  expect(chosen).toHaveLength(4);
  expect(chosen).toContain(selectedId);
  // an unknown ID selects nobody
  expect(
    population.chooseFigureResidents([], -1, camera, 4).map(({ id }) => id),
  ).toEqual(homeOf(centers[0]).slice(0, 4));
  // the residents of the home of the selected resident follow it
  expect(chosen.filter((id) => homeOf(centers[1]).includes(id))).toHaveLength(
    3,
  );
  // a selected resident with a figure counts at the place of the figure
  const shown = [{ id: selectedId, x: camera.x, z: camera.z, inView: true }];
  const atFigure = population
    .chooseFigureResidents(shown, selectedId, origin, 4)
    .map(({ id }) => id);
  expect(atFigure).toContain(selectedId);
  // a selected resident without a home is at the origin
  const [first] = population.getResidents();
  population.setPopulation(14, 0, unlocked);
  const unhoused = population.getResidents().at(-1)!;
  expect(population.getHome(unhoused.id)).toBeUndefined();
  expect(
    population
      .chooseFigureResidents([], unhoused.id, camera, 3)
      .map(({ id }) => id),
  ).toContain(unhoused.id);
  expect(first).toBeDefined();
});
