import { beforeEach, expect, test, vi } from "vitest";
import {
  CITY_SIZES,
  INITIAL_ACHIEVED,
  getCitySizeLevel,
  getNewCitySizes,
  getLockReason,
  getMenuRows,
  getNewlyUnlocked,
  getProducedResources,
  getRequiredResources,
  isUnlocked,
  type Resource,
} from "../../src/engine/achievements";
import type { BuildingType } from "../../src/engine/gameDefinitions";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
});

const start = new Set<Resource>(INITIAL_ACHIEVED);

test("the required resources come from cost and consumption", () => {
  expect(getRequiredResources("AppartmentBuilding")).toEqual([
    "labor",
    "planks",
  ]);
  expect(getRequiredResources("Sawmill")).toEqual(["labor", "wood", "energy"]);
  expect(getProducedResources("Sawmill")).toEqual(["planks"]);
  expect(getProducedResources("SolarField")).toEqual(["energy"]);
});

test("at the start the types that need planks or energy are locked", () => {
  const types = Object.keys(definitions.BuildingTypes) as BuildingType[];
  expect(types.filter((type) => !isUnlocked(type, start))).toEqual([
    "Farm",
    "AgroIndustrial",
    "VerticalFarm",
    "AppartmentBuilding",
    "ResidentialTower",
    "HighRise",
    "Skyscraper",
    "Sawmill",
    "Mine",
    "Quarry",
    "ConcretePlant",
    "RecyclingYard",
    "Waterworks",
    "Electrolyzer",
    "Steelworks",
    "HydrogenStorage",
    "HydroPowerPlant",
    "LargeWindTurbine",
    "OffshoreWindTurbine",
    "GeothermalPowerPlant",
    "BatteryStorage",
    "PumpedStorage",
    "HydrogenPowerPlant",
    "RetroArcade",
    "Cinema",
    "OpenAirStage",
    "ConcertHall",
    "Club",
    "Stadium",
    "Theater",
    "MusicSchool",
    "School",
    "LargeSchool",
    "Daycare",
    "CareCenter",
    "BikeWorkshop",
    "Bridge",
    "CargoBikeDepot",
    "Track",
    "RailBridge",
    "Pylon",
  ]);
  for (const type of [
    "CareCenter",
    "Daycare",
    "BikeWorkshop",
    "CargoBikeDepot",
  ] as const) {
    expect(getLockReason(type, start)).toEqual(["planks"]);
    const withPlanks = new Set<Resource>([...start, "planks"]);
    expect(isUnlocked(type, withPlanks)).toBe(true);
  }
  expect(
    types
      .filter(
        (type) =>
          definitions.isInBuildMenu(type) &&
          isUnlocked(type, start) &&
          !["Forest", "SettlersCamp", "River"].includes(type),
      )
      .sort(),
  ).toEqual(
    [
      "OrganicHomestead",
      "Supermarket",
      "Well",
      "WoodenHouse",
      "Woodcutter",
      "WoodStorage",
      "SolarField",
      "WindTurbine",
      "CommunityGarden",
      "Playground",
      "SportsField",
    ].sort(),
  );
  expect(getLockReason("AppartmentBuilding", start)).toEqual(["planks"]);
  expect(getLockReason("Sawmill", start)).toEqual(["energy"]);
  expect(getLockReason("Farm", start)).toEqual(["planks"]);
  expect(getLockReason("AgroIndustrial", start)).toEqual([
    "planks",
    "concrete",
    "energy",
  ]);
  expect(getLockReason("WoodenHouse", start)).toBeUndefined();
  expect(isUnlocked("OrganicHomestead", start)).toBe(true);
});

