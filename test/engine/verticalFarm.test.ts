import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../src/engine/gameDefinitions";
import type { PlacedBuilding } from "../../src/engine/board";

let board: typeof import("../../src/engine/board");
let tick: typeof import("../../src/engine/productionTick");
let definitions: typeof import("../../src/engine/gameDefinitions");
let resources: typeof import("../../src/engine/resources");
let achievements: typeof import("../../src/engine/achievements");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  tick = await import("../../src/engine/productionTick");
  definitions = await import("../../src/engine/gameDefinitions");
  resources = await import("../../src/engine/resources");
  achievements = await import("../../src/engine/achievements");
  // the settlers' camp grows food of its own
  board.setBuilding({ q: 0, r: 0 }, definitions.BuildingDefinition.Forest);
  // plenty of water without workers or energy; the oldest building
  board.placeBuilding(
    { q: -10, r: 0 },
    {
      ...definitions.BuildingDefinition.Well,
      produces: { ...resources.emptyResources, water: 1000 },
      consumes: { ...resources.emptyResources },
      recycling: undefined,
    },
  );
});

const noPopulation = {
  countOccupants: () => 0,
  isIdleCinema: () => false,
  isIdleBikeWorkshop: () => false,
  isIdleVenue: () => false,
  isVenue: () => false,
  hasAudience: () => false,
  isSchool: () => false,
};
const SUNNY = { type: "sunny", sun: 1, wind: 1 } as never;

function place(center: { q: number; r: number }, building: Building) {
  board.placeBuilding(center, building);
  return board.getPlacedBuilding(center)!;
}

// the farm at (0, 5) covers (1, 5) among others; a generator at (2, 5) touches it
function farm(q = 0, r = 5) {
  return place({ q, r }, definitions.BuildingDefinition.VerticalFarm);
}

function generator(q: number, r: number, energy: number) {
  return place(
    { q, r },
    {
      ...definitions.BuildingDefinition.SolarField,
      produces: { ...resources.emptyResources, energy },
      recycling: undefined,
    },
  );
}

// a food producer without workers and energy
function meadow(q: number, r: number, food: number) {
  return place(
    { q, r },
    {
      ...definitions.BuildingDefinition.OrganicHomestead,
      resident: 0,
      produces: { ...resources.emptyResources, food },
      consumes: { ...resources.emptyResources },
    },
  );
}

type Run = {
  labor?: number;
  target?: number;
  harvest?: number;
  efficiency?: number;
  hydrogen?: number;
};

// plan, distribute energy and produce food like the weekly tick
function run({
  labor = 500,
  target = 400,
  harvest = 1,
  efficiency = 1,
  hydrogen = 0,
}: Run = {}) {
  tick.startWeek();
  const plan = tick.planVerticalFarms(labor, target, harvest, efficiency, 0);
  const first = tick.distributeEnergy(
    SUNNY,
    noPopulation,
    labor,
    hydrogen,
    plan,
  );
  const demand = tick.capVerticalDemand(
    plan,
    first.verticalFarms,
    tick.getMissingFood(labor, target, harvest, efficiency, 0).missingFood,
  );
  const energy = tick.distributeEnergy(
    SUNNY,
    noPopulation,
    labor,
    hydrogen,
    demand,
  );
  const left = tick.applyEnergy(energy);
  const food = tick.produceFood(labor, target, harvest, efficiency, 0);
  // like the weekly tick: the energy that was not used is surplus again
  const surplus = left + food.unusedEnergy;
  return { demand, energy, surplus, ...food };
}

const report = (placed: PlacedBuilding) => tick.getReport(placed)!;

test("the report names what held the farm back: workers, energy, water, or nothing", () => {
  const vertical = farm();
  generator(2, 5, 1000);
  run({ labor: 4 });
  expect(report(vertical).farmLimit).toBe("workers");
  run();
  expect(report(vertical).farmLimit).toBeUndefined();
  run({ target: 25 });
  expect(report(vertical).farmLimit).toBeUndefined();
  meadow(5, 5, 500);
  run();
  expect(report(vertical)).toMatchObject({ status: "not-needed" });
  expect(report(vertical).farmLimit).toBeUndefined();
});

