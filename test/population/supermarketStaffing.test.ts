import { beforeEach, expect, test, vi } from "vitest";
import {
  assignCustomers,
  getServedCustomers,
  getSupermarketWorkersNeeded,
} from "../../src/population/groceries";
import { BuildingDefinition } from "../../src/engine/gameDefinitions";

let board: typeof import("../../src/engine/board");
let population: typeof import("../../src/population/populationTick");

const unlocked = () => true;

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  population = await import("../../src/population/populationTick");
  population.startPopulation(1, 0);
});

// a high-rise with `residents` places and a supermarket two tiles away
function settle(residents: number) {
  board.setBuilding({ q: 0, r: 0 }, BuildingDefinition.HighRise);
  population.setPopulation(residents, 0, unlocked);
  board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.Supermarket);
  population.updateHomes(0);
}

function noGroceries() {
  population.updateLeisureAccess(
    1,
    () => true,
    () => true,
  );
  return population
    .getSatisfactionResidents(1)
    .filter(({ groceries }) => !groceries).length;
}

test.each([
  [0, 0],
  [1, 1],
  [100, 1],
  [101, 2],
  [1500, 15],
])("%i customers need %i workers", (customers, workers) => {
  expect(getSupermarketWorkersNeeded(customers, 15)).toBe(workers);
});

test("a supermarket has at most 15 workers", () => {
  expect(getSupermarketWorkersNeeded(5000, 15)).toBe(15);
});

test("a supermarket serves 100 customers per worker, the first assigned", () => {
  expect(getServedCustomers([1, 2, 3], 0)).toEqual([]);
  const ids = Array.from({ length: 250 }, (_, i) => i);
  expect(getServedCustomers(ids, 2)).toEqual(ids.slice(0, 200));
});

test("1,501 customers leave one without local food, unless a second supermarket is in reach", () => {
  const ids = Array.from({ length: 1501 }, (_, i) => i);
  const alone = assignCustomers(
    ids.map((id) => ({ id, options: ["a"] })),
    ["a"],
  );
  expect(alone.get("a")).toHaveLength(1500);
  const shared = assignCustomers(
    ids.map((id) => ({ id, options: ["a", "b"] })),
    ["a", "b"],
  );
  expect(shared.get("a")).toHaveLength(1500);
  expect(shared.get("b")).toEqual([1500]);
});

test("customers are assigned oldest first, to the nearest supermarket with room", () => {
  const assigned = assignCustomers(
    [
      { id: 1, options: ["near", "far"] },
      { id: 2, options: ["near", "far"] },
      { id: 3, options: ["far"] },
    ],
    ["near", "far"],
    1,
  );
  expect(assigned.get("near")).toEqual([1]);
  expect(assigned.get("far")).toEqual([2]);
});

test("250 customers and 2 free workers leave exactly 50 without groceries", () => {
  settle(250);
  const { foodDemand } = population.ageResidents(0);
  const { workers, staffing } = population.staffSupermarkets(2, 1);
  expect(workers).toBe(2);
  expect(staffing).toMatchObject([{ workers: 2, needed: 3, customers: 250 }]);
  expect(noGroceries()).toBe(50);
  expect(population.ageResidents(0).foodDemand).toBe(foodDemand);
});

test("with enough workers nobody is left without groceries", () => {
  settle(250);
  expect(population.staffSupermarkets(15, 1).workers).toBe(3);
  expect(noGroceries()).toBe(0);
});

test("a supermarket without customers needs nobody", () => {
  // far from the camp, nobody lives in its reach
  board.setBuilding({ q: 12, r: 0 }, BuildingDefinition.Supermarket);
  const { workers, staffing } = population.staffSupermarkets(5, 1);
  expect(workers).toBe(0);
  expect(staffing).toMatchObject([{ workers: 0, needed: 0, customers: 0 }]);
});

test("at the same distance the older supermarket gets the customers", () => {
  board.setBuilding({ q: -3, r: 0 }, BuildingDefinition.Supermarket);
  board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.Supermarket);
  const { staffing } = population.staffSupermarkets(5, 1);
  expect(staffing.map(({ customers }) => customers)).toEqual([2, 0]);
});

