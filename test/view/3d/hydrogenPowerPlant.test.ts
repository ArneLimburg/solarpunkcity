import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../../src/engine/gameDefinitions";
import { emptyResources } from "../../../src/engine/resources";

// neutral weather: these tests check the fuel cell rules, not the weather
vi.mock("../../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", sun: 1, wind: 1 }),
}));

let board: typeof import("../../../src/engine/board");
let game: typeof import("../../../src/game/game");
let production: typeof import("../../../src/engine/productionTick");
let definitions: typeof import("../../../src/engine/gameDefinitions");
let nextQ = 0;

beforeEach(async () => {
  vi.resetModules();
  nextQ = 0;
  board = await import("../../../src/engine/board");
  game = await import("../../../src/game/game");
  production = await import("../../../src/engine/productionTick");
  definitions = await import("../../../src/engine/gameDefinitions");
  game.grantResources({ wood: 100, planks: 100, labor: 100 });
});

function place(b: Building) {
  const center = { q: nextQ++, r: 5 };
  board.placeBuilding(center, b);
  return board.getPlacedBuilding(center)!;
}

// a building that only produces and consumes energy
function building(energyProduced: number, energyConsumed: number): Building {
  return {
    ...definitions.BuildingDefinition.SolarField,
    produces: { ...emptyResources, energy: energyProduced },
    consumes: { ...emptyResources, energy: energyConsumed },
    recycling: undefined,
  };
}

// a hydrogen power plant with the given labor (the start has a single adult)
function plant(labor = 0): Building {
  const { HydrogenPowerPlant } = definitions.BuildingDefinition;
  return {
    ...HydrogenPowerPlant,
    consumes: { ...HydrogenPowerPlant.consumes, labor },
  };
}

// one weekly distribution applied; returns it and the hydrogen it used
function week(hydrogen: number) {
  game.grantResources({
    hydrogen: hydrogen - game.getState().resources.hydrogen,
  });
  const distribution = game.distributeEnergy(0, 100);
  production.applyEnergy(distribution);
  return distribution;
}

test("the hydrogen power plant has the specified figures and is in the build menu", () => {
  expect(definitions.BuildingDefinition.HydrogenPowerPlant).toMatchObject({
    size: 1,
    ecology: 0,
    cost: { planks: 40, labor: 300 },
    produces: { energy: 50 },
    consumes: { labor: 2 },
  });
  expect(
    definitions.BuildingDefinition.HydrogenPowerPlant.consumes.hydrogen,
  ).toBeCloseTo(27.78, 2);
  expect(definitions.BuildingTypes.HydrogenPowerPlant.category).toBe("ENERGY");
  expect(definitions.isInBuildMenu("HydrogenPowerPlant")).toBe(true);
  expect(game.canPlace("HydrogenPowerPlant", { q: 1, r: 1 })).toBe(true);
});

test("in a week without deficit it uses no hydrogen", () => {
  place(building(10, 5));
  const fuelCell = place(plant());
  const distribution = week(20);
  expect(distribution.hydrogenUsed).toBe(0);
  expect(distribution.produced).toBe(10);
  expect(distribution.fuelCells.get(fuelCell)?.status).toBe("not-needed");
  expect(game.getBuildingReport(fuelCell.center)?.status).toBe("not-needed");
});

test("a deficit of 9 uses 5 hydrogen and delivers 9", () => {
  place(building(1, 10));
  const fuelCell = place(plant(1));
  const distribution = week(20);
  expect(distribution.hydrogenUsed).toBeCloseTo(5);
  expect(distribution.produced).toBe(10);
  expect(distribution.unpowered.size).toBe(0);
  expect(distribution.fuelCells.get(fuelCell)).toMatchObject({
    workers: 1,
    produced: { energy: 9 },
  });
  expect(distribution.fuelCellWorkers).toBe(1);
});

test("a calculated week takes the hydrogen and the labor", () => {
  place(building(1, 10));
  place(plant(1));
  game.grantResources({ hydrogen: 20 });
  game.calculateWeek();
  expect(game.getState().resources.hydrogen).toBeCloseTo(15);
  expect(game.getState().energyProduced).toBe(10);
});

test("it delivers at most 50 energy", () => {
  place(building(0, 50));
  place(building(0, 50));
  place(plant());
  const limited = week(100);
  expect(limited.produced).toBe(50);
  expect(limited.deficit).toBe(50);
  expect(limited.hydrogenUsed).toBeCloseTo(50 / 1.8);
});

test("it stops when the hydrogen runs out", () => {
  place(building(0, 30));
  const fuelCell = place(plant());
  const distribution = week(5);
  // 5 hydrogen give 9 energy, which is not enough for the consumer
  expect(distribution.hydrogenUsed).toBe(0);
  expect(distribution.unpowered.size).toBe(1);
  place(building(0, 9));
  const second = week(5);
  expect(second.hydrogenUsed).toBeCloseTo(5);
  expect(second.fuelCells.get(fuelCell)?.produced.energy).toBe(9);
  const empty = week(0);
  expect(empty.hydrogenUsed).toBe(0);
  expect(empty.fuelCells.get(fuelCell)?.status).toBe("missing-resources");
  // the full weekly demand of hydrogen
  expect(empty.fuelCells.get(fuelCell)?.missing).toEqual([
    {
      resource: "hydrogen",
      amount:
        definitions.BuildingDefinition.HydrogenPowerPlant.consumes.hydrogen,
    },
  ]);
});