test("the vertical farm is a farm in the build menu on seven tiles with the figures of the ticket", () => {
  const { BuildingDefinition, BuildingTypes, isInBuildMenu } = definitions;
  expect(BuildingTypes.VerticalFarm).toMatchObject({
    category: "SUPPLIES",
    icon: "farm/vertical-farm.svg",
  });
  expect(BuildingTypes.VerticalFarm).not.toHaveProperty("hidden");
  expect(isInBuildMenu("VerticalFarm")).toBe(true);
  expect(BuildingDefinition.VerticalFarm).toEqual({
    type: "VerticalFarm",
    size: 7,
    resident: 0,
    ecology: 0,
    cost: {
      ...resources.emptyResources,
      concrete: 400,
      steel: 200,
      labor: 3000,
    },
    maxBuilders: 40,
    produces: { ...resources.emptyResources, food: 300 },
    consumes: {
      ...resources.emptyResources,
      labor: 20,
      energy: 300,
      water: 20,
    },
    storage: { ...resources.emptyResources, food: 600 }, // two weeks
  });
  expect(BuildingDefinition.VerticalFarm.recycling).toBeUndefined();
  expect(board.getPlacedFootprint(farm())).toHaveLength(7);
});

test("water, concrete, steel and energy unlock the vertical farm", () => {
  const start = new Set(achievements.INITIAL_ACHIEVED);
  expect(achievements.getLockReason("VerticalFarm", start)).toEqual([
    "water",
    "steel",
    "concrete",
    "energy",
  ]);
  const unlocked = new Set([
    ...start,
    "water",
    "concrete",
    "steel",
    "energy",
  ] as const);
  expect(achievements.isUnlocked("VerticalFarm", unlocked)).toBe(true);
  unlocked.delete("water");
  expect(achievements.isUnlocked("VerticalFarm", unlocked)).toBe(false);
  expect(achievements.getLockReason("VerticalFarm", unlocked)).toEqual([
    "water",
  ]);
});

test("it grows 300 food with 20 workers and 300 energy", () => {
  const vertical = farm();
  generator(2, 5, 1000);
  const { food, workers, surplus } = run();
  expect(report(vertical)).toEqual({
    workers: 20,
    produced: { ...resources.emptyResources, food: 300 },
    consumed: {
      ...resources.emptyResources,
      labor: 20,
      energy: 300,
      water: 20,
    },
  });
  expect(food).toBe(300);
  expect(workers).toBe(20);
  expect(surplus).toBe(700);
  expect(tick.getEnergyFigures().used).toBe(300);
});

test("with 150 energy left it grows 150 food with 10 workers", () => {
  const vertical = farm();
  generator(2, 5, 150);
  const { energy, food } = run();
  expect(report(vertical)).toEqual({
    farmLimit: "energy",
    workers: 10,
    produced: { ...resources.emptyResources, food: 150 },
    consumed: {
      ...resources.emptyResources,
      labor: 10,
      energy: 150,
      water: 10,
    },
  });
  expect(food).toBe(150);
  // what it is missing counts as a deficit
  expect(energy.deficit).toBe(150);
  expect(energy.unpowered.has(vertical)).toBe(true);
});

test("the workers are assigned for whole food only, as far as the labor goes", () => {
  const vertical = farm();
  generator(2, 5, 1000);
  expect(run({ target: 25 }).food).toBe(25);
  expect(report(vertical).workers).toBe(2);
  expect(report(vertical).consumed.energy).toBe(25);
  // half the work efficiency: 7.5 food per worker, at most 20 workers
  run({ efficiency: 0.5 });
  expect(report(vertical).workers).toBe(20);
  expect(report(vertical).produced.food).toBe(150);
  // only 4 workers are left
  run({ labor: 4 });
  expect(report(vertical).workers).toBe(4);
  expect(report(vertical).produced.food).toBe(60);
});

