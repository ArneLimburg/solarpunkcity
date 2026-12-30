import { beforeEach, expect, test, vi } from "vitest";

// neutral weather: these tests check construction and production only
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", sun: 1, wind: 1 }),
}));

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let tick: typeof import("../../src/engine/productionTick");
let definitions: typeof import("../../src/engine/gameDefinitions");
let extensions: typeof import("../../src/engine/extensions");

async function load() {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  tick = await import("../../src/engine/productionTick");
  definitions = await import("../../src/engine/gameDefinitions");
  extensions = await import("../../src/engine/extensions");
  game.unlockAll();
  game.grantResources({ food: 100 });
  game.setPopulation(40);
}

beforeEach(load);

// a finished building of the type at (q, 5)
function finished(type: "Farm" | "AgroIndustrial" | "OrganicHomestead", q = 2) {
  board.placeBuilding({ q, r: 5 }, definitions.BuildingDefinition[type]);
  return board.getPlacedBuilding({ q, r: 5 })!;
}

function extend(host: ReturnType<typeof finished>) {
  expect(game.startExtension(host, "FieldSolar")).toBe(true);
  return board.getExtensionSites().find((site) => site.host === host)!;
}

test.each([
  [
    "Farm",
    {
      wood: 0,
      planks: 12,
      concrete: 0,
      steel: 0,
      labor: 192,
      maxBuilders: 6,
    },
  ],
  [
    "AgroIndustrial",
    {
      wood: 0,
      planks: 24,
      concrete: 0,
      steel: 6,
      labor: 384,
      maxBuilders: 10,
    },
  ],
] as const)("the field solar extension of a %s costs %j", (type, cost) => {
  expect(extensions.getExtensionCost("FieldSolar", type)).toEqual(cost);
  const building = extensions.getExtensionSiteBuilding("FieldSolar", type);
  expect(building.cost).toMatchObject({
    planks: cost.planks,
    steel: cost.steel,
    labor: cost.labor,
    wood: 0,
  });
  expect(building.maxBuilders).toBe(cost.maxBuilders);
  expect(building.size).toBe(definitions.BuildingDefinition[type].size);
});

test("an organic homestead, a construction site and a farm with the extension reject it", () => {
  const homestead = finished("OrganicHomestead", 1);
  expect(game.canStartExtension(homestead, "FieldSolar")).toBe(false);
  expect(game.startExtension(homestead, "FieldSolar")).toBe(false);

  board.placeBuilding(
    { q: 10, r: 5 },
    definitions.BuildingDefinition.Farm,
    definitions.BuildingDefinition.Farm.cost.labor,
  );
  const site = board.getPlacedBuilding({ q: 10, r: 5 })!;
  expect(game.canStartExtension(site, "FieldSolar")).toBe(false);

  const farm = finished("Farm");
  expect(game.canStartExtension(farm, "FieldSolar")).toBe(true);
  extend(farm);
  // under construction
  expect(game.canStartExtension(farm, "FieldSolar")).toBe(false);
  expect(game.startExtension(farm, "FieldSolar")).toBe(false);
  expect(board.getExtensionSites()).toHaveLength(1);
  // finished
  game.finishConstruction();
  expect(farm.extensions).toEqual(["FieldSolar"]);
  expect(game.canStartExtension(farm, "FieldSolar")).toBe(false);
});

test("an extension is locked until the resources of its cost are achieved", async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  const agro =
    (board.placeBuilding(
      { q: 2, r: 5 },
      definitions.BuildingDefinition.AgroIndustrial,
    ),
    board.getPlacedBuilding({ q: 2, r: 5 })!);
  expect(game.canStartExtension(agro, "FieldSolar")).toBe(false);
});

test("a finished extension is no completed building", () => {
  const farm = finished("Farm");
  extend(farm);
  expect(game.finishConstruction()).toEqual([]);
  expect(board.getSiteQueue()).toHaveLength(0);
});