test("a resident without a home is no customer", () => {
  population.setPopulation(5, 0, unlocked); // the camp holds two
  board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.Supermarket);
  const { staffing } = population.staffSupermarkets(5, 1);
  expect(staffing[0].customers).toBe(2);
});

test("a resident with a farm or an organic homestead in reach is no customer", () => {
  settle(100);
  board.setBuilding({ q: 0, r: 3 }, BuildingDefinition.OrganicHomestead);
  const { staffing } = population.staffSupermarkets(5, 1);
  expect(staffing).toMatchObject([{ workers: 0, needed: 0, customers: 0 }]);
  expect(noGroceries()).toBe(0);
});

test("a ground-floor supermarket has the same customers and staff as a standalone one", () => {
  settle(250);
  const standalone = population.staffSupermarkets(5, 1).staffing[0];
  board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.Woodcutter);
  const host = board.getPlacedBuilding({ q: 3, r: 0 })!;
  host.facilities = [
    {
      building: BuildingDefinition.Supermarket,
      center: host.center,
      sequence: host.sequence,
      facilityOf: host,
    },
  ];
  const ground = population.staffSupermarkets(5, 1).staffing[0];
  expect(ground.supermarket).not.toBe(standalone.supermarket);
  expect(ground).toMatchObject({
    workers: standalone.workers,
    needed: standalone.needed,
    customers: standalone.customers,
  });
});

test("the supermarkets are staffed oldest first and share the workers", () => {
  settle(250);
  board.setBuilding({ q: 3, r: 1 }, BuildingDefinition.Supermarket);
  const { staffing } = population.staffSupermarkets(2, 1);
  // the customers go to the nearest one, the workers to the older one first
  expect(
    staffing.map(({ customers }) => customers).sort((a, b) => a - b),
  ).toEqual([0, 250]);
  expect(staffing.reduce((sum, { workers }) => sum + workers, 0)).toBe(2);
});

test("the report of a supermarket names its customers, served residents and workers", () => {
  settle(250);
  population.staffSupermarkets(2, 1);
  const placed = board.getPlacedBuilding({ q: 3, r: 0 })!;
  expect(population.getSupermarketReport(placed)).toEqual({
    customers: 250,
    served: 200,
    workers: 2,
    needed: 3,
    maxWorkers: 15,
  });
});

test("without a food source in reach the reason is no source", () => {
  board.setBuilding({ q: 0, r: 0 }, BuildingDefinition.HighRise);
  population.setPopulation(100, 0, unlocked);
  population.updateHomes(0);
  population.staffSupermarkets(5, 1);
  const gaps = population.getGroceryGaps();
  expect(gaps.noSource).toBeGreaterThan(0);
  expect(gaps.full + gaps.unstaffed).toBe(0);
});

test("residents beyond the 1,500 customers of the only supermarket in reach find it full", () => {
  board.setBuilding({ q: 0, r: 0 }, BuildingDefinition.Skyscraper);
  board.setBuilding({ q: 3, r: -4 }, BuildingDefinition.Skyscraper);
  population.setPopulation(1600, 0, unlocked);
  board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.Supermarket);
  population.updateHomes(0);
  population.staffSupermarkets(15, 1);
  expect(population.getGroceryGaps()).toEqual({
    noSource: 0,
    full: 100,
    unstaffed: 0,
  });
});

test("customers beyond the workers of the supermarket lack workers", () => {
  settle(250);
  population.staffSupermarkets(2, 1);
  expect(population.getGroceryGaps()).toEqual({
    noSource: 0,
    full: 0,
    unstaffed: 50,
  });
});

test("the neighborhood of a home counts its residents with local food and those without workers", () => {
  settle(250);
  population.staffSupermarkets(2, 1);
  population.updateLeisureAccess(
    1,
    () => true,
    () => true,
  );
  const home = board.getPlacedBuilding({ q: 0, r: 0 })!;
  expect(population.getNeighborhoodReport(home).groceries).toEqual({
    supplied: 200,
    total: 250,
    unstaffed: 50,
  });
});