test("the pylon needs energy although it neither costs nor consumes it", () => {
  const { BuildingDefinition } = definitions;
  expect(BuildingDefinition.Pylon.cost.energy).toBe(0);
  expect(BuildingDefinition.Pylon.consumes.energy).toBe(0);
  expect(getRequiredResources("Pylon")).toEqual(["labor", "wood", "energy"]);
  expect(isUnlocked("Pylon", start)).toBe(false);
  expect(getLockReason("Pylon", start)).toEqual(["energy"]);
  const withEnergy = new Set<Resource>([...start, "energy"]);
  expect(isUnlocked("Pylon", withEnergy)).toBe(true);
  expect(getNewlyUnlocked("energy", withEnergy)).toContain("Pylon");
});

test("the pylon is locked at the start and unlocked by the first finished power plant", () => {
  expect(game.canBuild("Pylon", { q: 0, r: 0 })).toBe(false);
  game.build("SolarField", { q: 1, r: 0 });
  expect(game.canBuild("Pylon", { q: 0, r: 0 })).toBe(false);
  game.finishConstruction();
  expect(game.canBuild("Pylon", { q: 0, r: 0 })).toBe(true);
});

test("the hydro power plant is locked by planks and concrete, wind and solar are not", () => {
  expect(isUnlocked("WindTurbine", start)).toBe(true);
  expect(isUnlocked("SolarField", start)).toBe(true);
  expect(isUnlocked("HydroPowerPlant", start)).toBe(false);
  expect(getLockReason("HydroPowerPlant", start)).toEqual([
    "planks",
    "concrete",
  ]);
  const withPlanks = new Set<Resource>([...start, "planks"]);
  expect(isUnlocked("HydroPowerPlant", withPlanks)).toBe(false);
  expect(getLockReason("HydroPowerPlant", withPlanks)).toEqual(["concrete"]);
  const both = new Set<Resource>([...withPlanks, "concrete"]);
  expect(isUnlocked("HydroPowerPlant", both)).toBe(true);
  expect(getNewlyUnlocked("concrete", both)).toContain("HydroPowerPlant");
});

test("the large wind turbine is locked by exactly steel and concrete", () => {
  expect(isUnlocked("LargeWindTurbine", start)).toBe(false);
  expect(getLockReason("LargeWindTurbine", start)).toEqual([
    "steel",
    "concrete",
  ]);
});

test("the geothermal power plant is locked by exactly steel and concrete", () => {
  expect(isUnlocked("GeothermalPowerPlant", start)).toBe(false);
  expect(getLockReason("GeothermalPowerPlant", start)).toEqual([
    "steel",
    "concrete",
  ]);
});

test.each(["LargeWindTurbine", "GeothermalPowerPlant"] as const)(
  "%s unlocks with the last of steel and concrete, in either order",
  (type) => {
    const withConcrete = new Set<Resource>([...start, "concrete"]);
    const withSteel = new Set<Resource>([...start, "steel"]);
    expect(isUnlocked(type, withConcrete)).toBe(false);
    expect(isUnlocked(type, withSteel)).toBe(false);
    expect(getLockReason(type, withConcrete)).toEqual(["steel"]);
    expect(getLockReason(type, withSteel)).toEqual(["concrete"]);
    const both = new Set<Resource>([...withConcrete, "steel"]);
    expect(isUnlocked(type, both)).toBe(true);
    expect(getNewlyUnlocked("steel", both)).toContain(type);
    expect(getNewlyUnlocked("concrete", both)).toContain(type);
  },
);