test("the report of an extension site shows its progress and names it in the site report", () => {
  game.grantResources({ planks: 100 });
  const farm = finished("Farm");
  expect(game.getExtensionReport(farm, "FieldSolar")).toBeUndefined();
  const site = extend(farm);
  game.calculateWeek();
  const report = game.getExtensionReport(farm, "FieldSolar")!;
  expect(report.percent).toBeGreaterThan(0);
  expect(report.builders).toBeGreaterThan(0);
  expect(game.getConstructionReport(farm.center)).toBeUndefined();
  expect(game.getState().siteReport!.sites).toEqual([
    expect.objectContaining({
      id: site.sequence,
      type: "Farm",
      extension: "FieldSolar",
      percent: report.percent,
    }),
  ]);
});

// runs weeks until the extension is finished and sums its work
function build(host: ReturnType<typeof finished>) {
  const site = extend(host);
  let work = 0;
  for (
    let week = 0;
    week < 400 && board.getExtensionSites().length > 0;
    week++
  ) {
    game.grantResources({ food: 100 });
    game.calculateWeek();
    work += tick.getSiteProgress(site).work;
  }
  expect(board.getExtensionSites()).toHaveLength(0);
  expect(host.extensions).toEqual(["FieldSolar"]);
  return work;
}

test("the extension of a farm uses 12 planks and 192 worker-weeks", () => {
  game.grantResources({ planks: 100 });
  expect(build(finished("Farm"))).toBeCloseTo(192);
  expect(game.getState().resources.planks).toBeCloseTo(88);
}, 30000);

test("the extension of an agro-industrial farm uses 24 planks, 6 steel and 384 worker-weeks", () => {
  game.grantResources({ planks: 100, steel: 100 });
  expect(build(finished("AgroIndustrial"))).toBeCloseTo(384);
  const { resources } = game.getState();
  expect(resources.planks).toBeCloseTo(76);
  expect(resources.steel).toBeCloseTo(94);
}, 30000);

test("a farm keeps residents, workers and food while it is extended", async () => {
  const observe = (withExtension: boolean) => {
    const farm = finished("Farm");
    game.grantResources({ planks: 100 });
    game.calculateWeek();
    if (withExtension) {
      extend(farm);
    }
    game.calculateWeek();
    expect(board.getExtensionSites().length).toBe(withExtension ? 1 : 0);
    const { workers, produced } = tick.getReport(farm)!;
    return {
      workers,
      food: produced.food,
      residents: [...game.getResidents()].length,
      housing: game.getState().housing,
    };
  };
  const without = observe(false);
  await load();
  const extended = observe(true);
  expect(without.workers).toBeGreaterThan(0);
  expect(extended).toEqual(without);
});

test("a site ordered before the extension gets builders first, one ordered after it later", () => {
  game.grantResources({ wood: 100, planks: 100 });
  game.setPopulation(3); // the older site takes all builders
  const farm = finished("Farm");
  board.placeBuilding(
    { q: 20, r: 5 },
    definitions.BuildingDefinition.Sawmill,
    definitions.BuildingDefinition.Sawmill.cost.labor,
  );
  const sawmill = board.getPlacedBuilding({ q: 20, r: 5 })!;
  const site = extend(farm);
  game.calculateWeek();
  expect(tick.getBuilders(sawmill)).toBeGreaterThan(0);
  expect(tick.getBuilders(site)).toBe(0);
  expect(tick.getSiteProgress(site).status).toBe("waitingForBuilders");
});

test("an extension ordered before a site gets the builders first", () => {
  game.grantResources({ wood: 100, planks: 100 });
  game.setPopulation(3);
  const farm = finished("Farm");
  const site = extend(farm);
  board.placeBuilding(
    { q: 20, r: 5 },
    definitions.BuildingDefinition.Sawmill,
    definitions.BuildingDefinition.Sawmill.cost.labor,
  );
  const sawmill = board.getPlacedBuilding({ q: 20, r: 5 })!;
  game.calculateWeek();
  expect(tick.getBuilders(site)).toBeGreaterThan(0);
  expect(tick.getBuilders(sawmill)).toBe(0);
});

