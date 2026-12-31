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

// orders the solar panels of one field (the first by default)
function extend(host: ReturnType<typeof finished>, field = 0) {
  expect(game.startExtension(host, "FieldSolar", field)).toBe(true);
  return board
    .getExtensionSites()
    .find((site) => site.host === host && site.tile === field)!;
}

test.each([
  [
    "Farm",
    {
      wood: 0,
      planks: 2,
      concrete: 0,
      steel: 0,
      labor: 32,
      maxBuilders: 1,
    },
  ],
  [
    "AgroIndustrial",
    {
      wood: 0,
      planks: 2,
      concrete: 0,
      steel: 0,
      labor: 32,
      maxBuilders: 1,
    },
  ],
] as const)("the field solar of one field of a %s costs %j", (type, cost) => {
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
  // the field under construction is taken, the others are free
  expect(game.canStartExtension(farm, "FieldSolar", 0)).toBe(false);
  expect(game.startExtension(farm, "FieldSolar", 0)).toBe(false);
  expect(game.canStartExtension(farm, "FieldSolar", 1)).toBe(true);
  expect(board.getExtensionSites()).toHaveLength(1);
  // a finished field is taken too
  game.finishConstruction();
  expect(farm.extensions).toEqual(["FieldSolar"]);
  expect(farm.fields).toEqual([0]);
  expect(game.canStartExtension(farm, "FieldSolar", 0)).toBe(false);
  expect(game.canStartExtension(farm, "FieldSolar")).toBe(true);
});

test("only the fields of a farm take solar panels", () => {
  const farm = finished("Farm");
  // the center is no field, nor is a tile beyond the six fields
  for (const field of [-1, 6, 1.5, 12]) {
    expect(game.canStartExtension(farm, "FieldSolar", field)).toBe(false);
    expect(game.startExtension(farm, "FieldSolar", field)).toBe(false);
  }
  const agro = finished("AgroIndustrial", 12);
  expect(game.canStartExtension(agro, "FieldSolar", 11)).toBe(true);
  expect(game.canStartExtension(agro, "FieldSolar", 12)).toBe(false);
  expect(board.getExtensionSites()).toHaveLength(0);
  // a building that is not on the board
  const gone = finished("Farm", 30);
  game.demolish(gone);
  expect(game.canStartExtension(gone, "FieldSolar")).toBe(false);
});

test("an order without a field covers exactly the free fields, in tile order", () => {
  const farm = finished("Farm");
  extend(farm, 2);
  expect(game.startExtension(farm, "FieldSolar")).toBe(true);
  expect(
    board
      .getExtensionSites()
      .filter((site) => site.host === farm)
      .map(({ tile }) => tile),
  ).toEqual([2, 0, 1, 3, 4, 5]);
  // all fields are taken now
  expect(game.canStartExtension(farm, "FieldSolar")).toBe(false);
  expect(game.startExtension(farm, "FieldSolar")).toBe(false);
  expect(board.getExtensionSites()).toHaveLength(6);
  // every field is its own site in the queue
  expect(board.getSiteQueue()).toHaveLength(6);
  const keys = board
    .getExtensionSites()
    .map((site) => game.toWorkSlot(site, 1).key);
  expect(new Set(keys).size).toBe(6);
});

test("two fields ordered one after the other are finished separately", () => {
  const farm = finished("Farm");
  const first = extend(farm, 4);
  const second = extend(farm, 1);
  first.remainingWork = 0;
  board.completeSites();
  expect(farm.extensions).toEqual(["FieldSolar"]);
  expect(farm.fields).toEqual([4]);
  expect(board.getExtensionSites()).toEqual([second]);
  second.remainingWork = 0;
  board.completeSites();
  expect(farm.extensions).toEqual(["FieldSolar", "FieldSolar"]);
  expect(farm.fields).toEqual([4, 1]);
  // the rest of the farm is still free
  expect(game.startExtension(farm, "FieldSolar")).toBe(true);
  expect(board.getExtensionSites().map(({ tile }) => tile)).toEqual([
    0, 2, 3, 5,
  ]);
});