test("a finished solar field unlocks the sawmill, a finished sawmill the rest", () => {
  const { BuildingDefinition } = definitions;
  expect(game.getState().achieved).toEqual(INITIAL_ACHIEVED);
  board.setBuilding({ q: 1, r: 0 }, BuildingDefinition.SolarField);
  expect(game.canBuild("Sawmill", { q: 0, r: 0 })).toBe(true);
  expect(game.canBuild("AppartmentBuilding", { q: 0, r: 0 })).toBe(false);
  expect(game.canBuild("Farm", { q: 0, r: 0 })).toBe(false);
  expect(game.canBuild("AgroIndustrial", { q: 0, r: 0 })).toBe(false);
  board.setBuilding({ q: 2, r: 0 }, BuildingDefinition.Sawmill);
  expect(game.canBuild("AppartmentBuilding", { q: 0, r: 0 })).toBe(true);
  expect(game.canBuild("Farm", { q: 0, r: 0 })).toBe(true);
  // the industrial farm also needs concrete, steel does not help
  expect(game.canBuild("AgroIndustrial", { q: 0, r: 0 })).toBe(false);
  board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.Steelworks);
  expect(game.canBuild("AgroIndustrial", { q: 0, r: 0 })).toBe(false);
  board.setBuilding({ q: 4, r: 0 }, BuildingDefinition.ConcretePlant);
  expect(game.canBuild("AgroIndustrial", { q: 0, r: 0 })).toBe(true);
  expect(game.getState().achieved).toContain("planks");
  expect(game.getState().achieved).toContain("energy");
});

test("construction sites of a power plant or sawmill unlock nothing", () => {
  game.build("SolarField", { q: 1, r: 0 });
  expect(game.getState().achieved).toEqual(INITIAL_ACHIEVED);
  expect(game.canBuild("Sawmill", { q: 0, r: 0 })).toBe(false);
  game.finishConstruction();
  expect(game.getState().achieved).toContain("energy");
  expect(game.canBuild("Sawmill", { q: 0, r: 0 })).toBe(true);
  game.build("Sawmill", { q: 2, r: 0 });
  expect(game.getState().achieved).not.toContain("planks");
  expect(game.canBuild("AppartmentBuilding", { q: 0, r: 0 })).toBe(false);
});

test("achievements stay after the producer is demolished or replaced", () => {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 1, r: 0 }, BuildingDefinition.SolarField);
  board.setBuilding({ q: 2, r: 0 }, BuildingDefinition.Sawmill);
  game.build("WoodenHouse", { q: 2, r: 0 }); // replaces the only sawmill
  game.build("WoodenHouse", { q: 1, r: 0 }); // replaces the only power plant
  expect(game.getState().achieved).toContain("planks");
  expect(game.getState().achieved).toContain("energy");
  expect(game.canBuild("AppartmentBuilding", { q: 0, r: 0 })).toBe(true);
});

test("the newly unlocked types of an achievement come from the unlock rule", () => {
  const withEnergy = new Set<Resource>([...INITIAL_ACHIEVED, "energy"]);
  expect(getNewlyUnlocked("energy", withEnergy)).toEqual([
    "Sawmill",
    "Pylon",
    "OpenAirStage",
  ]);
  const all = new Set<Resource>([...withEnergy, "planks"]);
  expect(getNewlyUnlocked("planks", all)).toEqual([
    "Farm",
    "Waterworks",
    "AppartmentBuilding",
    "Quarry",
    "Mine",
    "BatteryStorage",
    "RetroArcade",
    "Club",
    "MusicSchool",
    "School",
    "CareCenter",
    "Daycare",
    "BikeWorkshop",
    "Bridge",
    "CargoBikeDepot",
  ]);
  const withSteel = new Set<Resource>([...all, "steel"]);
  expect(getNewlyUnlocked("steel", withSteel)).not.toContain("AgroIndustrial");
  const withConcrete = new Set<Resource>([...all, "concrete"]);
  expect(getNewlyUnlocked("concrete", withConcrete)).toContain(
    "AgroIndustrial",
  );
  expect(getNewlyUnlocked("planks", all)).not.toContain("AgroIndustrial");
  for (const type of ["Cinema", "Theater", "ConcertHall", "LargeSchool"]) {
    expect(getNewlyUnlocked("planks", all)).not.toContain(type);
    expect(getNewlyUnlocked("concrete", withConcrete)).toContain(type);
    expect(getLockReason(type as BuildingType, all)).toEqual(["concrete"]);
    expect(isUnlocked(type as BuildingType, withConcrete)).toBe(true);
  }
});

