import { expect, test } from "vitest";
import type { PlacedBuilding } from "../../src/engine/board";
import { BuildingDefinition } from "../../src/engine/gameDefinitions";
import type { BuildingType } from "../../src/engine/gameDefinitions";
import {
  getArrears,
  getCityCondition,
  getCondition,
  getMaintenanceLabor,
  getYearlyNeed,
  maintainBuildings,
  needsUpkeep,
} from "../../src/engine/maintenance";

function finished(type: BuildingType, sequence: number): PlacedBuilding {
  return {
    building: BuildingDefinition[type],
    center: { q: sequence, r: 0 },
    sequence,
  };
}

const WEEKS_10_YEARS = 520;

test("over 10 years a farm receives 78 worker-weeks and a high-rise 1,500", () => {
  const farm = finished("Farm", 1);
  const tower = finished("HighRise", 2);
  expect(farm.building.cost.labor).toBe(156);
  expect(tower.building.cost.labor).toBe(3000);
  let farmWork = 0;
  let towerWork = 0;
  for (let week = 0; week < WEEKS_10_YEARS; week++) {
    const before = [getArrears(farm), getArrears(tower)];
    const { workers } = maintainBuildings([farm, tower], 1000);
    const need = [getYearlyNeed(farm), getYearlyNeed(tower)].map((n) => n / 52);
    farmWork += before[0] + need[0] - getArrears(farm);
    towerWork += before[1] + need[1] - getArrears(tower);
    expect(workers).toBeLessThanOrEqual(1000);
  }
  expect(Math.abs(farmWork - 78)).toBeLessThanOrEqual(1);
  expect(Math.abs(towerWork - 1500)).toBeLessThanOrEqual(1);
});

test("0, 1, 3 and 5 yearly needs give a condition of 100, 100, 75 and 50 %", () => {
  const farm = finished("Farm", 1);
  const yearly = getYearlyNeed(farm);
  const condition = (years: number) => {
    farm.maintenanceArrears = years * yearly;
    return getCondition(farm);
  };
  expect(condition(0)).toBe(100);
  expect(condition(1)).toBe(100);
  expect(condition(3)).toBeCloseTo(75);
  expect(condition(5)).toBeCloseTo(50);
  expect(condition(9)).toBeCloseTo(50);
});

test("a building without construction labor has a condition of 100 %", () => {
  const forest = finished("Forest", 1);
  expect(getCondition(forest)).toBe(100);
  expect(needsUpkeep(forest)).toBe(false);
});

test("the city condition is weighted by construction labor", () => {
  const farm = finished("Farm", 1);
  const tower = finished("HighRise", 2);
  const house = finished("WoodenHouse", 3);
  const facility = finished("Supermarket", 4);
  facility.facilityOf = house;
  expect(getCityCondition([])).toEqual({ average: 100, neglected: 0 });
  farm.maintenanceArrears = 5 * getYearlyNeed(farm);
  const labor = farm.building.cost.labor + tower.building.cost.labor;
  expect(getCityCondition([farm, tower, facility])).toEqual({
    average:
      (50 * farm.building.cost.labor + 100 * tower.building.cost.labor) / labor,
    neglected: 1,
  });
});

test("a building with solar over its fields needs 5 % of all labors", () => {
  const farm = finished("Farm", 1);
  farm.extensions = ["FieldSolar", "FieldSolar"];
  farm.fields = [0, 3];
  expect(getMaintenanceLabor(farm)).toBe(156 + 2 * 32);
  expect(getYearlyNeed(farm)).toBeCloseTo((156 + 2 * 32) * 0.05);
  farm.extensions = ["FieldSolar", "FieldSolar", "FieldSolar"];
  farm.fields = [0, 1, 2];
  expect(getMaintenanceLabor(farm)).toBe(156 + 3 * 32);
});

test("a ground-floor facility is counted with its house, not on its own", () => {
  const house = finished("WoodenHouse", 1);
  const facility = finished("Supermarket", 2);
  facility.facilityOf = house;
  maintainBuildings([house, facility], 0);
  expect(getArrears(facility)).toBe(0);
  expect(getArrears(house)).toBeGreaterThan(0);
});

test("buildings without construction labor need nothing", () => {
  const forest = finished("Forest", 1);
  expect(maintainBuildings([forest], 10)).toEqual({
    workers: 0,
    need: 0,
    arrears: 0,
  });
  expect(forest.maintenanceArrears).toBeUndefined();
});