test("the panel entry of the fields is one: progress, builders, estimate and material added up", () => {
  game.grantResources({ planks: 100 });
  const farm = finished("Farm");
  expect(game.startExtension(farm, "FieldSolar")).toBe(true);
  const sites = board.getExtensionSites();
  expect(sites).toHaveLength(6);
  // before the first week: no estimate, no status
  expect(game.getExtensionReport(farm, "FieldSolar")).toMatchObject({
    percent: 0,
    remainingWork: 192,
  });
  game.calculateWeek();
  const report = game.getExtensionReport(farm, "FieldSolar")!;
  const single = sites.map((site) => tick.getBuilders(site));
  expect(report.builders).toBe(single.reduce((sum, one) => sum + one, 0));
  expect(report.remainingWork).toBeCloseTo(
    sites.reduce((sum, site) => sum + site.remainingWork!, 0),
  );
  expect(report.percent).toBe(
    Math.floor(((192 - report.remainingWork) / 192) * 100),
  );
  expect(report.estimate).toBeGreaterThan(0);
  expect(report.status).toBeUndefined();
});

test("the missing planks of the fields add up and the waiting state is shown once", () => {
  const farm = finished("Farm");
  game.startExtension(farm, "FieldSolar");
  game.calculateWeek();
  const report = game.getExtensionReport(farm, "FieldSolar")!;
  expect(report.status).toBe("waitingForMaterials");
  expect(report.estimate).toBeUndefined();
  expect(report.missing).toEqual([{ resource: "planks", amount: 12 }]);
});

test("cancel, remove and demolish with some fields finished and some under construction", () => {
  // a sawmill gives room for the planks that come back
  board.placeBuilding({ q: 20, r: 5 }, definitions.BuildingDefinition.Sawmill);
  const farm = finished("Farm");
  extend(farm, 0).remainingWork = 0;
  extend(farm, 1).remainingWork = 0;
  game.finishConstruction();
  extend(farm, 2);
  extend(farm, 3);
  expect(farm.fields).toEqual([0, 1]);
  // the delivered material of both sites comes back together
  const [a, b] = board.getExtensionSites();
  a.siteWood = 1;
  a.remainingWood = 2;
  b.siteWood = 2;
  b.remainingWood = 2;
  const preview = game.getCancelExtensionsPreview(farm, "FieldSolar");
  expect(preview.recycling.planks).toBe(1 + 0 + 2 + 0);
  const planks = game.getState().resources.planks;
  expect(game.cancelExtensions(farm, "FieldSolar")).toBe(true);
  expect(game.getState().resources.planks).toBe(planks + 3);
  expect(board.getExtensionSites()).toHaveLength(0);
  expect(farm.fields).toEqual([0, 1]);
  expect(game.cancelExtensions(farm, "FieldSolar")).toBe(false);
  // removing takes all finished fields
  extend(farm, 4);
  expect(game.removeExtension(farm, "FieldSolar")).toBe(true);
  expect(farm.extensions).toEqual([]);
  expect(farm.fields).toBeUndefined();
  expect(board.getExtensionSites()).toHaveLength(1);
  expect(game.removeExtension(farm, "FieldSolar")).toBe(false);
  // demolishing takes the site away too
  expect(game.demolish(farm)).toBe(true);
  expect(board.getExtensionSites()).toHaveLength(0);
});