test.each(["Stadium", "PumpedStorage", "HydrogenPowerPlant"] as const)(
  "%s is locked by steel alone and unlocked once steel is achieved",
  (type) => {
    const others = new Set<Resource>(
      [...INITIAL_ACHIEVED, ...getRequiredResources(type)].filter(
        (resource) => resource !== "steel",
      ),
    );
    expect(isUnlocked(type, others)).toBe(false);
    expect(getLockReason(type, others)).toEqual(["steel"]);
    expect(isUnlocked(type, new Set<Resource>([...others, "steel"]))).toBe(
      true,
    );
  },
);

test("each achievement is announced once, energy before planks", () => {
  const { BuildingDefinition } = definitions;
  expect(game.takeAnnouncements()).toEqual([]);
  board.setBuilding({ q: 2, r: 0 }, BuildingDefinition.Sawmill);
  board.setBuilding({ q: 1, r: 0 }, BuildingDefinition.SolarField);
  expect(
    game
      .takeAnnouncements()
      .map(
        (announcement) => "resource" in announcement && announcement.resource,
      ),
  ).toEqual(["energy", "planks"]);
  expect(game.takeAnnouncements()).toEqual([]);
  board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.Sawmill);
  expect(game.takeAnnouncements()).toEqual([]);
});

const announced = () =>
  game
    .takeAnnouncements()
    .map((announcement) => ("size" in announcement ? "" : announcement));

test("new buildings are grouped by category in menu order without empty categories", async () => {
  const { groupByCategory } = await import("../../src/engine/menuOrder");
  expect(groupByCategory([])).toEqual([]);
  expect(
    groupByCategory(["Cinema", "Sawmill", "RetroArcade", "Pylon", "Quarry"]),
  ).toEqual([
    { category: "MATERIALS", types: ["Sawmill", "Quarry"] },
    { category: "ENERGY", types: ["Pylon"] },
    { category: "CULTURE", types: ["RetroArcade", "Cinema"] },
  ]);
});

test("the first water without planks is not announced, the first planks list the electrolyzer", () => {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 1, r: 0 }, BuildingDefinition.SolarField);
  board.setBuilding({ q: 2, r: 0 }, BuildingDefinition.Well);
  expect(announced().map((a) => a && "resource" in a && a.resource)).toEqual([
    "energy",
  ]);
  board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.Sawmill);
  const [planks] = announced();
  expect(planks).toMatchObject({ resource: "planks" });
  expect(planks && "unlocked" in planks && planks.unlocked).toContain(
    "Electrolyzer",
  );
});

test("the first stone is announced with the concrete plant, the first iron ore is not", () => {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 1, r: 0 }, BuildingDefinition.SolarField);
  board.setBuilding({ q: 2, r: 0 }, BuildingDefinition.Sawmill);
  board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.Well);
  game.takeAnnouncements();
  board.setBuilding({ q: 4, r: 0 }, BuildingDefinition.Quarry);
  const [stone] = announced();
  expect(stone).toMatchObject({ resource: "stone" });
  expect(stone && "unlocked" in stone && stone.unlocked).toContain(
    "ConcretePlant",
  );
  board.setBuilding({ q: 5, r: 0 }, BuildingDefinition.Mine);
  expect(game.takeAnnouncements()).toEqual([]);
});

test("the first steel lists the stadium only if the audience is reached", () => {
  const others = new Set<Resource>([
    ...INITIAL_ACHIEVED,
    ...getRequiredResources("Stadium"),
  ]);
  expect(getNewlyUnlocked("steel", others, true)).toContain("Stadium");
  expect(getNewlyUnlocked("steel", others, false)).not.toContain("Stadium");
  expect(getMenuRows("SPORTS", others, false).indexOf("Stadium")).toBe(
    getMenuRows("SPORTS", others, false).length - 1,
  );
  expect(isUnlocked("Stadium", others, false)).toBe(false);
});