test("without its labor it produces nothing", () => {
  place(building(1, 10));
  const fuelCell = place(plant(2));
  game.grantResources({ hydrogen: 20 });
  const distribution = game.distributeEnergy(0, 1);
  expect(distribution.hydrogenUsed).toBe(0);
  expect(distribution.fuelCells.get(fuelCell)?.status).toBe("no-workers");
  expect(distribution.fuelCells.get(fuelCell)?.missing).toBeUndefined();
  expect(distribution.unpowered.size).toBe(1);
});

test("the storages discharge before the plant", () => {
  place(building(1, 10));
  place(definitions.BuildingDefinition.BatteryStorage);
  // charge the battery with a surplus first
  const producer = place(building(40, 0));
  place(plant());
  expect(week(20).hydrogenUsed).toBe(0);
  board.setBuilding(producer.center, definitions.BuildingDefinition.Forest);
  // 36 stored cover the deficit of 9: no hydrogen is used
  const distribution = week(20);
  expect(distribution.hydrogenUsed).toBe(0);
  expect(distribution.unpowered.size).toBe(0);
  expect(production.getEnergyStorage().total.discharged).toBe(9);
});

test("a plant delivers only into its own network", () => {
  place(building(1, 10));
  nextQ++; // a gap: the plant is in another network
  const fuelCell = place(plant());
  const apart = week(20);
  expect(apart.hydrogenUsed).toBe(0);
  expect(apart.unpowered.size).toBe(1);
  expect(apart.fuelCells.get(fuelCell)?.status).toBe("not-needed");
  // a building between them joins the networks
  board.placeBuilding(
    { q: 1, r: 5 },
    definitions.BuildingDefinition.SolarField,
  );
  const joined = week(20);
  // the solar field between them adds 2: a deficit of 7
  expect(joined.hydrogenUsed).toBeCloseTo(7 / 1.8);
  expect(joined.unpowered.size).toBe(0);
});

test("a storage charges and discharges only in its own network", () => {
  const producer = place(building(40, 0));
  place(definitions.BuildingDefinition.BatteryStorage);
  nextQ++; // a gap: the consumer is in another network
  place(building(0, 10));
  const charging = week(0);
  expect(production.getEnergyStorage().total.charged).toBe(40);
  expect(charging.unpowered.size).toBe(1);
  board.setBuilding(producer.center, definitions.BuildingDefinition.Forest);
  const idle = week(0);
  // the stored energy stays in its network
  expect(idle.unpowered.size).toBe(1);
  expect(production.getEnergyStorage().total.discharged).toBe(0);
  expect(production.getEnergyStorage().total.stored).toBeGreaterThan(0);
  // a building between them joins the networks
  board.placeBuilding({ q: 2, r: 5 }, definitions.BuildingDefinition.Pylon);
  const joined = week(0);
  expect(joined.unpowered.size).toBe(0);
  expect(production.getEnergyStorage().total.discharged).toBe(10);
});

test("the sums of several networks add up", () => {
  place(building(10, 4));
  nextQ++;
  place(building(3, 8));
  const result = week(0);
  expect(result).toMatchObject({
    produced: 13,
    used: 4,
    surplus: 9,
    deficit: 8,
  });
});

test("several plants share the deficit oldest first", () => {
  place(building(0, 50));
  place(building(0, 30));
  const first = place(plant());
  const second = place(plant());
  const distribution = week(100);
  expect(distribution.produced).toBe(80);
  expect(distribution.fuelCells.get(first)?.produced.energy).toBe(50);
  expect(distribution.fuelCells.get(second)?.produced.energy).toBe(30);
  expect(distribution.hydrogenUsed).toBeCloseTo(80 / 1.8);
});

test("two networks with too little hydrogen for both: the oldest plant is served first", () => {
  place(building(0, 30));
  const older = place(plant());
  nextQ++; // a gap: the second network
  place(building(0, 30));
  const younger = place(plant());
  // 20 hydrogen give 36 energy: enough for one network, not for both
  const distribution = week(20);
  expect(distribution.fuelCells.get(older)?.produced.energy).toBe(30);
  expect(distribution.fuelCells.get(younger)?.produced.energy).toBe(0);
  expect(distribution.hydrogenUsed).toBeCloseTo(30 / 1.8);
  expect(distribution.unpowered.size).toBe(1);
  expect(distribution.deficit).toBe(30);
});

test("the energy status is an error when one network lacks energy while another has a surplus", async () => {
  place(building(40, 0));
  nextQ++; // a gap: the second network
  place(building(0, 10));
  game.calculateWeek();
  const state = game.getState();
  expect(state.energyProduced).toBe(40);
  expect(state.buildingsWithoutEnergy).toBe(1);
  const { getWarnings } = await import("../../../src/view/ui/hudFormat");
  expect(getWarnings(state)).toContain("withoutEnergy");
});

test("a second plant that is not needed reports so", () => {
  place(building(0, 20));
  place(plant());
  const second = place(plant());
  const distribution = week(100);
  expect(distribution.fuelCells.get(second)?.status).toBe("not-needed");
});