test("farms that cover the food target need no workers and no energy", () => {
  const vertical = farm();
  generator(2, 5, 1000);
  meadow(5, 5, 500);
  const { demand, surplus, workers } = run();
  expect(demand.get(vertical)).toBe(0);
  expect(report(vertical)).toMatchObject({
    workers: 0,
    produced: { food: 0 },
    consumed: { energy: 0 },
    status: "not-needed",
  });
  expect(workers).toBe(0);
  expect(surplus).toBe(1000);
  expect(tick.getEnergyFigures().used).toBe(0);
});

test("a gap of 30 food takes 2 workers and 30 energy", () => {
  const vertical = farm();
  generator(2, 5, 1000);
  meadow(5, 5, 370);
  const { demand, food } = run();
  expect(demand.get(vertical)).toBe(30);
  expect(report(vertical)).toMatchObject({
    workers: 2,
    produced: { food: 30 },
    consumed: { labor: 2, energy: 30 },
  });
  expect(food).toBe(400);
  expect(tick.getEnergyFigures().used).toBe(30);
});

test("the other farms are staffed first, with the labor they need", () => {
  const vertical = farm();
  generator(2, 5, 1000);
  const other = place(
    { q: 5, r: 5 },
    {
      ...definitions.BuildingDefinition.OrganicHomestead,
      resident: 0,
      produces: { ...resources.emptyResources, food: 100 },
      consumes: { ...resources.emptyResources, labor: 10 },
    },
  );
  // the target is covered after 5 of the 10 workers; 100 stays for the others
  run({ target: 50, labor: 6 });
  expect(report(other).workers).toBe(5);
  expect(report(vertical).status).toBe("not-needed");
  // 6 labor: the farm takes all of it, the vertical farm gets none
  run({ target: 1000, labor: 6 });
  expect(report(other).workers).toBe(6);
  expect(report(vertical)).toMatchObject({
    workers: 0,
    status: "no-workers",
  });
  // the energy reserved but not used goes back to the surplus
  expect(tick.getEnergyFigures().used).toBe(0);
});

test("homes and a waterworks get their energy before it, a sawmill after it", () => {
  const { BuildingDefinition } = definitions;
  // the sawmill is the oldest building
  const sawmill = place(
    { q: 2, r: 4 },
    {
      ...BuildingDefinition.Sawmill,
      consumes: { ...BuildingDefinition.Sawmill.consumes, energy: 5 },
    },
  );
  const vertical = farm();
  generator(2, 5, 100);
  const home = place({ q: 3, r: 5 }, BuildingDefinition.AppartmentBuilding);
  const water = place({ q: 2, r: 6 }, BuildingDefinition.Waterworks);
  const { energy } = run();
  expect(energy.unpowered.has(home)).toBe(false);
  expect(energy.unpowered.has(water)).toBe(false);
  expect(energy.unpowered.has(vertical)).toBe(true);
  expect(energy.unpowered.has(sawmill)).toBe(true);
  // everything went to the homes, the water and the vertical farm
  expect(energy.surplus).toBe(0);
  expect(energy.verticalFarms.get(vertical)!.granted).toBeGreaterThan(90);
  expect(energy.verticalFarms.get(vertical)!.granted).toBeLessThan(100);
});

test("a food producer is supplied before it", () => {
  const vertical = farm();
  generator(2, 5, 100);
  const producer = place(
    { q: 2, r: 4 },
    {
      ...definitions.BuildingDefinition.OrganicHomestead,
      resident: 0,
      produces: { ...resources.emptyResources, food: 1 },
      consumes: { ...resources.emptyResources, energy: 40 },
    },
  );
  const { energy } = run();
  expect(energy.unpowered.has(producer)).toBe(false);
  expect(energy.verticalFarms.get(vertical)!.granted).toBe(60);
});

