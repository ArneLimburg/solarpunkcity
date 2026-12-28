import { beforeEach, expect, test, vi } from "vitest";

let board: typeof import("../../src/engine/board");
let game: typeof import("../../src/game/game");
let definitions: typeof import("../../src/engine/gameDefinitions");
let orders: typeof import("../../src/engine/orders");
let production: typeof import("../../src/engine/productionTick");
let stepDistance: typeof import("../../src/engine/stepDistance");

async function load() {
  board = await import("../../src/engine/board");
  game = await import("../../src/game/game");
  definitions = await import("../../src/engine/gameDefinitions");
  orders = await import("../../src/engine/orders");
  production = await import("../../src/engine/productionTick");
  stepDistance = await import("../../src/engine/stepDistance");
}

beforeEach(async () => {
  vi.resetModules();
  await load();
});

function finished(
  type: "Woodcutter" | "WoodStorage" | "Sawmill",
  at: { q: number; r: number },
) {
  board.setBuilding(at, definitions.BuildingDefinition[type]);
  return board.getPlacedBuilding(at)!;
}

// a site that needs `wood` wood
function site(at: { q: number; r: number }, wood: number) {
  const homestead = definitions.BuildingDefinition.OrganicHomestead;
  board.placeBuilding(
    at,
    {
      ...homestead,
      cost: { ...homestead.cost, wood, labor: 10 },
      maxBuilders: 10,
    },
    10,
    0,
  );
  return board.getPlacedBuilding(at)!;
}

function ordered(resources = game.getState().resources) {
  return orders.deliverOrders(resources, game.getState().capacity);
}

test("a site never gets more than it needs, with several sources", () => {
  const first = finished("Woodcutter", { q: 0, r: 0 });
  const second = finished("Woodcutter", { q: 0, r: 2 });
  first.yard = 10;
  second.yard = 10;
  const target = site({ q: 2, r: 0 }, 12);
  ordered();
  expect(target.siteWood).toBe(12);
  expect((first.yard ?? 0) + (second.yard ?? 0)).toBe(8);
});

test("sites are served oldest first, then sawmills, then wood storages", () => {
  const cutter = finished("Woodcutter", { q: 0, r: 0 });
  cutter.yard = 10;
  // all within 4 steps of the woodcutter: the deliveries arrive at once
  const sawmill = finished("Sawmill", { q: 2, r: 0 });
  const storage = finished("WoodStorage", { q: 0, r: 2 });
  const older = site({ q: -2, r: 0 }, 4);
  const newer = site({ q: 0, r: -2 }, 4);
  const resources = ordered();
  expect(older.siteWood).toBe(4);
  expect(newer.siteWood).toBe(4);
  expect(sawmill.sawmillWood).toBe(2);
  expect(board.getPlacedBuilding(storage.center)!.stock?.wood ?? 0).toBe(0);
  expect(cutter.yard).toBe(0);
  expect(resources.wood).toBe(0);
});

test("a wood storage orders what is left in the yards", () => {
  const cutter = finished("Woodcutter", { q: 0, r: 0 });
  cutter.yard = 10;
  const storage = finished("WoodStorage", { q: 0, r: 2 });
  const resources = ordered();
  expect(storage.stock?.wood).toBe(10);
  expect(cutter.yard).toBe(0);
  expect(resources.wood).toBe(10);
});

test("a woodcutter pauses when its yard is full and nobody orders its wood", () => {
  const cutter = finished("Woodcutter", { q: 0, r: 0 });
  cutter.yard = 10;
  const { resources: start } = game.getState();
  const result = production.runWoodProductions(
    { ...start, labor: 2 },
    game.getState().capacity,
    1,
    0,
  );
  expect(result.forestry).toBe(0);
  expect(cutter.yard).toBe(10);
  expect(production.getReport(cutter)).toMatchObject({
    workers: 0,
    status: "not-needed",
  });
});

test("a site without a route to any source gets nothing", async () => {
  vi.resetModules();
  vi.doMock("../../src/engine/transport", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../src/engine/transport")>()),
    getBestSource: () => undefined,
  }));
  await load();
  const cutter = finished("Woodcutter", { q: 0, r: 0 });
  cutter.yard = 10;
  const target = site({ q: 2, r: 0 }, 5);
  ordered();
  expect(target.siteWood).toBe(0);
  expect(cutter.yard).toBe(10);
  vi.doUnmock("../../src/engine/transport");
});

test("a new settlement with a woodcutter and a homestead 16 steps apart finishes the homestead", () => {
  const woodcutter = finished("Woodcutter", { q: -1, r: 1 });
  const homestead = definitions.BuildingDefinition.OrganicHomestead;
  let at: { q: number; r: number } | undefined;
  for (let q = -12; q <= 12 && !at; q++) {
    for (let r = -12; r <= 12 && !at; r++) {
      const tile = { q, r };
      if (
        board.isOnBoard(tile) &&
        board.getBuilding(tile)?.type === "Forest" &&
        stepDistance.getStepDistance(
          woodcutter.center,
          tile,
          { size: homestead.size },
          Infinity,
        ) === 16
      ) {
        at = tile;
      }
    }
  }
  expect(at).toBeDefined();
  game.calculateWeek();
  game.build("OrganicHomestead", at!);
  expect(board.getConstructionSites()).toHaveLength(1);
  let carried = 0;
  for (let week = 0; week < 200; week++) {
    if (board.getConstructionSites().length === 0) {
      break;
    }
    carried = Math.max(carried, game.calculateWeek().workforce!.transport);
  }
  // the wood came on foot
  expect(carried).toBeGreaterThan(0);
  expect(board.getConstructionSites()).toEqual([]);
  expect(board.getPlacedBuilding(at!)!.building.type).toBe("OrganicHomestead");
});
