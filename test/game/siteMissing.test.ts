import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../src/engine/gameDefinitions";

// the "in total" tests run up to 300 weekly ticks, which is slow on a busy runner
vi.setConfig({ testTimeout: 30000 });

// neutral weather: these tests check the construction report only
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", sun: 1, wind: 1 }),
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  board.setBuilding({ q: 3, r: 0 }, definitions.BuildingDefinition.Supermarket);
  game.grantResources({ food: 100 });
  game.setPopulation(20);
});

// a construction site of the building with its whole work still to do
function site(q: number, building: Building) {
  const center = { q, r: 5 };
  board.placeBuilding(center, building, building.cost.labor);
  return center;
}

const reportOf = (center: { q: number; r: number }) =>
  game
    .getState()
    .siteReport!.sites.find(
      (s) => s.id === board.getPlacedBuilding(center)!.sequence,
    )!;

test("a site that lacks several materials reports the first of the cost", () => {
  const center = site(1, definitions.BuildingDefinition.HydrogenStorage);
  game.calculateWeek(); // neither planks nor steel
  expect(reportOf(center)).toMatchObject({
    status: "waitingForMaterials",
    missing: "planks",
  });
});

test("with planks the site misses its steel", () => {
  const center = site(1, definitions.BuildingDefinition.HydrogenStorage);
  game.grantResources({ planks: 100 });
  game.calculateWeek();
  expect(reportOf(center)).toMatchObject({
    status: "waitingForMaterials",
    missing: "steel",
  });
});

test("with planks and steel the site of a concrete building misses its concrete", () => {
  const center = site(1, definitions.BuildingDefinition.PumpedStorage);
  game.grantResources({ planks: 200, steel: 100 });
  game.calculateWeek();
  expect(reportOf(center)).toMatchObject({
    status: "waitingForMaterials",
    missing: "concrete",
  });
});

test.each(["Stadium", "PumpedStorage", "HydrogenPowerPlant"] as const)(
  "a %s site with all other materials but no steel waits and misses steel",
  (type) => {
    const center = site(1, definitions.BuildingDefinition[type]);
    game.grantResources({ planks: 200, concrete: 500 });
    game.calculateWeek();
    expect(reportOf(center)).toMatchObject({
      status: "waitingForMaterials",
      missing: "steel",
    });
  },
);

test("a pumped storage site uses 100 planks, 400 concrete and 40 steel in total", () => {
  const center = site(2, definitions.BuildingDefinition.PumpedStorage);
  game.grantResources({ planks: 200, concrete: 500, steel: 100 });
  game.setPopulation(60);
  for (let week = 0; week < 400; week++) {
    if (!board.isUnderConstruction(center)) {
      break;
    }
    game.grantResources({ food: 100 });
    game.calculateWeek();
  }
  expect(board.isUnderConstruction(center)).toBe(false);
  const { resources } = game.getState();
  expect(resources.planks).toBeCloseTo(100);
  expect(resources.concrete).toBeCloseTo(100);
  expect(resources.steel).toBeCloseTo(60);
}, 30000);

test("a hydro power plant site with planks but no concrete waits and misses concrete", () => {
  const center = site(1, definitions.BuildingDefinition.HydroPowerPlant);
  game.grantResources({ planks: 100 });
  game.calculateWeek();
  expect(reportOf(center)).toMatchObject({
    status: "waitingForMaterials",
    missing: "concrete",
  });
});

test("a hydro power plant site with concrete but no planks waits and misses planks", () => {
  const center = site(1, definitions.BuildingDefinition.HydroPowerPlant);
  game.grantResources({ concrete: 100 });
  game.calculateWeek();
  expect(reportOf(center)).toMatchObject({
    status: "waitingForMaterials",
    missing: "planks",
  });
});

test("a hydro power plant site uses 20 planks, 60 concrete and no wood in total", () => {
  const center = site(2, definitions.BuildingDefinition.HydroPowerPlant);
  game.grantResources({ planks: 100, concrete: 100, wood: 100 });
  for (let week = 0; week < 300; week++) {
    if (!board.isUnderConstruction(center)) {
      break;
    }
    game.grantResources({ food: 100 });
    game.calculateWeek();
  }
  expect(board.isUnderConstruction(center)).toBe(false);
  const { resources } = game.getState();
  expect(resources.planks).toBeCloseTo(80);
  expect(resources.concrete).toBeCloseTo(40);
  expect(resources.wood).toBeCloseTo(100);
});

test("a large wind turbine site without steel waits and misses steel", () => {
  const center = site(1, definitions.BuildingDefinition.LargeWindTurbine);
  game.grantResources({ concrete: 200 });
  game.calculateWeek();
  expect(reportOf(center)).toMatchObject({
    status: "waitingForMaterials",
    missing: "steel",
  });
});

test("a large wind turbine site uses 40 steel, 100 concrete and no wood in total", () => {
  const center = site(2, definitions.BuildingDefinition.LargeWindTurbine);
  game.grantResources({ steel: 100, concrete: 200, wood: 100 });
  game.setPopulation(60);
  for (let week = 0; week < 300; week++) {
    if (!board.isUnderConstruction(center)) {
      break;
    }
    game.grantResources({ food: 100 });
    game.calculateWeek();
  }
  expect(board.isUnderConstruction(center)).toBe(false);
  const { resources } = game.getState();
  expect(resources.steel).toBeCloseTo(60);
  expect(resources.concrete).toBeCloseTo(100);
  expect(resources.wood).toBeCloseTo(100);
});