test("a storage discharges before the harvest shrinks", () => {
  const vertical = farm();
  generator(2, 5, 100);
  const battery = place(
    { q: 3, r: 5 },
    definitions.BuildingDefinition.BatteryStorage,
  );
  // a week without demand charges it: 40 in, 36 stored
  run({ target: 0 });
  expect(tick.getEnergyStorage().total.stored).toBe(36);
  const { energy, food } = run();
  expect(energy.storages.get(battery)!.discharged).toBe(36);
  expect(energy.verticalFarms.get(vertical)!.granted).toBe(136);
  expect(food).toBe(136);
  expect(report(vertical).workers).toBe(10); // 136 / 15 rounded up
});

test("a hydrogen power plant runs before the harvest shrinks", () => {
  const vertical = farm();
  generator(2, 5, 100);
  const plant = place(
    { q: 3, r: 5 },
    definitions.BuildingDefinition.HydrogenPowerPlant,
  );
  const { energy, food } = run({ hydrogen: 1000 });
  const delivered = energy.fuelCells.get(plant)!.produced.energy;
  expect(delivered).toBeGreaterThan(0);
  expect(energy.hydrogenUsed).toBeGreaterThan(0);
  expect(energy.verticalFarms.get(vertical)!.granted).toBe(100 + delivered);
  expect(food).toBe(100 + delivered);
});

test("it uses only the energy of its own network; a second one covers the gap", () => {
  const first = farm();
  const second = farm(10, -4);
  generator(12, -4, 1000);
  const { demand, food } = run();
  // both ask for the whole gap, the first gets nothing
  expect(demand.get(first)).toBe(300);
  expect(demand.get(second)).toBe(300);
  expect(report(first)).toMatchObject({
    workers: 0,
    status: "missing-resources",
  });
  expect(report(second)).toMatchObject({
    workers: 20,
    produced: { food: 300 },
  });
  expect(food).toBe(300);
});

test("farms of one network share the gap, oldest first", () => {
  const first = farm();
  const second = farm(5, 5);
  generator(2, 5, 1000);
  generator(3, 5, 1000);
  generator(7, 5, 1000);
  const { demand } = run({ target: 450 });
  expect(demand.get(first)).toBe(300);
  expect(demand.get(second)).toBe(150);
  expect(report(first).produced.food).toBe(300);
  expect(report(second).produced.food).toBe(150);
  expect(report(second).workers).toBe(10);
});

test("a farm that lacks workers hands the rest on to the next one", () => {
  const first = farm();
  const second = farm(10, -4);
  generator(2, 5, 1000);
  generator(12, -4, 1000);
  // 25 labor: the first takes 20 of them, the second grows with the other 5
  const { food } = run({ labor: 25, target: 400 });
  expect(report(first).workers).toBe(20);
  expect(report(second).workers).toBe(5);
  expect(food).toBe(375);
  // the second one reserved 300 but used 75
  expect(tick.getEnergyFigures().used).toBe(375);
});

test("the harvest does not depend on drought, frost or ecology, the farm's does", () => {
  const vertical = farm();
  generator(2, 5, 1000);
  const other = place(
    { q: 5, r: 5 },
    {
      ...definitions.BuildingDefinition.OrganicHomestead,
      resident: 0,
      produces: { ...resources.emptyResources, food: 20 },
      consumes: { ...resources.emptyResources, labor: 4 },
    },
  );
  run();
  expect(report(other).produced.food).toBe(20);
  expect(report(vertical).produced.food).toBe(300);
  // a poor harvest, as drought, frost and a low ecology make it
  run({ harvest: 0.28, target: 1000 });
  expect(report(other).produced.food).toBeCloseTo(5.6);
  expect(report(vertical).produced.food).toBe(300);
});

