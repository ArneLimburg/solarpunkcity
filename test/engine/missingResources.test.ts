import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../src/engine/gameDefinitions";

let board: typeof import("../../src/engine/board");
let tick: typeof import("../../src/engine/productionTick");
let definitions: typeof import("../../src/engine/gameDefinitions");
let resources: typeof import("../../src/engine/resources");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  tick = await import("../../src/engine/productionTick");
  definitions = await import("../../src/engine/gameDefinitions");
  resources = await import("../../src/engine/resources");
  board.setBuilding({ q: 0, r: 0 }, definitions.BuildingDefinition.Forest);
});

const SUNNY = { type: "sunny", sun: 1, wind: 1 } as never;
const population = (type?: string) => ({
  countOccupants: () => 0,
  isIdleCinema: () => false,
  isIdleBikeWorkshop: () => false,
  isIdleVenue: () => false,
  isVenue: (other: string) => other === type,
  hasAudience: () => false,
  isSchool: () => false,
});

function place(q: number, building: Building) {
  board.placeBuilding({ q, r: 5 }, building);
  return board.getPlacedBuilding({ q, r: 5 })!;
}

// a building next to the others that only produces energy
function generator(q: number) {
  return place(q, {
    ...definitions.BuildingDefinition.SolarField,
    produces: { ...resources.emptyResources, energy: 1000 },
    recycling: undefined,
  });
}

function distribute(type?: string) {
  tick.startWeek();
  tick.applyEnergy(tick.distributeEnergy(SUNNY, population(type), 50));
}

const stock = () => ({ ...resources.emptyResources, labor: 50 });
const capacity = () => ({ ...resources.emptyResources, planks: 100 });

function runSawmills() {
  distribute();
  tick.runWoodProductions(stock(), capacity(), 1, 0);
}

test("a sawmill without wood names the wood of a full week", () => {
  const sawmill = place(1, definitions.BuildingDefinition.Sawmill);
  generator(2);
  runSawmills();
  expect(tick.getReport(sawmill)).toMatchObject({
    status: "missing-resources",
    missing: [{ resource: "wood", amount: 4 }],
  });
});

test("a sawmill names the wood its own supply lacks", () => {
  const sawmill = place(1, definitions.BuildingDefinition.Sawmill);
  sawmill.sawmillWood = 1.5;
  generator(2);
  runSawmills();
  expect(tick.getReport(sawmill)!.missing).toEqual([
    { resource: "wood", amount: 2.5 },
  ]);
});

test("a sawmill without energy names the full energy demand", () => {
  const sawmill = place(1, definitions.BuildingDefinition.Sawmill);
  sawmill.sawmillWood = 4;
  runSawmills();
  expect(tick.getReport(sawmill)).toMatchObject({
    status: "missing-resources",
    missing: [{ resource: "energy", amount: 2 }],
  });
});

test("a sawmill without wood and energy names both, in the order of the resources", () => {
  const sawmill = place(1, definitions.BuildingDefinition.Sawmill);
  runSawmills();
  expect(tick.getReport(sawmill)!.missing).toEqual([
    { resource: "wood", amount: 4 },
    { resource: "energy", amount: 2 },
  ]);
});

test("a club without energy names the energy", () => {
  const club = place(1, definitions.BuildingDefinition.Club);
  distribute("Club");
  tick.runOtherProductions(stock(), capacity(), 1, population("Club"));
  expect(tick.getReport(club)).toMatchObject({
    status: "missing-resources",
    missing: [{ resource: "energy", amount: 2 }],
  });
});