test("arrears rise without free workers and stop at five yearly needs", () => {
  const farm = finished("Farm", 1);
  expect(getArrears(farm)).toBe(0);
  maintainBuildings([farm], 0);
  expect(getArrears(farm)).toBeCloseTo(7.8 / 52);
  for (let week = 0; week < 52 * 6; week++) {
    maintainBuildings([farm], 0);
  }
  expect(getArrears(farm)).toBeCloseTo(5 * 7.8);
});

test("arrears are worked off at no more than twice the weekly need, rounded up", () => {
  const towers = [1, 2, 3].map((sequence) => finished("HighRise", sequence));
  for (const tower of towers) {
    tower.maintenanceArrears = 100;
  }
  // weekly need: 3 x 150 / 52 = 8.65 -> limit 18
  const result = maintainBuildings(towers, 1000);
  expect(result.workers).toBe(18);
  expect(result.arrears).toBeCloseTo(300 + 3 * (150 / 52) - 18);
});

test("only whole worker-weeks of the arrears of the city are worked", () => {
  const farm = finished("Farm", 1);
  farm.maintenanceArrears = 0.3;
  const result = maintainBuildings([farm], 5);
  expect(result.workers).toBe(0);
  expect(getArrears(farm)).toBeCloseTo(0.45);
});

test("free workers limit the work and the highest relative arrears come first, ties to the older", () => {
  const old = finished("Farm", 1);
  const young = finished("Farm", 2);
  const tower = finished("HighRise", 3);
  old.maintenanceArrears = 4;
  young.maintenanceArrears = 4;
  tower.maintenanceArrears = 4; // far below its yearly need of 150
  expect(maintainBuildings([tower, young, old], 1).workers).toBe(1);
  expect(getArrears(old)).toBeCloseTo(3 + 7.8 / 52);
  expect(getArrears(young)).toBeCloseTo(4 + 7.8 / 52);
  expect(getArrears(tower)).toBeCloseTo(4 + 150 / 52);
  young.maintenanceArrears = 6;
  maintainBuildings([old, young, tower], 1);
  expect(getArrears(young)).toBeLessThan(5.5);
});

test("when the workers reach every building the order does not matter", () => {
  const farm = finished("Farm", 1);
  farm.maintenanceArrears = 0.85;
  expect(maintainBuildings([farm], 5).workers).toBe(1);
  expect(getArrears(farm)).toBeCloseTo(0);
});

test("a worker spent on small arrears does the rest of the arrears", () => {
  const farm = finished("Farm", 1);
  farm.maintenanceArrears = 1.5;
  const result = maintainBuildings([farm], 5);
  expect(result.workers).toBe(1);
  expect(getArrears(farm)).toBeCloseTo(0.5 + 7.8 / 52);
});

test("a worker-week is shared between several small arrears", () => {
  const farms = [1, 2, 3].map((sequence) => finished("Farm", sequence));
  farms[0].maintenanceArrears = 0.6;
  farms[1].maintenanceArrears = 0.6;
  farms[2].maintenanceArrears = 0.6;
  // total 1.05 + 3 x 0.15 = 2.25: two workers, limit ceil(2 x 0.45) = 1
  const result = maintainBuildings(farms, 5);
  expect(result.workers).toBe(1);
  expect(result.arrears).toBeCloseTo(2.25 - 1);
  expect(getArrears(farms[0])).toBeCloseTo(0);
  expect(getArrears(farms[1])).toBeCloseTo(0.5);
  expect(getArrears(farms[2])).toBeCloseTo(0.75);
});

test("over 10 years 100 farms cost as many workers as the work they receive", () => {
  const farms = Array.from({ length: 100 }, (_, i) => finished("Farm", i));
  let spent = 0;
  for (let week = 0; week < WEEKS_10_YEARS; week++) {
    spent += maintainBuildings(farms, 1000).workers;
  }
  const open = farms.reduce((sum, farm) => sum + getArrears(farm), 0);
  expect(Math.abs(spent + open - 78 * 100)).toBeLessThanOrEqual(1e-6);
  expect(Math.abs(spent - 78 * 100)).toBeLessThanOrEqual(100);
});

test("a week with 20,000 buildings (timing is logged)", () => {
  const buildings = Array.from({ length: 20000 }, (_, i) =>
    finished(i % 2 ? "Farm" : "HighRise", i),
  );
  for (const placed of buildings) {
    placed.maintenanceArrears = (placed.sequence % 7) + 1;
  }
  const start = performance.now();
  const { workers } = maintainBuildings(buildings, 100000);
  const milliseconds = performance.now() - start;
  console.log(`maintenance of 20,000 buildings: ${milliseconds.toFixed(1)} ms`);
  expect(workers).toBeGreaterThan(0);
});