test("delivered planks go to the sites in the order they were ordered", () => {
  // a farm site first: it takes its 12 planks, the extension the other 3
  board.placeBuilding(
    { q: 20, r: 5 },
    definitions.BuildingDefinition.Farm,
    definitions.BuildingDefinition.Farm.cost.labor,
  );
  const farmSite = board.getPlacedBuilding({ q: 20, r: 5 })!;
  const site = extend(finished("Farm"));
  tick.deliver(
    { ...game.getState().resources, planks: 0 },
    board.getSiteQueue(),
    [],
    "planks",
    15,
    100,
  );
  expect(farmSite.siteWood).toBe(12);
  expect(site.siteWood).toBe(3);
});

test("planks go to an extension before a later site", () => {
  const site = extend(finished("Farm"));
  board.placeBuilding(
    { q: 20, r: 5 },
    definitions.BuildingDefinition.Farm,
    definitions.BuildingDefinition.Farm.cost.labor,
  );
  const farmSite = board.getPlacedBuilding({ q: 20, r: 5 })!;
  tick.deliver(
    { ...game.getState().resources, planks: 0 },
    board.getSiteQueue(),
    [],
    "planks",
    15,
    100,
  );
  expect(site.siteWood).toBe(12);
  expect(farmSite.siteWood).toBe(3);
});

test("an extension without planks waits and continues when planks arrive", () => {
  const site = extend(finished("Farm"));
  game.calculateWeek();
  expect(tick.getSiteProgress(site)).toMatchObject({
    status: "waitingForMaterials",
    missing: "planks",
  });
  expect(site.remainingWork).toBe(192);
  expect(game.getExtensionReport(site.host!, "FieldSolar")!.missing).toEqual([
    { resource: "planks", amount: 12 },
  ]);
  game.grantResources({ planks: 20 });
  game.calculateWeek();
  expect(tick.getSiteProgress(site).status).toBeUndefined();
  expect(site.remainingWork).toBeLessThan(192);
});

test("demolishing a farm with an extension under construction removes the site", () => {
  const farm = finished("Farm");
  extend(farm);
  expect(game.demolish(farm)).toBe(true);
  expect(board.getExtensionSites()).toHaveLength(0);
  expect(board.getSiteQueue()).toHaveLength(0);
  expect(() => game.calculateWeek()).not.toThrow();
});

test("cancelling gives back all delivered planks and steel, used or not", () => {
  // two sawmills give room for 40 planks; they are close to the host, so the
  // planks arrive without carriers
  for (const q of [6, 9]) {
    board.placeBuilding({ q, r: 5 }, definitions.BuildingDefinition.Sawmill);
  }
  game.grantResources({ planks: 30, steel: 100 });
  const site = extend(finished("AgroIndustrial"));
  for (let week = 0; week < 5; week++) {
    game.calculateWeek();
  }
  expect(site.remainingWork).toBeLessThan(384);
  const delivered = {
    planks: 24 - site.remainingWood! + site.siteWood!,
    steel: 6 - site.remainingSteel! + site.siteSteel!,
  };
  expect(delivered.planks).toBeGreaterThan(0);
  const before = game.getState().resources;
  const preview = game.getCancelExtensionPreview(site);
  expect(preview.recovered.planks).toBeCloseTo(delivered.planks);
  expect(preview.recovered.steel).toBeCloseTo(delivered.steel);
  expect(game.cancelExtension(site)).toBe(true);
  const after = game.getState().resources;
  expect(after.planks - before.planks).toBeCloseTo(delivered.planks);
  expect(after.steel - before.steel).toBeCloseTo(delivered.steel);
  expect(game.cancelExtension(site)).toBe(false);
});