test("a single site is cancelled alone", () => {
  const farm = finished("Farm");
  const first = extend(farm, 0);
  extend(farm, 1);
  expect(game.cancelExtension(first)).toBe(true);
  expect(board.getExtensionSites().map(({ tile }) => tile)).toEqual([1]);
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

// runs weeks until all fields are finished and sums their work
function build(host: ReturnType<typeof finished>) {
  expect(game.startExtension(host, "FieldSolar")).toBe(true);
  const sites = board.getExtensionSites().filter((site) => site.host === host);
  let work = 0;
  for (
    let week = 0;
    week < 400 && board.getExtensionSites().length > 0;
    week++
  ) {
    game.grantResources({ food: 100 });
    game.calculateWeek();
    work += sites.reduce(
      (sum, site) => sum + tick.getSiteProgress(site).work,
      0,
    );
  }
  expect(board.getExtensionSites()).toHaveLength(0);
  expect(host.extensions).toEqual(sites.map(() => "FieldSolar"));
  expect(host.fields).toEqual(sites.map(({ tile }) => tile));
  return work;
}

test("the fields of a farm use 12 planks and 192 worker-weeks together", () => {
  game.grantResources({ planks: 100 });
  expect(build(finished("Farm"))).toBeCloseTo(192);
  expect(game.getState().resources.planks).toBeCloseTo(88);
}, 30000);

test("the fields of an agro-industrial farm use 24 planks, no steel and 384 worker-weeks together", () => {
  game.grantResources({ planks: 100, steel: 100 });
  expect(build(finished("AgroIndustrial"))).toBeCloseTo(384);
  const { resources } = game.getState();
  expect(resources.planks).toBeCloseTo(76);
  expect(resources.steel).toBeCloseTo(100);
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
  // the field site takes its one builder first, the sawmill gets the rest
  expect(tick.getBuilders(site)).toBe(1);
  expect(site.sequence).toBeLessThan(sawmill.sequence);
});

test("delivered planks go to the sites in the order they were ordered", () => {
  // a farm site first: it takes its 12 planks, the field the 2 it needs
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
  expect(site.siteWood).toBe(2);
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
  expect(site.siteWood).toBe(2);
  expect(farmSite.siteWood).toBe(12);
});

test("an extension without planks waits and continues when planks arrive", () => {
  const site = extend(finished("Farm"));
  game.calculateWeek();
  expect(tick.getSiteProgress(site)).toMatchObject({
    status: "waitingForMaterials",
    missing: "planks",
  });
  expect(site.remainingWork).toBe(32);
  expect(game.getExtensionReport(site.host!, "FieldSolar")!.missing).toEqual([
    { resource: "planks", amount: 2 },
  ]);
  game.grantResources({ planks: 20 });
  game.calculateWeek();
  expect(tick.getSiteProgress(site).status).toBeUndefined();
  expect(site.remainingWork).toBeLessThan(32);
});

test("demolishing a farm with an extension under construction removes the site", () => {
  const farm = finished("Farm");
  extend(farm);
  expect(game.demolish(farm)).toBe(true);
  expect(board.getExtensionSites()).toHaveLength(0);
  expect(board.getSiteQueue()).toHaveLength(0);
  expect(() => game.calculateWeek()).not.toThrow();
});

test("cancelling gives back all delivered planks, used or not", () => {
  // two sawmills give room for 40 planks; they are close to the host, so the
  // planks arrive without carriers
  for (const q of [6, 9]) {
    board.placeBuilding({ q, r: 5 }, definitions.BuildingDefinition.Sawmill);
  }
  game.grantResources({ planks: 30 });
  const site = extend(finished("AgroIndustrial"));
  for (let week = 0; week < 3; week++) {
    game.calculateWeek();
  }
  expect(site.remainingWork).toBeLessThan(32);
  const delivered = 2 - site.remainingWood! + site.siteWood!;
  expect(delivered).toBeGreaterThan(0);
  const before = game.getState().resources;
  const preview = game.getCancelExtensionPreview(site);
  expect(preview.recovered.planks).toBeCloseTo(delivered);
  expect(game.cancelExtension(site)).toBe(true);
  const after = game.getState().resources;
  expect(after.planks - before.planks).toBeCloseTo(delivered);
  expect(game.cancelExtension(site)).toBe(false);
});

test("cancelling reports material above the free capacity as lost, as previewed", () => {
  const farm = finished("Farm");
  const site = extend(farm);
  site.siteWood = 2;
  site.remainingWood = 2;
  const capacity = game.getState().capacity.planks;
  game.grantResources({ planks: capacity - 1 });
  const before = game.getState().resources.planks;
  const preview = game.getCancelExtensionPreview(site);
  expect(preview.recovered.planks).toBe(capacity - before);
  expect(preview.lost.planks).toBe(2 - preview.recovered.planks);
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
  const site = extend(farm, 3);
  expect(game.toWorkSlot(site, 2).key).toBe(
    `${farm.center.q},${farm.center.r}:FieldSolar:3`,
  );
  expect(game.toWorkSlot(farm, 2).key).toBe(
    `${farm.center.q},${farm.center.r}`,
  );
});
