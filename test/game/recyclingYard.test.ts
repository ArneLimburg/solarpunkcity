import { beforeEach, expect, test, vi } from "vitest";
import type { Building } from "../../src/engine/gameDefinitions";

// neutral weather and full work efficiency: exact figures
vi.mock("../../src/engine/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/engine/weather")>()),
  getWeather: () => ({ type: "Cloudy", sun: 1, wind: 1 }),
}));
vi.mock("../../src/population/satisfaction", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/population/satisfaction")
  >()),
  getWorkEfficiency: () => 1,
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
  game.setPopulation(30);
});

function place(q: number, building: Building, r = 5) {
  const center = { q, r };
  board.placeBuilding(center, building);
  return board.getPlacedBuilding(center)!;
}

function placeType(
  type: keyof typeof definitions.BuildingDefinition,
  q: number,
) {
  return place(q, definitions.BuildingDefinition[type], 0);
}

// a yard with a power plant behind two pylons
function setUpYard(energy = true) {
  const { RecyclingYard, Pylon, HydroPowerPlant } =
    definitions.BuildingDefinition;
  const yard = place(1, RecyclingYard);
  if (energy) {
    board.placeBuilding({ q: 2, r: 4 }, Pylon);
    board.placeBuilding({ q: 3, r: 4 }, Pylon);
    board.placeBuilding({ q: 4, r: 4 }, HydroPowerPlant);
  }
  return yard;
}

test("the recycling yard has the specified figures", () => {
  const { RecyclingYard } = definitions.BuildingDefinition;
  expect(RecyclingYard).toMatchObject({
    size: 1,
    ecology: -1,
    cost: { planks: 20, labor: 200 },
    maxBuilders: 4,
    consumes: { labor: 4, energy: 2 },
    storage: { rubble: 2500, scrap: 300, stone: 100 },
  });
  expect(definitions.BuildingTypes.RecyclingYard.category).toBe("MATERIALS");
  expect(definitions.isInBuildMenu("RecyclingYard")).toBe(true);
});

test("a high-rise with an empty yard gives 966 rubble and 108 scrap", () => {
  placeType("RecyclingYard", -20);
  const tower = placeType("HighRise", -10);
  const preview = game.getDemolitionPreview(tower);
  expect(preview.recycling).toMatchObject({ rubble: 966, scrap: 108 });
  expect(preview.recovered).toMatchObject({ rubble: 966, scrap: 108 });
  expect(preview.lost).toMatchObject({ rubble: 0, scrap: 0 });
  expect(game.demolish(tower)).toBe(true);
  expect(game.getState().resources).toMatchObject({ rubble: 966, scrap: 108 });
});

test("without a yard the rubble and the scrap are lost", () => {
  const tower = placeType("HighRise", -10);
  const preview = game.getDemolitionPreview(tower);
  expect(preview.recovered).toMatchObject({ rubble: 0, scrap: 0 });
  expect(preview.lost).toMatchObject({ rubble: 966, scrap: 108 });
  game.demolish(tower);
  expect(game.getState().resources).toMatchObject({ rubble: 0, scrap: 0 });
});

test("with room for 500 rubble exactly 500 are saved", () => {
  placeType("RecyclingYard", -20);
  game.grantResources({ rubble: 2000 });
  const tower = placeType("HighRise", -10);
  const preview = game.getDemolitionPreview(tower);
  expect(preview.recovered.rubble).toBe(500);
  expect(preview.lost.rubble).toBe(466);
  game.demolish(tower);
  expect(game.getState().resources.rubble).toBe(2500);
});

test("the preview equals the result with and without extensions", () => {
  placeType("RecyclingYard", -20);
  const plain = placeType("HighRise", -10);
  const farm = placeType("VerticalFarm", 10);
  const without = game.getDemolitionPreview(farm).recycling.scrap;
  farm.extensions = ["ExtraFloors"];
  // 90 % of the 300 steel of the extra floors
  expect(game.getDemolitionPreview(farm).recycling.scrap - without).toBeCloseTo(
    270,
  );
  for (const placed of [plain, farm]) {
    const before = game.getState().resources;
    const preview = game.getDemolitionPreview(placed);
    game.demolish(placed);
    const after = game.getState().resources;
    expect(after.rubble - before.rubble).toBeCloseTo(preview.recovered.rubble);
    expect(after.scrap - before.scrap).toBeCloseTo(preview.recovered.scrap);
  }
});

test("solar panels over the fields cost no steel and leave no scrap", () => {
  placeType("RecyclingYard", -20);
  const farm = placeType("AgroIndustrial", 10);
  const without = game.getDemolitionPreview(farm).recycling;
  farm.extensions = ["FieldSolar", "FieldSolar"];
  farm.fields = [0, 5];
  expect(game.getDemolitionPreview(farm).recycling).toEqual(without);
});

test("a finished industrial farm without extensions gives 161 rubble and no scrap", () => {
  placeType("RecyclingYard", -20);
  const farm = placeType("AgroIndustrial", 10);
  const preview = game.getDemolitionPreview(farm);
  expect(preview.recovered).toMatchObject({ rubble: 161, scrap: 0 });
  game.demolish(farm);
  expect(game.getState().resources).toMatchObject({ rubble: 161, scrap: 0 });
});

test("removing an extension saves its scrap as far as it fits", () => {
  placeType("RecyclingYard", -20);
  const farm = placeType("VerticalFarm", 10);
  farm.extensions = ["ExtraFloors"];
  const preview = game.getRemoveExtensionPreview(farm, "ExtraFloors");
  expect(preview.recovered.scrap).toBeCloseTo(270);
  expect(game.removeExtension(farm, "ExtraFloors")).toBe(true);
  expect(game.getState().resources.scrap).toBeCloseTo(270);
  // nothing to remove: nothing changes
  expect(game.removeExtension(farm, "ExtraFloors")).toBe(false);
  expect(game.getState().resources.scrap).toBeCloseTo(270);
});