test("cancelling reports material above the free capacity as lost, as previewed", () => {
  const farm = finished("Farm");
  const site = extend(farm);
  site.siteWood = 12;
  site.remainingWood = 12;
  const capacity = game.getState().capacity.planks;
  game.grantResources({ planks: capacity - 5 });
  const before = game.getState().resources.planks;
  const preview = game.getCancelExtensionPreview(site);
  expect(preview.recovered.planks).toBe(capacity - before);
  expect(preview.lost.planks).toBe(12 - preview.recovered.planks);
  expect(preview.lost.planks).toBeGreaterThan(0);
  game.cancelExtension(site);
  expect(game.getState().resources.planks).toBe(
    before + preview.recovered.planks,
  );
});

test("a cancelled extension gets no builders or deliveries and can be started again", () => {
  game.grantResources({ planks: 100 });
  const farm = finished("Farm");
  const site = extend(farm);
  game.calculateWeek();
  game.cancelExtension(site);
  const planks = game.getState().resources.planks;
  game.calculateWeek();
  expect(tick.getBuilders(site)).toBe(0);
  expect(board.getExtensionSites()).toHaveLength(0);
  expect(game.getState().resources.planks).toBeCloseTo(planks);
  expect(game.canStartExtension(farm, "FieldSolar")).toBe(true);
  expect(game.startExtension(farm, "FieldSolar")).toBe(true);
});

test("cancelling something that is no extension site changes nothing", () => {
  const farm = finished("Farm");
  expect(game.cancelExtension(farm)).toBe(false);
  expect(game.getCancelExtensionPreview(farm).recovered.planks).toBe(0);
});

test("removing a finished extension changes no stock and the farm keeps its residents", () => {
  game.grantResources({ planks: 100 });
  const farm = finished("Farm");
  build(farm);
  const before = game.getState();
  expect(game.removeExtension(farm, "FieldSolar")).toBe(true);
  const after = game.getState();
  expect(farm.extensions).toEqual([]);
  expect(after.resources).toEqual(before.resources);
  expect(after.population).toBe(before.population);
  expect(game.removeExtension(farm, "FieldSolar")).toBe(false);
  expect(game.canStartExtension(farm, "FieldSolar")).toBe(true);
  // a demolished building keeps nothing to remove
  build(farm);
  game.demolish(farm);
  expect(game.removeExtension(farm, "FieldSolar")).toBe(false);
}, 30000);

test("demolishing a farm gives back the material of an unfinished extension", () => {
  game.grantResources({ planks: 100 });
  const farm = finished("Farm");
  const site = extend(farm);
  site.siteWood = 7;
  const recycling = definitions.BuildingDefinition.Farm.recycling;
  const preview = game.getDemolitionPreview(farm);
  expect(preview.recycling.planks).toBe((recycling?.planks ?? 0) + 7);
  const before = game.getState().resources.planks;
  game.demolish(farm);
  expect(game.getState().resources.planks).toBe(
    before + preview.recovered.planks,
  );
});

test("demolishing a farm gives nothing for a finished extension", () => {
  game.grantResources({ planks: 100 });
  const farm = finished("Farm");
  build(farm);
  const recycling = definitions.BuildingDefinition.Farm.recycling;
  const preview = game.getDemolitionPreview(farm);
  expect(preview.recycling.planks).toBe(recycling?.planks ?? 0);
});

test("extensions of several buildings are queued in the order they were ordered", () => {
  const first = finished("Farm", 2);
  const second = finished("Farm", 12);
  const secondSite = extend(second);
  const firstSite = extend(first);
  expect(board.getExtensionSites()).toEqual([secondSite, firstSite]);
  expect(board.getSiteQueue()).toEqual([secondSite, firstSite]);
});

test("the work slot of an extension differs from that of its building", () => {
  const farm = finished("Farm");
  const site = extend(farm);
  expect(game.toWorkSlot(site, 2).key).toBe(
    `${farm.center.q},${farm.center.r}:FieldSolar`,
  );
  expect(game.toWorkSlot(farm, 2).key).toBe(
    `${farm.center.q},${farm.center.r}`,
  );
});
