import { beforeEach, expect, test, vi } from "vitest";
import { ageInWeek } from "../../src/engine/calendar";

// no births, so that only the families of the test have small children
vi.mock("../../src/population/families", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/population/families")>()),
  BIRTH_SHARE: 0,
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let population: typeof import("../../src/population/populationTick");
let satisfaction: typeof import("../../src/population/satisfaction");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  population = await import("../../src/population/populationTick");
  satisfaction = await import("../../src/population/satisfaction");
});

const HOME = { q: 6, r: 0 };
const DAYCARE = { q: 4, r: 0 };

// 100 residents: 10 families (two parents, one child of 3) and 70 more adults
// in high-rises with plenty of food; a daycare next to them if `withDaycare`
function settle(withDaycare: boolean) {
  const { BuildingDefinition } = definitions;
  [HOME, { q: 6, r: 3 }, { q: 6, r: -3 }].forEach((center) =>
    board.setBuilding(center, BuildingDefinition.HighRise),
  );
  if (withDaycare) {
    board.setBuilding(DAYCARE, BuildingDefinition.Daycare);
  }
  game.setPopulation(100);
  const ids = game.getResidents().map(({ id }) => id);
  ids.forEach((id) => game.setResidentAge(id, 30));
  for (let family = 0; family < 10; family++) {
    const parents = [ids[2 * family], ids[2 * family + 1]];
    const child = ids[20 + family];
    game.setResidentAge(child, 3);
    game.setParents(child, parents);
  }
  return ids;
}

// a weekly tick with enough food (the stock is capped after every week)
function tick() {
  game.grantResources({ food: 5000 });
  return game.calculateWeek();
}

function adultCount() {
  const week = game.getState().week;
  return game.getResidents().filter(({ birthDate }) => {
    const age = ageInWeek(birthDate, week);
    return age >= 18 && age < 65;
  }).length;
}

function sum(
  workforce: NonNullable<ReturnType<typeof game.getState>["workforce"]>,
) {
  const { food, construction, production, forestry, education, transport } =
    workforce;
  return (
    food +
    construction +
    workforce.maintenance +
    production +
    forestry +
    education +
    transport +
    workforce.atHome +
    workforce.free
  );
}

test("10 families without a daycare have 10 workers less and the rows add up to all adults", () => {
  settle(false);
  const adults = adultCount();
  const first = tick(); // the settlement is reached in this week
  expect(first.workforce!.atHome).toBe(0);
  expect(sum(first.workforce!)).toBe(adults);
  const adultsLater = adultCount();
  const second = tick();
  expect(second.workforce!.atHome).toBe(10);
  expect(sum(second.workforce!)).toBe(adultsLater);
  // the free workers are measured against the adults without the parents at home
  expect(second.workforce!.free).toBe(second.resources.labor);
});

test("with a staffed daycare the parents work again a week later", () => {
  settle(true);
  const first = tick();
  expect(first.workforce).toMatchObject({ atHome: 0, education: 2 });
  const adults = adultCount();
  const second = tick();
  expect(second.workforce!.atHome).toBe(0);
  expect(sum(second.workforce!)).toBe(adults);
});

test("parents at home are not workers", () => {
  const ids = settle(false);
  tick();
  tick();
  const atHome = ids.filter((id) => game.getDaycareStatus(id).atHome);
  expect(atHome).toHaveLength(10);
  expect(game.getWorkerIds(atHome)).toEqual([]);
  expect(game.getWorkerIds(ids.slice(0, 20))).toHaveLength(10);
});

test("the report of a daycare counts children, workers and those looked after", () => {
  settle(true);
  tick();
  expect(game.getDaycareReport(DAYCARE)).toEqual({
    children: 10,
    lookedAfter: 10,
    workers: 2,
    needed: 2,
    maxWorkers: 10,
  });
  expect(game.getDaycareReport({ q: -3, r: 0 })).toBeUndefined();
  expect(
    population.getNeighborhoodReport(board.getPlacedBuilding(HOME)!).daycare,
  ).toEqual({ small: 10, placed: 10 });
});

test("a parent at home is as satisfied as a working parent", () => {
  const ids = settle(false);
  tick();
  tick();
  const residents = population.getSatisfactionResidents(game.getState().week);
  const atHomeId = ids.find((id) => game.getDaycareStatus(id).atHome)!;
  const atHome = residents.find(({ id }) => id === atHomeId)!;
  const working = residents.find(
    ({ id }) => id !== atHomeId && !game.getDaycareStatus(id).atHome,
  )!;
  const input = { ecology: 80, workShare: 0.6, foodFactor: 100 };
  const equal = {
    ...working,
    id: atHome.id,
    parentIds: atHome.parentIds,
    leisure: atHome.leisure,
    leisureTime: atHome.leisureTime,
    groceries: atHome.groceries,
    noisePenalty: atHome.noisePenalty,
  };
  expect(satisfaction.getResidentScore(atHome, input)).toBe(
    satisfaction.getResidentScore(equal, input),
  );
  // the work share of the week applies to everybody, at home or not
  expect(atHome.stage).toBe("Adult");
  expect(satisfaction.getRemainingTime(atHome, input, true)).toBe(
    satisfaction.getRemainingTime(working, input, true),
  );
});