test("energy that was reserved but not used goes to an electrolyzer", () => {
  const { BuildingDefinition } = definitions;
  const first = farm();
  const second = farm(10, -4);
  generator(12, -4, 1000);
  generator(2, 5, 1000);
  const electrolyzer = place({ q: 13, r: -4 }, BuildingDefinition.Electrolyzer);
  place({ q: 12, r: -3 }, BuildingDefinition.Waterworks);
  // the first farm grows all 300, the second one is not needed and reserves none
  const { surplus } = run({ target: 300 });
  expect(report(first).produced.food).toBe(300);
  expect(report(second).status).toBe("not-needed");
  expect(tick.getEnergyFigures().used).toBeCloseTo(300.1);
  expect(surplus).toBeCloseTo(1700 - 0.1);
  const stock = {
    ...resources.emptyResources,
    energy: surplus,
    labor: 50,
  };
  tick.runOtherProductions(
    stock,
    { ...resources.emptyResources, hydrogen: 50 },
    1,
    noPopulation,
  );
  expect(report(electrolyzer).produced.hydrogen).toBeGreaterThan(0);
  expect(report(electrolyzer).consumed.energy).toBeGreaterThan(0);
});

test("a farm that is not needed in another network leaves its energy to the other consumers", () => {
  const first = farm();
  const second = farm(10, -4);
  generator(2, 5, 1000);
  generator(12, -4, 100);
  const sawmill = place(
    { q: 13, r: -4 },
    definitions.BuildingDefinition.Sawmill,
  );
  const { demand, energy } = run({ target: 300 });
  expect(demand.get(first)).toBe(300);
  expect(demand.get(second)).toBe(0);
  expect(report(second).status).toBe("not-needed");
  expect(energy.unpowered.has(sawmill)).toBe(false);
  expect(energy.deficit).toBe(0);
});

test("without a plan a vertical farm asks for nothing and produceFood still reports it", () => {
  const vertical = farm();
  generator(2, 5, 1000);
  const energy = tick.distributeEnergy(SUNNY, noPopulation);
  expect(energy.verticalFarms.get(vertical)!.granted).toBe(0);
  tick.startWeek();
  // no distribution was applied: there is no grant
  tick.applyEnergy({ ...energy, verticalFarms: new Map() });
  expect(tick.produceFood(500, 400, 1, 1, 0).food).toBe(0);
  expect(report(vertical).status).toBe("missing-resources");
  expect(tick.planVerticalFarms(500, 400, 1, 1, 0).get(vertical)).toBe(300);
});

test("the plan counts farms without workers and leaves nothing for a farm that is not needed", () => {
  const vertical = farm();
  place(
    { q: 5, r: 5 },
    {
      ...definitions.BuildingDefinition.OrganicHomestead,
      resident: 0,
      produces: { ...resources.emptyResources, food: 30 },
      consumes: { ...resources.emptyResources, labor: 1 },
    },
  );
  place(
    { q: 6, r: 5 },
    {
      ...definitions.BuildingDefinition.OrganicHomestead,
      resident: 0,
      produces: { ...resources.emptyResources, food: 1 },
      consumes: { ...resources.emptyResources, labor: 1 },
    },
  );
  // the first farm covers the target at once, the second is not staffed
  expect(tick.planVerticalFarms(500, 20, 1, 1, 0).get(vertical)).toBe(0);
  // without any labor the vertical farm cannot work either
  expect(tick.planVerticalFarms(0, 400, 1, 1, 0).get(vertical)).toBe(0);
});

// the water of the well from beforeEach (0: it produces none)
function setWater(water: number) {
  const well = board.getPlacedBuilding({ q: -10, r: 0 })!;
  well.building = {
    ...well.building,
    produces: { ...well.building.produces, water },
  };
}

// a real well, one worker, 20 water
function realWell(q: number, r: number) {
  return place({ q, r }, definitions.BuildingDefinition.Well);
}