test("a large wind turbine site without concrete misses concrete", () => {
  const center = site(1, definitions.BuildingDefinition.LargeWindTurbine);
  game.grantResources({ steel: 100 });
  game.calculateWeek();
  expect(reportOf(center)).toMatchObject({
    status: "waitingForMaterials",
    missing: "concrete",
  });
});

test("an industrial farm site with planks but no concrete waits and misses concrete", () => {
  const center = site(1, definitions.BuildingDefinition.AgroIndustrial);
  game.grantResources({ planks: 100 });
  game.calculateWeek();
  expect(reportOf(center)).toMatchObject({
    status: "waitingForMaterials",
    missing: "concrete",
  });
  // the site ordered its 40 planks, they wait on the site for the concrete
  expect(game.getState().resources.planks).toBe(60);
  expect(board.getPlacedBuilding(center)!.siteWood).toBe(40);
});

test("a hydrogen storage site with planks but no steel waits and misses steel", () => {
  const center = site(1, definitions.BuildingDefinition.HydrogenStorage);
  game.grantResources({ planks: 100 });
  game.calculateWeek();
  expect(reportOf(center)).toMatchObject({
    status: "waitingForMaterials",
    missing: "steel",
  });
});

// runs weeks until the site of the building is finished
function finish(type: "Farm" | "AgroIndustrial") {
  const center = site(2, definitions.BuildingDefinition[type]);
  for (let week = 0; week < 300; week++) {
    if (!board.isUnderConstruction(center)) {
      break;
    }
    game.grantResources({ food: 100 });
    game.calculateWeek();
  }
  expect(board.isUnderConstruction(center)).toBe(false);
}

test("a farm site uses 12 planks and no wood in total", () => {
  game.grantResources({ planks: 100, wood: 100 });
  finish("Farm");
  expect(game.getState().resources.planks).toBeCloseTo(88);
});

test("an industrial farm site uses 40 planks and 100 concrete and no steel in total", () => {
  game.grantResources({ planks: 100, concrete: 200, steel: 100 });
  finish("AgroIndustrial");
  expect(game.getState().resources.planks).toBeCloseTo(60);
  expect(game.getState().resources.concrete).toBeCloseTo(100);
  expect(game.getState().resources.steel).toBeCloseTo(100);
});

test.each([
  "Cinema",
  "Theater",
  "ConcertHall",
  "LargeSchool",
  "Stadium",
] as const)(
  "a %s site with planks but no concrete waits and misses concrete",
  (type) => {
    const center = site(1, definitions.BuildingDefinition[type]);
    game.grantResources({ planks: 100, steel: 100 });
    game.calculateWeek();
    expect(reportOf(center)).toMatchObject({
      status: "waitingForMaterials",
      missing: "concrete",
    });
  },
);

test.each([
  "Cinema",
  "Theater",
  "ConcertHall",
  "LargeSchool",
  "Stadium",
] as const)(
  "a %s site uses its planks and concrete in total",
  (type) => {
    const { cost } = definitions.BuildingDefinition[type];
    const center = site(2, definitions.BuildingDefinition[type]);
    game.grantResources({ planks: 100, concrete: 300, steel: 100 });
    game.setPopulation(60);
    for (let week = 0; week < 400; week++) {
      if (!board.isUnderConstruction(center)) {
        break;
      }
      game.grantResources({ food: 100 });
      game.calculateWeek();
    }
    expect(board.isUnderConstruction(center)).toBe(false);
    const { resources } = game.getState();
    expect(resources.planks).toBeCloseTo(100 - cost.planks);
    expect(resources.concrete).toBeCloseTo(300 - cost.concrete);
  },
  30000,
);

test("a site that works or waits for builders misses nothing", () => {
  const first = site(1, definitions.BuildingDefinition.Sawmill);
  const second = site(2, definitions.BuildingDefinition.Sawmill);
  game.grantResources({ wood: 100 });
  game.setPopulation(3); // the older site takes all builders
  game.calculateWeek();
  expect(reportOf(first).missing).toBeUndefined();
  expect(reportOf(second)).toMatchObject({ status: "waitingForBuilders" });
  expect(reportOf(second).missing).toBeUndefined();
});

test("a site that lacks one material names it with the amount still lacking", () => {
  const { cost } = definitions.BuildingDefinition.HydrogenStorage;
  const center = site(1, definitions.BuildingDefinition.HydrogenStorage);
  game.grantResources({ planks: 100 });
  game.calculateWeek();
  expect(game.getConstructionReport(center)).toMatchObject({
    status: "waitingForMaterials",
    missing: [{ resource: "steel", amount: cost.steel }],
  });
});

test("a site that lacks several materials names all, in the order of the resources", () => {
  const { cost } = definitions.BuildingDefinition.PumpedStorage;
  const center = site(1, definitions.BuildingDefinition.PumpedStorage);
  game.calculateWeek();
  expect(game.getConstructionReport(center)!.missing).toEqual([
    { resource: "planks", amount: cost.planks },
    { resource: "steel", amount: cost.steel },
    { resource: "concrete", amount: cost.concrete },
  ]);
});

test("a site that works or waits for builders names nothing", () => {
  const first = site(1, definitions.BuildingDefinition.Sawmill);
  const second = site(2, definitions.BuildingDefinition.Sawmill);
  game.grantResources({ wood: 100 });
  game.setPopulation(3);
  game.calculateWeek();
  expect(game.getConstructionReport(first)!.missing).toBeUndefined();
  expect(game.getConstructionReport(second)!.missing).toBeUndefined();
});
