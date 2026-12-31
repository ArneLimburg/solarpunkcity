import { beforeEach, expect, test, vi } from "vitest";
import type { BuildingType } from "../../src/engine/gameDefinitions";

let board: typeof import("../../src/engine/board");
let definitions: typeof import("../../src/engine/gameDefinitions");
let production: typeof import("../../src/engine/productionTick");
let resources: typeof import("../../src/engine/resources");

beforeEach(async () => {
  vi.resetModules();
  board = await import("../../src/engine/board");
  definitions = await import("../../src/engine/gameDefinitions");
  production = await import("../../src/engine/productionTick");
  resources = await import("../../src/engine/resources");
});

const TYPES = [
  ["CareCenter", 12, 48],
  ["Daycare", 12, 48],
  ["BikeWorkshop", 6, 12],
  ["CargoBikeDepot", 10, 24],
] as const satisfies readonly (readonly [BuildingType, number, number])[];

test.each(TYPES)(
  "%s costs %d planks, no wood and %d labor",
  (type, planks, labor) => {
    expect(definitions.BuildingDefinition[type].cost).toEqual({
      ...resources.emptyResources,
      planks,
      labor,
    });
  },
);

test.each(TYPES)(
  "a %s site waits without planks and names planks as missing",
  (type, planks) => {
    const center = { q: 1, r: 5 };
    board.placeBuilding(center, definitions.BuildingDefinition[type], 99);
    const site = board.getPlacedBuilding(center)!;
    expect(site.remainingWood).toBe(planks);
    const wood = { ...resources.emptyResources, wood: 100 };
    const result = production.construct(4, wood);
    expect(result.workers).toBe(0);
    expect(result.resources.wood).toBe(100);
    expect(production.getSiteProgress(site)).toMatchObject({
      status: "waitingForMaterials",
      missing: "planks",
    });
  },
);

test.each(TYPES)(
  "a %s site uses its planks and no wood",
  (type, planks, labor) => {
    const center = { q: 1, r: 5 };
    board.placeBuilding(
      center,
      definitions.BuildingDefinition[type],
      labor,
      planks,
    );
    const site = board.getPlacedBuilding(center)!;
    expect(site.siteWood).toBe(planks);
    const stock = { ...resources.emptyResources, wood: 100, planks };
    const result = production.construct(labor, stock);
    expect(result.workers).toBeGreaterThan(0);
    expect(result.resources.wood).toBe(100);
  },
);