test("a full harvest of 300 food uses 20 water, 15 food one", () => {
  const vertical = farm();
  generator(2, 5, 1000);
  run();
  expect(report(vertical).consumed.water).toBe(20);
  run({ target: 15 });
  expect(report(vertical).consumed.water).toBe(1);
});

test("with 10 water it grows 150 food with 150 energy, without water nothing", () => {
  const vertical = farm();
  generator(2, 5, 1000);
  setWater(10);
  const { food, surplus } = run();
  expect(report(vertical)).toEqual({
    farmLimit: "water",
    workers: 10,
    produced: { ...resources.emptyResources, food: 150 },
    consumed: {
      ...resources.emptyResources,
      labor: 10,
      energy: 150,
      water: 10,
    },
  });
  expect(food).toBe(150);
  expect(surplus).toBe(850);
  setWater(0);
  const dry = run();
  expect(report(vertical)).toMatchObject({
    workers: 0,
    produced: { food: 0 },
    consumed: { energy: 0, water: 0 },
    status: "missing-resources",
    // only the water is missing, with the full weekly demand
    missing: [{ resource: "water", amount: 20 }],
  });
  expect(dry.food).toBe(0);
  // the energy that the farm did not use stays in the surplus
  expect(dry.surplus).toBe(1000);
  expect(tick.getEnergyFigures().used).toBe(0);
});

test("a farm without energy names the energy with its full weekly demand", () => {
  const vertical = farm();
  run();
  expect(report(vertical)).toMatchObject({
    workers: 0,
    status: "missing-resources",
    missing: [{ resource: "energy", amount: 300 }],
  });
});

test("the vertical farm gets the water before a concrete plant", () => {
  const vertical = farm();
  generator(2, 5, 1000);
  const plant = place(
    { q: 3, r: 5 },
    definitions.BuildingDefinition.ConcretePlant,
  );
  setWater(20);
  const { surplus } = run();
  expect(report(vertical).produced.food).toBe(300);
  tick.runOtherProductions(
    { ...resources.emptyResources, energy: surplus, labor: 50, stone: 100 },
    { ...resources.emptyResources, concrete: 100 },
    1,
    noPopulation,
  );
  expect(report(plant)).toMatchObject({
    workers: 0,
    status: "missing-resources",
  });
  expect(tick.getWaterFigures()).toEqual({ produced: 20, used: 20 });
});

test("a well is staffed after the other farms and before the vertical farm", () => {
  const vertical = farm();
  generator(2, 5, 1000);
  setWater(0);
  const well = realWell(4, 4);
  const other = place(
    { q: 5, r: 5 },
    {
      ...definitions.BuildingDefinition.OrganicHomestead,
      resident: 0,
      produces: { ...resources.emptyResources, food: 100 },
      consumes: { ...resources.emptyResources, labor: 10 },
    },
  );
  // 11 workers: the farm takes 10, the well the last one, nobody is left
  run({ labor: 11 });
  expect(report(other).workers).toBe(10);
  expect(report(well).workers).toBe(1);
  expect(report(vertical)).toMatchObject({ workers: 0, status: "no-workers" });
  // 10 workers: the other farm takes all, no vertical farm can work, so the
  // well keeps its place in the week
  run({ labor: 10 });
  expect(report(other).workers).toBe(10);
  expect(tick.getReport(well)).toBeUndefined();
  // 12 workers: one for the vertical farm, which grows 15 food
  const { workers, waterWorkers, food } = run({ labor: 12 });
  expect(report(vertical).workers).toBe(1);
  expect(food).toBe(115);
  expect(workers).toBe(11);
  expect(waterWorkers).toBe(1);
});