test("several resources in one week are announced in order, once, and not again after a restore", async () => {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 5, r: 0 }, BuildingDefinition.Steelworks);
  board.setBuilding({ q: 4, r: 0 }, BuildingDefinition.ConcretePlant);
  board.setBuilding({ q: 3, r: 0 }, BuildingDefinition.Quarry);
  board.setBuilding({ q: 2, r: 0 }, BuildingDefinition.Well);
  board.setBuilding({ q: 1, r: 0 }, BuildingDefinition.Sawmill);
  board.setBuilding({ q: 1, r: 1 }, BuildingDefinition.SolarField);
  board.setBuilding({ q: 2, r: 1 }, BuildingDefinition.Electrolyzer);
  const taken = game.takeAnnouncements();
  expect(taken.map((a) => ("size" in a ? a.size : a.resource))).toEqual([
    "energy",
    "planks",
    "water",
    "stone",
    "concrete",
    // no hydrogen: it is achieved before steel and unlocks nothing yet
    "steel",
  ]);
  expect(game.takeAnnouncements()).toEqual([]);
  const { createSave } = await import("../../src/stats/savedGame");
  const text = createSave();
  vi.resetModules();
  const { restoreSave } = await import("../../src/stats/savedGame");
  const restored = await import("../../src/game/game");
  restoreSave(text);
  expect(restored.takeAnnouncements()).toEqual([]);
});

test("unlockAll announces nothing", () => {
  game.unlockAll();
  board.setBuilding({ q: 1, r: 0 }, definitions.BuildingDefinition.SolarField);
  expect(game.takeAnnouncements()).toEqual([]);
});

test("the city sizes start at their number of residents", () => {
  const sizeAt = (population: number) =>
    CITY_SIZES[getCitySizeLevel(population)].id;
  expect(
    [0, 99, 100, 999, 1000, 9999, 10000, 99999, 100000, 999999].map(sizeAt),
  ).toEqual([
    "camp",
    "camp",
    "settlement",
    "settlement",
    "village",
    "village",
    "town",
    "town",
    "city",
    "city",
  ]);
  expect(sizeAt(1000000)).toBe("metropolis");
  expect(getNewCitySizes(5000, 0)).toEqual(["settlement", "village"]);
  expect(getNewCitySizes(5000, 2)).toEqual([]);
});

test("the game starts as a camp without an announcement", () => {
  expect(game.getState().citySize).toBe("camp");
  expect(game.takeAnnouncements()).toEqual([]);
});

test("a size is announced once and stays when the population falls", () => {
  game.setPopulation(99);
  expect(game.takeAnnouncements()).toEqual([]);
  game.setPopulation(100);
  expect(game.takeAnnouncements()).toEqual([{ size: "settlement" }]);
  expect(game.getState().citySize).toBe("settlement");
  game.setPopulation(50);
  expect(game.getState().citySize).toBe("settlement");
  game.setPopulation(100);
  expect(game.takeAnnouncements()).toEqual([]);
});

test("a jump over several sizes announces all, smallest first, after resources", () => {
  const { BuildingDefinition } = definitions;
  board.setBuilding({ q: 2, r: 0 }, BuildingDefinition.Sawmill);
  board.setBuilding({ q: 1, r: 0 }, BuildingDefinition.SolarField);
  game.setPopulation(1200);
  const taken = game.takeAnnouncements();
  expect(taken.map((a) => ("size" in a ? a.size : a.resource))).toEqual([
    "energy",
    "planks",
    "settlement",
    "village",
  ]);
  expect(game.getState().citySize).toBe("village");
});

test("after unlockAll no size is announced but the size still rises", () => {
  game.unlockAll();
  game.setPopulation(150);
  expect(game.takeAnnouncements()).toEqual([]);
  expect(game.getState().citySize).toBe("settlement");
  game.setPopulation(1500);
  expect(game.takeAnnouncements()).toEqual([]);
  expect(game.getState().citySize).toBe("village");
});

test("unlockAll achieves every resource", () => {
  game.unlockAll();
  expect(game.canBuild("AgroIndustrial", { q: 0, r: 0 })).toBe(true);
});