test("a wooden house, a cancelled site and building over behave as before", () => {
  placeType("RecyclingYard", -20);
  const house = placeType("WoodenHouse", -10);
  const preview = game.getDemolitionPreview(house);
  expect(preview.recycling).toMatchObject({ wood: 5, rubble: 0, scrap: 0 });
  const { HighRise } = definitions.BuildingDefinition;
  board.placeBuilding({ q: 10, r: 0 }, HighRise, HighRise.cost.labor);
  const site = board.getPlacedBuilding({ q: 10, r: 0 })!;
  const delivered = game.getDemolitionPreview(site);
  expect(delivered.recycling).toMatchObject({
    concrete: 0,
    steel: 0,
    rubble: 0,
    scrap: 0,
  });
  expect(game.getClearingResources({ q: -10, r: 0 })).toMatchObject({
    wood: 5,
    rubble: 0,
    scrap: 0,
  });
});

test("a demolished yard loses what exceeds the remaining capacity", () => {
  const yard = placeType("RecyclingYard", -20);
  game.grantResources({ rubble: 100, scrap: 10, stone: 40 });
  const preview = game.getDemolitionPreview(yard);
  expect(preview.lost).toMatchObject({ rubble: 100, scrap: 10, stone: 40 });
  game.demolish(yard);
  expect(game.getState().resources).toMatchObject({
    rubble: 0,
    scrap: 0,
    stone: 0,
  });
});

test("building over a yard drops its rubble", () => {
  placeType("RecyclingYard", -20);
  game.grantResources({ rubble: 100, planks: 100 });
  game.build("Sawmill", { q: -20, r: 0 });
  expect(game.getState().resources.rubble).toBe(0);
});

test.each([
  { rubble: 100, crushed: 50 },
  { rubble: 20, crushed: 20 },
  { rubble: 0, crushed: 0 },
])("a yard crushes $crushed of $rubble rubble", ({ rubble, crushed }) => {
  const yard = setUpYard();
  game.grantResources({ rubble });
  game.calculateWeek();
  const { resources } = game.getState();
  expect(resources.rubble).toBe(rubble - crushed);
  expect(resources.stone).toBe(crushed);
  const report = game.getBuildingReport(yard.center)!;
  if (crushed > 0) {
    expect(report).toMatchObject({
      workers: 4,
      produced: { stone: crushed },
      consumed: { rubble: crushed, labor: 4, energy: 2 },
    });
  } else {
    expect(report).toMatchObject({ workers: 0, status: "not-needed" });
  }
});

test("a full stone storage stops the yard and a partly full one limits it", () => {
  const yard = setUpYard();
  game.grantResources({ rubble: 100, stone: 80 });
  game.calculateWeek();
  expect(game.getState().resources).toMatchObject({ stone: 100, rubble: 80 });
  game.calculateWeek();
  expect(game.getState().resources).toMatchObject({ stone: 100, rubble: 80 });
  expect(game.getBuildingReport(yard.center)?.status).toBe("not-needed");
});

test("two yards crush in placement order, each up to 50", () => {
  const first = setUpYard();
  const second = place(5, definitions.BuildingDefinition.RecyclingYard, 4);
  game.grantResources({ rubble: 70, labor: 0 });
  game.calculateWeek();
  expect(game.getState().resources).toMatchObject({ rubble: 0, stone: 70 });
  expect(game.getBuildingReport(first.center)?.produced.stone).toBe(50);
  expect(game.getBuildingReport(second.center)?.produced.stone).toBe(20);
});

test("a yard without energy crushes nothing", () => {
  const yard = setUpYard(false);
  game.grantResources({ rubble: 100 });
  game.calculateWeek();
  expect(game.getState().resources).toMatchObject({ rubble: 100, stone: 0 });
  expect(game.getBuildingReport(yard.center)?.status).toBe("missing-resources");
});

test("a yard without workers crushes nothing", () => {
  const yard = setUpYard();
  game.grantResources({ rubble: 100 });
  game.setPopulation(0);
  game.calculateWeek();
  expect(game.getState().resources).toMatchObject({ rubble: 100, stone: 0 });
  expect(game.getBuildingReport(yard.center)?.status).toBe("no-workers");
});

test("the stone of the yard is ordered by the concrete plant, which uses it the week after", () => {
  const { ConcretePlant, Well } = definitions.BuildingDefinition;
  setUpYard();
  place(2, Well);
  const plant = place(3, ConcretePlant);
  game.grantResources({ rubble: 50 });
  game.calculateWeek();
  game.calculateWeek();
  const { resources } = game.getState();
  expect(resources.concrete).toBe(20);
  expect(resources.rubble).toBe(0);
  // 50 stone were crushed, 46 used; the plant has ordered its next week
  expect(resources.stone + (plant.plantStone ?? 0)).toBe(4);
});

test("the yard is unlocked by concrete or steel", async () => {
  const { getLockReason, isUnlocked } = await import(
    "../../src/engine/achievements"
  );
  const base = ["wood", "food", "labor", "planks", "energy"] as const;
  expect(isUnlocked("RecyclingYard", new Set(base))).toBe(false);
  expect(getLockReason("RecyclingYard", new Set(base))).toEqual(["concrete"]);
  expect(isUnlocked("RecyclingYard", new Set([...base, "concrete"]))).toBe(
    true,
  );
  expect(isUnlocked("RecyclingYard", new Set([...base, "steel"]))).toBe(true);
});