test("the water of the week is counted once and no well works twice", () => {
  const vertical = farm();
  generator(2, 5, 1000);
  setWater(0);
  const well = realWell(4, 4);
  run({ target: 150 });
  expect(report(vertical).consumed.water).toBe(10);
  const rest = tick.runOtherProductions(
    { ...resources.emptyResources, energy: 100, labor: 50 },
    resources.emptyResources,
    1,
    noPopulation,
  );
  expect(rest.forestry).toBe(0);
  expect(rest.resources.labor).toBe(50);
  expect(report(well).workers).toBe(1);
  expect(report(well).produced.water).toBe(20);
  expect(tick.getWaterFigures()).toEqual({ produced: 20, used: 10 });
});

test("a well that was staffed for the farm does not work twice in a week", () => {
  const vertical = farm();
  generator(2, 5, 1000);
  setWater(0);
  const well = realWell(4, 4);
  run({ target: 150 });
  expect(report(vertical).consumed.water).toBe(10);
  const stock = { ...resources.emptyResources, energy: 100, labor: 50 };
  const water = tick.runWater(stock, resources.emptyResources, 1);
  expect(water.workers).toBe(0);
  expect(water.resources.labor).toBe(50);
  expect(report(well).workers).toBe(1);
  expect(tick.getWaterFigures()).toEqual({ produced: 20, used: 10 });
});

test("an electrolyzer that is staffed before everything else still gets the water", () => {
  const first = farm();
  generator(2, 5, 1000);
  const electrolyzer = place(
    { q: 13, r: -4 },
    definitions.BuildingDefinition.Electrolyzer,
  );
  place({ q: 12, r: -3 }, definitions.BuildingDefinition.Waterworks);
  generator(12, -4, 1000);
  const { surplus } = run({ target: 300 });
  expect(report(first).produced.food).toBe(300);
  const capacity = { ...resources.emptyResources, hydrogen: 50 };
  const stock = { ...resources.emptyResources, energy: surplus, labor: 50 };
  // the waterworks worked for the farm already; the rest of the water goes to
  // the electrolyzer when its place is staffed
  const water = tick.runWater(stock, capacity, 1);
  expect(water.workers).toBe(0);
  const result = tick.runProduction(
    "Electrolyzer",
    water.resources,
    capacity,
    1,
    noPopulation,
  );
  expect(result.workers).toBe(2);
  expect(report(electrolyzer).produced.hydrogen).toBeGreaterThan(0);
  expect(report(electrolyzer).consumed.water).toBeGreaterThan(0);
});

test("a club without a DJ reports why, the others are idle or staffed", () => {
  const club = place({ q: 8, r: 8 }, definitions.BuildingDefinition.Club);
  const stock = { ...resources.emptyResources, labor: 0 };
  const result = tick.runProduction(
    "Club",
    stock,
    resources.emptyResources,
    1,
    { ...noPopulation, isIdleVenue: () => false },
  );
  expect(result.workers).toBe(0);
  expect(report(club).status).toBe("no-workers");
  const idle = tick.runProduction("Club", stock, resources.emptyResources, 1, {
    ...noPopulation,
    isIdleVenue: () => true,
  });
  expect(idle.workers).toBe(0);
  expect(report(club).status).toBe("not-needed");
});

test("without a needed vertical farm the wells keep their place in the week", () => {
  const vertical = farm();
  generator(2, 5, 1000);
  setWater(0);
  const well = realWell(4, 4);
  const { waterWorkers } = run({ target: 0 });
  expect(waterWorkers).toBe(0);
  expect(report(vertical).status).toBe("not-needed");
  expect(tick.getReport(well)).toBeUndefined();
  const rest = tick.runOtherProductions(
    { ...resources.emptyResources, labor: 50 },
    resources.emptyResources,
    1,
    noPopulation,
  );
  expect(rest.forestry).toBe(1);
  expect(report(well).workers).toBe(1);
  expect(tick.getWaterFigures()).toEqual({ produced: 20, used: 0 });
});

test("without a vertical farm there is no plan", () => {
  expect(tick.planVerticalFarms(500, 400, 1, 1, 0).size).toBe(0);
});
